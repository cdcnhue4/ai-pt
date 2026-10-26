import "server-only";
import { generateText, Output } from "ai";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { AllModelsFailedError, withFallback } from "@/lib/ai/models";
import { consumeAiQuota, QuotaExceededError } from "@/lib/ai/quota";
import { addDays, dayKey } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import type { MealType } from "@/lib/db/enums";
import { addFoodLog, type DiaryResult } from "./diary";
import { MEAL_LABEL } from "./food-data";
import { getPlannerFoods } from "./foods";
import { aiPlanSchema, applyAiPlan, buildPlanPrompt, PLAN_SYSTEM_PROMPT, rulePlans, type DayPlan } from "./plan-builder";
import { fitsKitchen, portionOf, rankForSlot, reasonFor, slotTargets, validatePick, type PlannerFood, type SlotTarget } from "./planner";
import { quarterStep } from "./portions";
import { isAllowed } from "./restrictions";
import { plannerPrefs, type NutritionSetup } from "./setup";

// Meal plans. The AI only chooses among foods that already passed the user's
// allergy/diet/kitchen filters, by id, and writes the "why"; portions, totals
// and prices are computed by application code, and every pick is re-validated.
// When no model answers (or the daily quota is used up) the rule-based planner
// builds the plan instead, and the UI says so.

const { mealPlans, mealPlanItems, foodLogs, foods } = schema;

export type MealPlanView = NonNullable<Awaited<ReturnType<typeof getMealPlan>>>;
export type PlanItemView = MealPlanView["items"][number];

/** A day's plan with its items, foods and whether each item is already in the diary. */
export async function getMealPlan(userId: string, day: string) {
  const [plan] = await db
    .select()
    .from(mealPlans)
    .where(and(eq(mealPlans.userId, userId), eq(mealPlans.planDate, day)))
    .limit(1);
  if (!plan) return null;

  const rows = await db
    .select({ item: mealPlanItems, food: foods, eatenLogId: foodLogs.id })
    .from(mealPlanItems)
    .innerJoin(foods, eq(foods.id, mealPlanItems.foodId))
    .leftJoin(foodLogs, eq(foodLogs.planItemId, mealPlanItems.id))
    .where(eq(mealPlanItems.mealPlanId, plan.id))
    .orderBy(asc(mealPlanItems.position));
  return { ...plan, items: rows.map((r) => ({ ...r.item, food: r.food, eatenLogId: r.eatenLogId })) };
}

/** Day keys of the next days that already have a plan, for the week strip. */
export async function getPlannedDays(userId: string, from: string, to: string) {
  const rows = await db
    .select({ day: mealPlans.planDate })
    .from(mealPlans)
    .where(and(eq(mealPlans.userId, userId), gte(mealPlans.planDate, from), lte(mealPlans.planDate, to)));
  return rows.map((r) => r.day);
}

export type GenerateResult =
  | { ok: true; source: "ai" | "rules"; days: string[]; emptyMeals: MealType[] }
  | { ok: false; error: string };

/**
 * Generates and saves plans for `days` consecutive days starting at `startDay`.
 * Items already marked as eaten are kept, and their meal isn't re-planned.
 */
