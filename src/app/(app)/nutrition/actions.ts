"use server";

import { generateText, Output } from "ai";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AllModelsFailedError, withFallback } from "@/lib/ai/models";
import { consumeAiQuota, QuotaExceededError } from "@/lib/ai/quota";
import { requireOnboardedProfile, requireUserId } from "@/lib/auth";
import { dayKey, TZ } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import { MEAL_TYPES } from "@/lib/db/enums";
import { addFoodLog, copyMeal, dayTotals, deleteFoodLog, getDayLogs, updateFoodLog, type DiaryResult, type LogInput } from "@/lib/nutrition/diary";
import { getPlannerFoods, searchFoods } from "@/lib/nutrition/foods";
import {
  adjustPlanItem,
  generateMealPlans,
  markPlanItemEaten,
  regeneratePlanItem,
  replacePlanItem,
  unmarkPlanItemEaten,
} from "@/lib/nutrition/meal-plans";
import { mealSlots } from "@/lib/nutrition/planner";
import { subtractMacros } from "@/lib/nutrition/portions";
import { nutritionProfileSchema, targetsSchema } from "@/lib/nutrition/profile";
import { getNutritionSetup, plannerPrefs } from "@/lib/nutrition/setup";
import { mealForHour, parseMealRequest, suggestMeals, type MealRequest } from "@/lib/nutrition/suggest";
import { containsKeyword } from "@/lib/nutrition/text";

// Server Actions for the nutrition section. Each one re-checks the session and
// passes the signed-in user's id to lib/nutrition, which scopes every query.

export type FormState = { error?: string; saved?: boolean } | undefined;

// ---------------------------------------------------------------------------
// Profile and targets
// ---------------------------------------------------------------------------

