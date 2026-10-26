import "server-only";
import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { addDays, dayKey } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import { MEAL_TYPES, type MealType } from "@/lib/db/enums";
import { getFood, type Food } from "./foods";
import { gramsFor, macrosFor, roundMacros, sumMacros, type Macros } from "./portions";

// Food diary writes and reads. Every function takes the signed-in user's id and
// scopes queries to it; callers (Server Actions, coach tools) never pass a row
// id without the user id. Nutrients are computed here from the food record.

const { foodLogs } = schema;

export type FoodLog = typeof foodLogs.$inferSelect;
export type DiaryResult<T = unknown> = { ok: true; summary: string; data?: T } | { ok: false; error: string };

/** Day keys the diary accepts: the last year up to today (Vietnam time). */
export function isLoggableDay(day: string, today = dayKey(new Date())) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today && day >= addDays(today, -366);
}

export const logInput = z.object({
  day: z.string(),
  meal: z.enum(MEAL_TYPES),
  foodId: z.string().min(1).max(80),
  servingLabel: z.string().min(1).max(40),
  servingQty: z.number().positive().max(3000),
  clientId: z.uuid().optional(),
});
export type LogInput = z.infer<typeof logInput>;

function computeEntry(food: Food, servingLabel: string, servingQty: number) {
  const grams = gramsFor(food.servings, servingLabel, servingQty);
  if (grams === null) return null;
  return { grams, macros: roundMacros(macrosFor(food, grams)) };
}

/**
 * Adds a food to a meal. A repeated clientId (double-tap, retried request)
 * returns the existing entry instead of creating a second one.
 */
export async function addFoodLog(userId: string, raw: LogInput, planItemId?: string): Promise<DiaryResult<{ id: string }>> {
  const parsed = logInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Thông tin món ăn không hợp lệ." };
  const input = parsed.data;
  if (!isLoggableDay(input.day)) return { ok: false, error: "Chỉ ghi được cho hôm nay hoặc các ngày trước." };

  const food = await getFood(input.foodId);
  if (!food) return { ok: false, error: "Không tìm thấy món này trong cơ sở dữ liệu." };
  const entry = computeEntry(food, input.servingLabel, input.servingQty);
  if (!entry) return { ok: false, error: "Khẩu phần không hợp lệ." };

  // Logging a dish that is also planned for this meal counts as eating the
  // planned item, so a later "Đã ăn" tap on the plan can't add it a second time.
  planItemId ??= await matchingPlanItem(userId, input.day, input.meal, food.id);

  const [row] = await db
    .insert(foodLogs)
    .values({
      userId,
      loggedOn: input.day,
      meal: input.meal,
      foodId: food.id,
      foodName: food.nameVi,
      grams: entry.grams,
      servingLabel: input.servingLabel,
      servingQty: input.servingQty,
      ...entry.macros,
      confidence: food.confidence,
      planItemId: planItemId ?? null,
      clientId: input.clientId ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: foodLogs.id });

  if (!row) {
    // Conflict: same clientId (duplicate submit) or the plan item is already logged.
    const [existing] = await db
      .select({ id: foodLogs.id })
      .from(foodLogs)
      .where(
        and(
          eq(foodLogs.userId, userId),
          planItemId ? eq(foodLogs.planItemId, planItemId) : eq(foodLogs.clientId, input.clientId ?? sql`null`),
        ),
      )
      .limit(1);
    if (existing) return { ok: true, summary: `${food.nameVi} đã có trong nhật ký.`, data: { id: existing.id } };
    return { ok: false, error: "Không ghi được món này, bạn thử lại nhé." };
  }
  return {
    ok: true,
    summary: `Đã ghi ${food.nameVi} (~${entry.macros.kcal} kcal).`,
    data: { id: row.id },
  };
}

/** An un-eaten item of the user's plan for this day and meal with the same food, if any. */
async function matchingPlanItem(userId: string, day: string, meal: MealType, foodId: string) {
  const { mealPlans, mealPlanItems } = schema;
  const [item] = await db
    .select({ id: mealPlanItems.id })
    .from(mealPlanItems)
    .innerJoin(mealPlans, eq(mealPlans.id, mealPlanItems.mealPlanId))
    .leftJoin(foodLogs, eq(foodLogs.planItemId, mealPlanItems.id))
    .where(
      and(
        eq(mealPlans.userId, userId),
        eq(mealPlans.planDate, day),
        eq(mealPlanItems.meal, meal),
        eq(mealPlanItems.foodId, foodId),
        isNull(foodLogs.id),
      ),
    )
    .limit(1);
  return item?.id;
}

export const updateInput = z.object({
  id: z.uuid(),
  meal: z.enum(MEAL_TYPES),
  servingLabel: z.string().min(1).max(40),
  servingQty: z.number().positive().max(3000),
});