export async function generateMealPlans(setup: NutritionSetup, userId: string, startDay: string, days: 1 | 7, salt = ""): Promise<GenerateResult> {
  const today = dayKey(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDay) || startDay < addDays(today, -1) || startDay > addDays(today, 14)) {
    return { ok: false, error: "Chỉ lập thực đơn cho hôm nay và 2 tuần tới." };
  }
  const prefs = plannerPrefs(setup.nutrition);
  const allFoods = await getPlannerFoods();
  const foods = allFoods.filter((f) => f.mealTypes.length > 0 && isAllowed(f, prefs) && fitsKitchen(f, prefs.cookingTime));
  if (foods.length === 0) return { ok: false, error: "Không có món nào phù hợp với hạn chế ăn uống của bạn trong cơ sở dữ liệu." };

  const dayKeys = Array.from({ length: days }, (_, i) => addDays(startDay, i));
  const eaten = await eatenMealsByDay(userId, dayKeys);
  const skipMeals = dayKeys.map((d) => eaten.get(d) ?? new Set<MealType>());
  const targets = slotTargets(prefs, setup.targets);
  const seed = `${userId}:${startDay}:${salt}`;

  let plans: DayPlan[];
  let source: "ai" | "rules" = "ai";
  let aiModel: string | null = null;
  let notes: string | null = null;
  try {
    await consumeAiQuota(userId, "meal");
    const prompt = buildPlanPrompt(prefs, targets, days, foods);
    const { result, modelId } = await withFallback(
      async (model, { abortSignal }) => {
        const { output } = await generateText({
          model,
          system: PLAN_SYSTEM_PROMPT,
          prompt,
          output: Output.object({ schema: aiPlanSchema }),
          maxRetries: 0,
          abortSignal,
        });
        return { plans: applyAiPlan(output, days, foods, prefs, targets, seed, skipMeals), notes: output.notes.trim().slice(0, 300) };
      },
      { timeoutMs: 45_000 },
    );
    plans = result.plans;
    notes = result.notes || null;
    aiModel = modelId;
  } catch (error) {
    if (!(error instanceof QuotaExceededError) && !(error instanceof AllModelsFailedError)) throw error;
    if (error instanceof AllModelsFailedError) console.warn("[meal-plan] AI unavailable, using rules", error.errors.map((e) => e.modelId));
    plans = rulePlans(foods, prefs, setup.targets, days, seed, skipMeals);
    source = "rules";
  }

  await savePlans(userId, dayKeys, plans, { source, aiModel, notes });
  return { ok: true, source, days: dayKeys, emptyMeals: [...new Set(plans.flatMap((p) => p.empty))] };
}

async function eatenMealsByDay(userId: string, dayKeys: string[]) {
  const rows = await db
    .select({ day: mealPlans.planDate, meal: mealPlanItems.meal })
    .from(mealPlanItems)
    .innerJoin(mealPlans, eq(mealPlans.id, mealPlanItems.mealPlanId))
    .innerJoin(foodLogs, eq(foodLogs.planItemId, mealPlanItems.id))
    .where(and(eq(mealPlans.userId, userId), inArray(mealPlans.planDate, dayKeys)));
  const map = new Map<string, Set<MealType>>();
  for (const r of rows) map.set(r.day, (map.get(r.day) ?? new Set()).add(r.meal));
  return map;
}

/** Replaces each day's un-eaten items in one transaction, so a failed save leaves the old plan intact. */
async function savePlans(
  userId: string,
  dayKeys: string[],
  plans: DayPlan[],
  meta: { source: string; aiModel: string | null; notes: string | null },
) {
  await db.transaction(async (tx) => {
    for (const [i, day] of dayKeys.entries()) {
      const [plan] = await tx
        .insert(mealPlans)
        .values({ userId, planDate: day, ...meta })
        .onConflictDoUpdate({ target: [mealPlans.userId, mealPlans.planDate], set: { ...meta, updatedAt: new Date() } })
        .returning({ id: mealPlans.id });

      const eatenIds = (
        await tx
          .select({ id: mealPlanItems.id })
          .from(mealPlanItems)
          .innerJoin(foodLogs, eq(foodLogs.planItemId, mealPlanItems.id))
          .where(and(eq(mealPlanItems.mealPlanId, plan.id), isNotNull(foodLogs.id)))
      ).map((r) => r.id);
      const existing = await tx.select({ id: mealPlanItems.id }).from(mealPlanItems).where(eq(mealPlanItems.mealPlanId, plan.id));
      const toDelete = existing.map((e) => e.id).filter((id) => !eatenIds.includes(id));
      if (toDelete.length > 0) await tx.delete(mealPlanItems).where(inArray(mealPlanItems.id, toDelete));

      const rows = plans[i].items.map((item) => ({
        mealPlanId: plan.id,
        meal: item.meal,
        position: item.position,
        foodId: item.portion.food.id,
        grams: item.portion.grams,
        servingLabel: item.portion.food.servings[0].label,
        servingQty: item.portion.qty,
        reason: item.reason,
        alternatives: item.alternatives,
      }));
      if (rows.length > 0) await tx.insert(mealPlanItems).values(rows);
    }
  });
}

// ---------------------------------------------------------------------------
// Editing one item
// ---------------------------------------------------------------------------