export async function saveNutritionProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = nutritionProfileSchema.safeParse({
    ...Object.fromEntries(formData),
    allergies: formData.getAll("allergies"),
    restrictions: formData.getAll("restrictions"),
    healthFlags: formData.getAll("healthFlags"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  await db
    .insert(schema.nutritionProfiles)
    .values({ userId, ...parsed.data })
    .onConflictDoUpdate({ target: schema.nutritionProfiles.userId, set: parsed.data });

  if (formData.get("next") === "dashboard") redirect("/nutrition");
  refresh();
  return { saved: true };
}

export async function saveTargets(_prev: FormState, formData: FormData): Promise<FormState> {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  if (!setup) return { error: "Hãy lưu hồ sơ dinh dưỡng trước." };
  const parsed = targetsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  // Custom targets still can't go below the safety floor the calculator uses.
  const floor = profile.sex === "male" ? 1500 : 1200;
  if (parsed.data.kcal < floor) {
    return { error: `Mức calo thấp nhất ứng dụng hỗ trợ là ${floor.toLocaleString("vi-VN")} kcal. Muốn thấp hơn, hãy làm theo hướng dẫn của bác sĩ.` };
  }
  if (setup.calculated.restricted && parsed.data.kcal < setup.calculated.kcal - 100) {
    return { error: "Với lưu ý sức khỏe hoặc độ tuổi của bạn, ứng dụng không đặt mức ăn thiếu. Hãy hỏi bác sĩ hoặc chuyên gia dinh dưỡng." };
  }

  await db
    .update(schema.nutritionProfiles)
    .set({
      targetMode: "custom",
      targetKcal: parsed.data.kcal,
      targetProtein: parsed.data.protein,
      targetCarbs: parsed.data.carbs,
      targetFat: parsed.data.fat,
      customBasisKcal: setup.calculated.kcal,
    })
    .where(eqUser(profile.id));
  refresh();
  return { saved: true };
}

export async function resetTargetsAction() {
  const userId = await requireUserId();
  await db
    .update(schema.nutritionProfiles)
    .set({ targetMode: "auto", targetKcal: null, targetProtein: null, targetCarbs: null, targetFat: null, customBasisKcal: null })
    .where(eqUser(userId));
  refresh();
}

const eqUser = (userId: string) => eq(schema.nutritionProfiles.userId, userId);

// ---------------------------------------------------------------------------
// Diary
// ---------------------------------------------------------------------------

export async function searchFoodsAction(query: string) {
  await requireUserId();
  const q = String(query ?? "").slice(0, 60);
  const rows = await searchFoods(q, 20);
  return rows.map((f) => ({
    id: f.id,
    nameVi: f.nameVi,
    category: f.category,
    kind: f.kind,
    kcal: f.kcal,
    protein: f.protein,
    carbs: f.carbs,
    fat: f.fat,
    servings: f.servings,
    allergens: f.allergens,
    animals: f.animals,
    confidence: f.confidence,
    searchText: f.searchText,
    aliases: f.aliases,
  }));
}

export type FoodHit = Awaited<ReturnType<typeof searchFoodsAction>>[number];

export async function addFoodLogAction(input: LogInput): Promise<DiaryResult> {
  const userId = await requireUserId();
  const result = await addFoodLog(userId, input);
  if (result.ok) refresh();
  return result;
}

export async function updateFoodLogAction(input: { id: string; meal: string; servingLabel: string; servingQty: number }): Promise<DiaryResult> {
  const userId = await requireUserId();
  const meal = z.enum(MEAL_TYPES).safeParse(input.meal);
  if (!meal.success) return { ok: false, error: "Bữa ăn không hợp lệ." };
  const result = await updateFoodLog(userId, { ...input, meal: meal.data });
  if (result.ok) refresh();
  return result;
}

export async function deleteFoodLogAction(id: string): Promise<DiaryResult> {
  const userId = await requireUserId();
  const result = await deleteFoodLog(userId, id);
  if (result.ok) refresh();
  return result;
}

export async function copyMealAction(fromDay: string, meal: string, toDay: string): Promise<DiaryResult> {
  const userId = await requireUserId();
  const m = z.enum(MEAL_TYPES).safeParse(meal);
  if (!m.success) return { ok: false, error: "Bữa ăn không hợp lệ." };
  const result = await copyMeal(userId, fromDay, m.data, toDay);
  if (result.ok) refresh();
  return result;
}

// ---------------------------------------------------------------------------
// Meal plans
// ---------------------------------------------------------------------------

export type PlanActionState = { error?: string; notice?: string } | undefined;

export async function generatePlanAction(_prev: PlanActionState, formData: FormData): Promise<PlanActionState> {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  if (!setup) redirect("/nutrition/profile");
  const day = String(formData.get("day") ?? "");
  const days = formData.get("days") === "7" ? 7 : 1;

  const result = await generateMealPlans(setup, profile.id, day, days, String(Date.now()));
  if (!result.ok) return { error: result.error };
  refresh();
  const notices: string[] = [];
  if (result.source === "rules") notices.push("AI đang bận nên thực đơn được chọn theo quy tắc từ cơ sở dữ liệu món ăn.");
  if (result.emptyMeals.length > 0) notices.push("Một số bữa không có món phù hợp với hạn chế ăn uống của bạn nên được để trống.");
  return { notice: notices.join(" ") || undefined };
}

async function withSetup<T>(run: (setup: NonNullable<Awaited<ReturnType<typeof getNutritionSetup>>>, userId: string) => Promise<T>) {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  if (!setup) redirect("/nutrition/profile");
  return run(setup, profile.id);
}

export async function replacePlanItemAction(itemId: string, foodId: string): Promise<DiaryResult> {
  const result = await withSetup((setup, userId) => replacePlanItem(setup, userId, itemId, foodId));
  if (result.ok) refresh();
  return result;
}

export async function regeneratePlanItemAction(itemId: string): Promise<DiaryResult> {
  const result = await withSetup((setup, userId) => regeneratePlanItem(setup, userId, itemId));
  if (result.ok) refresh();
  return result;
}

export async function adjustPlanItemAction(itemId: string, qty: number): Promise<DiaryResult> {
  const userId = await requireUserId();
  const result = await adjustPlanItem(userId, itemId, qty);
  if (result.ok) refresh();
  return result;
}

export async function markEatenAction(itemId: string, eaten: boolean): Promise<DiaryResult> {
  const userId = await requireUserId();
  const result = eaten ? await markPlanItemEaten(userId, itemId) : await unmarkPlanItemEaten(userId, itemId);
  if (result.ok) refresh();
  return result;
}

// ---------------------------------------------------------------------------
// "Hôm nay ăn gì?"
// ---------------------------------------------------------------------------

const aiRequestSchema = z.object({
  meal: z.enum(MEAL_TYPES).nullable().describe("Bữa người dùng hỏi, null nếu không rõ"),
  maxPriceVnd: z.number().int().min(0).max(5_000_000).nullable().describe("Ngân sách tối đa cho bữa này (VND), null nếu không nêu"),
  context: z.enum(["home", "out"]).nullable().describe("home = tự nấu ở nhà, out = mua/ăn ngoài, null nếu không nêu"),
  maxPrepMinutes: z.number().int().min(0).max(240).nullable(),
  highProtein: z.boolean(),
  exclude: z.array(z.string().max(30)).max(5).describe("Món hoặc nguyên liệu muốn tránh lần này, tiếng Việt"),
});

/** Asks the AI to read a request the rules couldn't; only structured filters come back, never foods or numbers. */
async function interpretWithAi(userId: string, text: string): Promise<Partial<MealRequest> | null> {
  try {
    await consumeAiQuota(userId, "suggest");
    const { result } = await withFallback(
      async (model, { abortSignal }) => {
        const { output } = await generateText({
          model,
          system:
            "Bạn đọc yêu cầu gợi ý bữa ăn bằng tiếng Việt và trích ra bộ lọc có cấu trúc. Chỉ điền những gì người dùng nói rõ; không đoán.",
          prompt: text,
          output: Output.object({ schema: aiRequestSchema }),
          maxRetries: 0,
          abortSignal,
        });
        return output;
      },
      { tier: "fast", timeoutMs: 15_000 },
    );
    return {
      meal: result.meal ?? undefined,
      maxPriceVnd: result.maxPriceVnd ?? undefined,
      context: result.context ?? undefined,
      maxPrepMinutes: result.maxPrepMinutes ?? undefined,
      highProtein: result.highProtein || undefined,
      exclude: result.exclude,
    };
  } catch (error) {
    if (error instanceof QuotaExceededError || error instanceof AllModelsFailedError) return null;
    throw error;
  }
}

const suggestInput = z.object({
  text: z.string().max(300).default(""),
  meal: z.enum(MEAL_TYPES).optional(),
  maxPriceVnd: z.number().int().min(5000).max(5_000_000).optional(),
  context: z.enum(["home", "out"]).optional(),
  maxPrepMinutes: z.number().int().min(0).max(240).optional(),
  highProtein: z.boolean().optional(),
});

export type SuggestResponse =
  | {
      ok: true;
      meal: (typeof MEAL_TYPES)[number];
      understood: string[];
      remaining: { kcal: number; protein: number };
      loggedToday: boolean;
      /** Foods the user mentioned eating that aren't in today's diary. */
      unlogged: string[];
      options: {
        foodId: string;
        nameVi: string;
        servingLabel: string;
        servingQty: number;
        grams: number;
        kcal: number;
        protein: number;
        carbs: number;
        fat: number;
        price: number | null;
        prepMinutes: number;
        context: string;
        confidence: string;
        reason: string;
        note?: string;
      }[];
      usedAi: boolean;
    }
  | { ok: false; error: string };

export async function suggestMealsAction(raw: z.input<typeof suggestInput>): Promise<SuggestResponse> {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  if (!setup) return { ok: false, error: "Hãy lưu hồ sơ dinh dưỡng trước để nhận gợi ý." };
  const parsed = suggestInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Yêu cầu không hợp lệ." };
  const input = parsed.data;

  let req = parseMealRequest(input.text);
  const ruleFound =
    req.meal || req.maxPriceVnd || req.context || req.maxPrepMinutes || req.highProtein || req.exclude.length || req.alreadyAte.length;
  let usedAi = false;
  if (input.text.trim().length >= 6 && !ruleFound) {
    const ai = await interpretWithAi(profile.id, input.text);
    if (ai) {
      req = { ...req, ...ai, exclude: ai.exclude ?? [] };
      usedAi = true;
    }
  }
  // Explicit chips win over what was read from the text.
  req = {
    ...req,
    ...(input.meal && { meal: input.meal }),
    ...(input.maxPriceVnd && { maxPriceVnd: input.maxPriceVnd }),
    ...(input.context && { context: input.context }),
    ...(input.maxPrepMinutes !== undefined && { maxPrepMinutes: input.maxPrepMinutes }),
    ...(input.highProtein && { highProtein: true }),
  };

  const now = new Date();
  const today = dayKey(now);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", hour12: false }).format(now));
  const meal = req.meal ?? mealForHour(hour);

  const logs = await getDayLogs(profile.id, today);
  const totals = dayTotals(logs).day;
  const remaining = subtractMacros(setup.targets, totals);
  const slots = mealSlots(setup.nutrition.mealsPerDay);
  const eatenMeals = new Set(logs.map((l) => l.meal));
  const idx = slots.indexOf(meal);
  const mealsLeft = Math.max(1, slots.filter((s, i) => (idx === -1 ? !eatenMeals.has(s) : i >= idx) && !eatenMeals.has(s)).length);

  const unlogged = req.alreadyAte.filter((a) => !logs.some((l) => containsKeyword(l.foodName, a)));
  const foods = await getPlannerFoods();
  const options = suggestMeals(foods, plannerPrefs(setup.nutrition), { ...req, meal }, remaining, {
    mealsLeft,
    eatenTodayIds: logs.map((l) => l.foodId),
    seed: `${today}:${input.text}`,
  });

  const understood: string[] = [];
  if (req.maxPriceVnd) understood.push(`tối đa ${req.maxPriceVnd.toLocaleString("vi-VN")}đ`);
  if (req.context === "home") understood.push("nấu ở nhà");
  if (req.context === "out") understood.push("mua/ăn ngoài");
  if (req.maxPrepMinutes !== undefined) understood.push(`chuẩn bị ≤ ${req.maxPrepMinutes} phút`);
  if (req.highProtein) understood.push("nhiều đạm");
  for (const e of req.exclude) understood.push(`tránh "${e}"`);

  return {
    ok: true,
    meal,
    understood,
    remaining: { kcal: Math.round(remaining.kcal), protein: Math.round(remaining.protein) },
    loggedToday: logs.length > 0,
    unlogged,
    usedAi,
    options: options.map((o) => ({
      foodId: o.food.id,
      nameVi: o.food.nameVi,
      servingLabel: o.food.servings[0].label,
      servingQty: o.qty,
      grams: o.grams,
      kcal: Math.round(o.macros.kcal),
      protein: Math.round(o.macros.protein),
      carbs: Math.round(o.macros.carbs),
      fat: Math.round(o.macros.fat),
      price: o.price,
      prepMinutes: o.food.prepMinutes,
      context: o.food.context,
      confidence: o.food.confidence,
      reason: o.reason,
      note: o.note,
    })),
  };
}

