import "./load-env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { count, eq, inArray } from "drizzle-orm";
import { dayKey } from "../src/lib/dates";
import { db, schema } from "../src/lib/db";
import { addFoodLog, deleteFoodLog, getDayLogs, updateFoodLog } from "../src/lib/nutrition/diary";
import {
  adjustPlanItem,
  generateMealPlans,
  getMealPlan,
  markPlanItemEaten,
  regeneratePlanItem,
  replacePlanItem,
  unmarkPlanItemEaten,
} from "../src/lib/nutrition/meal-plans";
import { getNutritionSetup } from "../src/lib/nutrition/setup";
import type { OnboardedProfile } from "../src/lib/auth";

// Database-level checks for the nutrition feature, run against the configured
// database: user isolation, duplicate protection, allergy rules on saved plans,
// and that existing workout/chat data is untouched. Creates two throwaway
// profiles (no auth accounts) and deletes them at the end, even on failure.
// AI keys are unset for the run, so meal plans use the rule-based path and no
// quota is spent.
//
//   npm run test:db

delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
delete process.env.GROQ_API_KEY;

const { profiles, nutritionProfiles, foodLogs } = schema;
const existingTables = [schema.profiles, schema.plans, schema.workoutSessions, schema.setLogs, schema.bodyMetrics, schema.chatMessages] as const;

async function counts() {
  return Promise.all(existingTables.map(async (t) => (await db.select({ n: count() }).from(t))[0].n));
}