async function ownItem(userId: string, itemId: string) {
  if (!z.uuid().safeParse(itemId).success) return null;
  const [row] = await db
    .select({ item: mealPlanItems, planDate: mealPlans.planDate, eatenLogId: foodLogs.id })
    .from(mealPlanItems)
    .innerJoin(mealPlans, eq(mealPlans.id, mealPlanItems.mealPlanId))
    .leftJoin(foodLogs, eq(foodLogs.planItemId, mealPlanItems.id))
    .where(and(eq(mealPlanItems.id, itemId), eq(mealPlans.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** The slot's target, reconstructed from the item's current calories (so a replacement keeps the meal size). */
async function itemTarget(setup: NutritionSetup, item: typeof mealPlanItems.$inferSelect, current: PlannerFood | undefined): Promise<SlotTarget> {
  const prefs = plannerPrefs(setup.nutrition);
  const slot = slotTargets(prefs, setup.targets).find((t) => t.meal === item.meal);
  const kcal = current ? (current.kcal * item.grams) / 100 : (slot?.kcal ?? 500);
  return { meal: item.meal, kcal, protein: slot?.protein ?? 25, budget: slot?.budget ?? null };
}

async function siblingFoodIds(planId: string, exceptItemId: string) {
  const rows = await db.select({ id: mealPlanItems.id, foodId: mealPlanItems.foodId }).from(mealPlanItems).where(eq(mealPlanItems.mealPlanId, planId));
  return new Set(rows.filter((r) => r.id !== exceptItemId).map((r) => r.foodId));
}

/** Swaps one planned dish for another food (validated against the user's rules), keeping the meal's size. */
export async function replacePlanItem(setup: NutritionSetup, userId: string, itemId: string, foodId: string): Promise<DiaryResult> {
  const row = await ownItem(userId, itemId);
  if (!row) return { ok: false, error: "Không tìm thấy món trong thực đơn." };
  if (row.eatenLogId) return { ok: false, error: "Món này đã ghi vào nhật ký, không đổi được nữa." };

  const foods = await getPlannerFoods();
  const byId = new Map(foods.map((f) => [f.id, f]));
  const target = await itemTarget(setup, row.item, byId.get(row.item.foodId));
  const used = await siblingFoodIds(row.item.mealPlanId, itemId);
  const portion = validatePick(foodId, byId, plannerPrefs(setup.nutrition), target, used);
  if (!portion) return { ok: false, error: "Món này không hợp với bữa ăn hoặc hạn chế ăn uống của bạn." };

  await db
    .update(mealPlanItems)
    .set({
      foodId,
      grams: portion.grams,
      servingLabel: portion.food.servings[0].label,
      servingQty: portion.qty,
      reason: reasonFor(portion, target, setup.nutrition.goal),
      // The old dish becomes an alternative, so the swap can be undone in one tap.
      alternatives: [row.item.foodId, ...row.item.alternatives.filter((a) => a !== foodId && a !== row.item.foodId)].slice(0, 3),
    })
    .where(eq(mealPlanItems.id, itemId));
  return { ok: true, summary: `${MEAL_LABEL[row.item.meal]}: đổi sang ${portion.food.nameVi}.` };
}

/** Picks a different dish for one meal with the rules, leaving the rest of the plan untouched. */
export async function regeneratePlanItem(setup: NutritionSetup, userId: string, itemId: string): Promise<DiaryResult> {
  const row = await ownItem(userId, itemId);
  if (!row) return { ok: false, error: "Không tìm thấy món trong thực đơn." };
  if (row.eatenLogId) return { ok: false, error: "Món này đã ghi vào nhật ký, không đổi được nữa." };

  const foods = await getPlannerFoods();
  const prefs = plannerPrefs(setup.nutrition);
  const target = await itemTarget(setup, row.item, foods.find((f) => f.id === row.item.foodId));
  const used = await siblingFoodIds(row.item.mealPlanId, itemId);
  used.add(row.item.foodId);
  const ranked = rankForSlot(foods, { prefs, target, usedToday: used, recentCounts: new Map(), seed: `${itemId}:${Date.now()}` });
  const next = ranked[Math.floor(Math.random() * Math.min(3, ranked.length))];
  if (!next) return { ok: false, error: "Không còn món nào khác phù hợp cho bữa này." };
  return replacePlanItem(setup, userId, itemId, next.food.id);
}

/** Changes the portion of one planned item (quarter servings, 0.25–3). */
export async function adjustPlanItem(userId: string, itemId: string, qty: number): Promise<DiaryResult> {
  const row = await ownItem(userId, itemId);
  if (!row) return { ok: false, error: "Không tìm thấy món trong thực đơn." };
  if (row.eatenLogId) return { ok: false, error: "Món này đã ghi vào nhật ký. Hãy sửa khẩu phần trong nhật ký." };
  if (!Number.isFinite(qty)) return { ok: false, error: "Khẩu phần không hợp lệ." };
  const q = quarterStep(qty, 0.25, 3);
  const foods = await getPlannerFoods();
  const food = foods.find((f) => f.id === row.item.foodId);
  if (!food) return { ok: false, error: "Món này không còn trong cơ sở dữ liệu." };
  const portion = portionOf(food, q);
  await db.update(mealPlanItems).set({ servingQty: q, grams: portion.grams }).where(eq(mealPlanItems.id, itemId));
  return { ok: true, summary: `Đã đổi khẩu phần ${food.nameVi}.` };
}

/** Logs a planned item as eaten. The unique plan_item_id index makes a second tap a no-op. */
export async function markPlanItemEaten(userId: string, itemId: string): Promise<DiaryResult> {
  const row = await ownItem(userId, itemId);
  if (!row) return { ok: false, error: "Không tìm thấy món trong thực đơn." };
  if (row.eatenLogId) return { ok: true, summary: "Món này đã có trong nhật ký." };
  if (row.planDate > dayKey(new Date())) return { ok: false, error: "Chưa đến ngày của thực đơn này." };

  // Already logged by hand (search, suggestion or coach)? Link that entry instead of adding a second one.
  const [existing] = await db
    .update(foodLogs)
    .set({ planItemId: itemId })
    .where(
      inArray(
        foodLogs.id,
        db
          .select({ id: foodLogs.id })
          .from(foodLogs)
          .where(
            and(
              eq(foodLogs.userId, userId),
              eq(foodLogs.loggedOn, row.planDate),
              eq(foodLogs.meal, row.item.meal),
              eq(foodLogs.foodId, row.item.foodId),
              isNull(foodLogs.planItemId),
            ),
          )
          .limit(1),
      ),
    )
    .returning({ id: foodLogs.id });
  if (existing) return { ok: true, summary: "Món này đã có trong nhật ký; đã đánh dấu là đã ăn." };

  return addFoodLog(
    userId,
    { day: row.planDate, meal: row.item.meal, foodId: row.item.foodId, servingLabel: row.item.servingLabel, servingQty: row.item.servingQty },
    itemId,
  );
}

/** Removes the diary entry created from a planned item. */
export async function unmarkPlanItemEaten(userId: string, itemId: string): Promise<DiaryResult> {
  const row = await ownItem(userId, itemId);
  if (!row?.eatenLogId) return { ok: false, error: "Món này chưa được ghi." };
  await db.delete(foodLogs).where(and(eq(foodLogs.id, row.eatenLogId), eq(foodLogs.userId, userId)));
  return { ok: true, summary: "Đã bỏ khỏi nhật ký." };
}

/** Planned vs eaten item counts per day, for the adherence summary. */
export async function getPlanAdherence(userId: string, from: string, to: string) {
  const rows = await db
    .select({ day: mealPlans.planDate, itemId: mealPlanItems.id, logId: foodLogs.id })
    .from(mealPlanItems)
    .innerJoin(mealPlans, eq(mealPlans.id, mealPlanItems.mealPlanId))
    .leftJoin(foodLogs, eq(foodLogs.planItemId, mealPlanItems.id))
    .where(and(eq(mealPlans.userId, userId), gte(mealPlans.planDate, from), lte(mealPlans.planDate, to)));
  const byDay = new Map<string, { day: string; planned: number; eaten: number }>();
  for (const r of rows) {
    const d = byDay.get(r.day) ?? { day: r.day, planned: 0, eaten: 0 };
    d.planned++;
    if (r.logId) d.eaten++;
    byDay.set(r.day, d);
  }
  return [...byDay.values()];
}