/** Changes the quantity or meal of one of the user's own entries. */
export async function updateFoodLog(userId: string, raw: z.infer<typeof updateInput>): Promise<DiaryResult> {
  const parsed = updateInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Thông tin không hợp lệ." };
  const input = parsed.data;

  const [log] = await db
    .select({ foodId: foodLogs.foodId })
    .from(foodLogs)
    .where(and(eq(foodLogs.id, input.id), eq(foodLogs.userId, userId)))
    .limit(1);
  if (!log) return { ok: false, error: "Không tìm thấy món trong nhật ký." };
  const food = await getFood(log.foodId);
  if (!food) return { ok: false, error: "Món này không còn trong cơ sở dữ liệu." };
  const entry = computeEntry(food, input.servingLabel, input.servingQty);
  if (!entry) return { ok: false, error: "Khẩu phần không hợp lệ." };

  await db
    .update(foodLogs)
    .set({ meal: input.meal, servingLabel: input.servingLabel, servingQty: input.servingQty, grams: entry.grams, ...entry.macros, confidence: food.confidence })
    .where(and(eq(foodLogs.id, input.id), eq(foodLogs.userId, userId)));
  return { ok: true, summary: `Đã cập nhật ${food.nameVi}.` };
}

export async function deleteFoodLog(userId: string, id: string): Promise<DiaryResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Không tìm thấy món." };
  const deleted = await db
    .delete(foodLogs)
    .where(and(eq(foodLogs.id, id), eq(foodLogs.userId, userId)))
    .returning({ name: foodLogs.foodName });
  if (deleted.length === 0) return { ok: false, error: "Không tìm thấy món trong nhật ký." };
  return { ok: true, summary: `Đã xoá ${deleted[0].name}.` };
}

/** Entries of one day, in meal order then the order they were added. */
export async function getDayLogs(userId: string, day: string) {
  const rows = await db
    .select()
    .from(foodLogs)
    .where(and(eq(foodLogs.userId, userId), eq(foodLogs.loggedOn, day)))
    .orderBy(asc(foodLogs.createdAt));
  const order = new Map(MEAL_TYPES.map((m, i) => [m, i]));
  return rows.sort((a, b) => order.get(a.meal)! - order.get(b.meal)!);
}

/** Totals for a set of entries, per meal and for the whole day. */
export function dayTotals(logs: Pick<FoodLog, "meal" | "kcal" | "protein" | "carbs" | "fat">[]) {
  const byMeal = Object.fromEntries(MEAL_TYPES.map((m) => [m, sumMacros(logs.filter((l) => l.meal === m))])) as Record<MealType, Macros>;
  return { day: sumMacros(logs), byMeal };
}

/**
 * Copies one meal from another day into `toDay` (e.g. "same breakfast as
 * yesterday"), recomputing nutrients from the current food records.
 */
export async function copyMeal(userId: string, fromDay: string, meal: MealType, toDay: string, toMeal: MealType = meal): Promise<DiaryResult> {
  if (!isLoggableDay(fromDay) || !isLoggableDay(toDay)) return { ok: false, error: "Ngày không hợp lệ." };
  const source = (await getDayLogs(userId, fromDay)).filter((l) => l.meal === meal);
  if (source.length === 0) return { ok: false, error: "Bữa đó chưa có món nào." };

  let added = 0;
  for (const log of source) {
    const r = await addFoodLog(userId, { day: toDay, meal: toMeal, foodId: log.foodId, servingLabel: log.servingLabel, servingQty: log.servingQty });
    if (r.ok) added++;
  }
  return added > 0 ? { ok: true, summary: `Đã thêm ${added} món.` } : { ok: false, error: "Không chép được bữa ăn." };
}

/** Foods the user logged most in the last 30 days, with their usual portion, for one-tap re-logging. */
export async function getFrequentFoods(userId: string, limit = 8) {
  const since = addDays(dayKey(new Date()), -30);
  return db
    .select({
      foodId: foodLogs.foodId,
      foodName: sql<string>`max(${foodLogs.foodName})`,
      servingLabel: sql<string>`mode() within group (order by ${foodLogs.servingLabel})`,
      servingQty: sql<number>`mode() within group (order by ${foodLogs.servingQty})`.mapWith(Number),
      kcal: sql<number>`round(avg(${foodLogs.kcal}))`.mapWith(Number),
      times: sql<number>`count(*)`.mapWith(Number),
    })
    .from(foodLogs)
    .where(and(eq(foodLogs.userId, userId), gte(foodLogs.loggedOn, since)))
    .groupBy(foodLogs.foodId)
    .orderBy(desc(sql`count(*)`))
    .limit(limit);
}

/** Per-day totals between two day keys (inclusive), only for days with at least one entry. */
export async function getDailyTotals(userId: string, from: string, to: string) {
  return db
    .select({
      day: foodLogs.loggedOn,
      kcal: sql<number>`sum(${foodLogs.kcal})`.mapWith(Number),
      protein: sql<number>`sum(${foodLogs.protein})`.mapWith(Number),
      carbs: sql<number>`sum(${foodLogs.carbs})`.mapWith(Number),
      fat: sql<number>`sum(${foodLogs.fat})`.mapWith(Number),
      entries: sql<number>`count(*)`.mapWith(Number),
      estimated: sql<number>`count(*) filter (where ${foodLogs.confidence} <> 'reference')`.mapWith(Number),
    })
    .from(foodLogs)
    .where(and(eq(foodLogs.userId, userId), gte(foodLogs.loggedOn, from), lte(foodLogs.loggedOn, to)))
    .groupBy(foodLogs.loggedOn)
    .orderBy(asc(foodLogs.loggedOn));
}

/** A day key from the URL, clamped to what the diary shows: up to a year back, never the future. */
export function clampDay(day: string | string[] | undefined, today = dayKey(new Date())) {
  return typeof day === "string" && isLoggableDay(day, today) ? day : today;
}