const A = randomUUID();
const B = randomUUID();
const today = dayKey(new Date());
let passed = 0;
async function check(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✔ ${name}`);
}

async function main() {
  const before = await counts();
  const profile = (id: string) => ({
    id,
    displayName: "[nutrition-check]",
    sex: "male" as const,
    birthYear: 1995,
    heightCm: 172,
    weightKg: 70,
    goal: "build_muscle" as const,
    experience: "intermediate" as const,
    equipmentSetup: "gym" as const,
    daysPerWeek: 3,
    sessionMinutes: 60,
    onboardedAt: new Date(),
  });
  await db.insert(profiles).values([profile(A), profile(B)]);
  await db.insert(nutritionProfiles).values({
    userId: A,
    goal: "gain_muscle",
    activityLevel: "moderate",
    dailyBudgetVnd: 250000,
    eatingPattern: "mixed",
    mealsPerDay: 4,
    cookingTime: "medium",
    allergies: ["shellfish"],
  });
  const [{ n: foodCount }] = await db.select({ n: count() }).from(schema.foods);
  assert.ok(foodCount > 50, "foods table is empty: run npm run db:seed-foods");

  let logId = "";
  await check("a repeated clientId creates one diary entry", async () => {
    const clientId = randomUUID();
    const input = { day: today, meal: "breakfast" as const, foodId: "pho-bo", servingLabel: "1 tô", servingQty: 1.5, clientId };
    const first = await addFoodLog(A, input);
    const second = await addFoodLog(A, input);
    assert.ok(first.ok && second.ok, JSON.stringify([first, second]));
    const logs = await getDayLogs(A, today);
    assert.equal(logs.length, 1);
    logId = logs[0].id;
    // Nutrients come from the food record: 1.5 × the default serving.
    const [pho] = await db.select().from(schema.foods).where(eq(schema.foods.id, "pho-bo"));
    assert.equal(Math.round(logs[0].grams), Math.round(pho.servings[0].grams * 1.5));
    assert.equal(logs[0].kcal, Math.round((pho.kcal * logs[0].grams) / 100));
  });

  await check("rejects unknown foods, units and future days", async () => {
    assert.equal((await addFoodLog(A, { day: today, meal: "lunch", foodId: "khong-co", servingLabel: "1 tô", servingQty: 1 })).ok, false);
    assert.equal((await addFoodLog(A, { day: today, meal: "lunch", foodId: "pho-bo", servingLabel: "1 thùng", servingQty: 1 })).ok, false);
    assert.equal((await addFoodLog(A, { day: "2999-01-01", meal: "lunch", foodId: "pho-bo", servingLabel: "1 tô", servingQty: 1 })).ok, false);
  });

  await check("another user can't see, edit or delete the entry", async () => {
    assert.equal((await getDayLogs(B, today)).length, 0);
    assert.equal((await updateFoodLog(B, { id: logId, meal: "dinner", servingLabel: "1 tô", servingQty: 3 })).ok, false);
    assert.equal((await deleteFoodLog(B, logId)).ok, false);
    const [row] = await db.select().from(foodLogs).where(eq(foodLogs.id, logId));
    assert.equal(row.meal, "breakfast");
    assert.equal(row.servingQty, 1.5);
  });

  await check("editing recomputes nutrients", async () => {
    const before = (await getDayLogs(A, today))[0];
    assert.ok((await updateFoodLog(A, { id: logId, meal: "breakfast", servingLabel: "1 tô", servingQty: 1 })).ok);
    const after = (await getDayLogs(A, today))[0];
    assert.ok(Math.abs(after.kcal - before.kcal / 1.5) <= 1, `${after.kcal} vs ${before.kcal}`);
  });

  const owner = (await db.select().from(profiles).where(eq(profiles.id, A)))[0] as OnboardedProfile;
  const setup = (await getNutritionSetup(owner))!;

  await check("generated plans never contain the user's allergens (rules path)", async () => {
    const r = await generateMealPlans(setup, A, today, 7, "check");
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.source, "rules");
    for (const day of r.days) {
      const plan = await getMealPlan(A, day);
      assert.ok(plan && plan.items.length > 0, `no items for ${day}`);
      for (const item of plan.items) assert.ok(!item.food.allergens.includes("shellfish"), `${day}: ${item.food.id}`);
      assert.equal(new Set(plan.items.map((i) => i.foodId)).size, plan.items.length, "repeated dish within a day");
    }
  });

  await check("marking a planned meal eaten twice logs it once, and it can't be swapped after", async () => {
    const plan = (await getMealPlan(A, today))!;
    const item = plan.items[0];
    assert.ok((await markPlanItemEaten(A, item.id)).ok);
    assert.ok((await markPlanItemEaten(A, item.id)).ok);
    const fromPlan = (await getDayLogs(A, today)).filter((l) => l.planItemId === item.id);
    assert.equal(fromPlan.length, 1);
    assert.equal((await regeneratePlanItem(setup, A, item.id)).ok, false);
    assert.equal((await markPlanItemEaten(B, item.id)).ok, false, "other user marked it");
  });

  await check("regenerating the day keeps eaten items", async () => {
    const eatenBefore = (await getMealPlan(A, today))!.items.filter((i) => i.eatenLogId).map((i) => i.id);
    assert.ok((await generateMealPlans(setup, A, today, 1, "again")).ok);
    const after = (await getMealPlan(A, today))!;
    for (const id of eatenBefore) assert.ok(after.items.some((i) => i.id === id));
    const meals = after.items.map((i) => i.meal);
    assert.equal(new Set(meals.filter((m) => m !== "snack")).size, meals.filter((m) => m !== "snack").length, "meal planned twice");
  });

  await check("swaps reject allergens and other users; portions adjust in quarters", async () => {
    const plan = (await getMealPlan(A, today))!;
    const open = plan.items.find((i) => !i.eatenLogId && i.meal !== "snack")!;
    const [shellfishDish] = await db.select({ id: schema.foods.id }).from(schema.foods).where(eq(schema.foods.id, "bun-rieu"));
    if (shellfishDish) assert.equal((await replacePlanItem(setup, A, open.id, "bun-rieu")).ok, false);
    assert.equal((await adjustPlanItem(B, open.id, 2)).ok, false);
    assert.ok((await adjustPlanItem(A, open.id, 1.3)).ok);
    const updated = (await getMealPlan(A, today))!.items.find((i) => i.id === open.id)!;
    assert.equal(updated.servingQty, 1.25);
  });

  await check("logging a planned dish by hand and then tapping 'Đã ăn' counts it once", async () => {
    const plan = (await getMealPlan(A, today))!;
    const open = plan.items.find((i) => !i.eatenLogId)!;
    // By hand first (search / coach), then the plan button: one entry, linked to the plan.
    assert.ok((await addFoodLog(A, { day: today, meal: open.meal, foodId: open.foodId, servingLabel: open.servingLabel, servingQty: 1 })).ok);
    assert.ok((await markPlanItemEaten(A, open.id)).ok);
    const same = (await getDayLogs(A, today)).filter((l) => l.meal === open.meal && l.foodId === open.foodId);
    assert.equal(same.length, 1);
    assert.equal(same[0].planItemId, open.id);
  });

  await check("un-marking removes only that diary entry", async () => {
    const plan = (await getMealPlan(A, today))!;
    const eaten = plan.items.find((i) => i.eatenLogId)!;
    assert.ok((await unmarkPlanItemEaten(A, eaten.id)).ok);
    const logs = await getDayLogs(A, today);
    assert.ok(!logs.some((l) => l.planItemId === eaten.id));
    assert.ok(logs.some((l) => l.id === logId), "manual entry was removed");
  });

  await check("existing workout, chat and profile data is unchanged", async () => {
    await db.delete(profiles).where(inArray(profiles.id, [A, B]));
    assert.deepEqual(await counts(), before);
  });

  console.log(`\n${passed} checks passed.`);
}

main()
  .catch((error) => {
    console.error("\n✖", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    // Cascades to nutrition profile, diary and plans.
    await db.delete(profiles).where(inArray(profiles.id, [A, B]));
    process.exit();
  });
