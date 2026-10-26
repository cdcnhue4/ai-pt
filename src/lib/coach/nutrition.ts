import "server-only";
import { tool } from "ai";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { OnboardedProfile } from "@/lib/auth";
import { addDays, dayKey, shortDate } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import { MEAL_TYPES } from "@/lib/db/enums";
import { addFoodLog, dayTotals, getDailyTotals, getDayLogs, isLoggableDay } from "@/lib/nutrition/diary";
import { ALLERGEN_LABEL, MEAL_LABEL, type Allergen } from "@/lib/nutrition/food-data";
import { getPlannerFoods, searchFoods } from "@/lib/nutrition/foods";
import { getMealPlan, getPlanAdherence, replacePlanItem } from "@/lib/nutrition/meal-plans";
import { mealSlots } from "@/lib/nutrition/planner";
import { macrosFor, subtractMacros } from "@/lib/nutrition/portions";
import { DIET_OPTIONS, NUTRITION_GOAL_OPTIONS, RESTRICTION_LABEL, type Restriction } from "@/lib/nutrition/profile";
import { summarizeNutrition } from "@/lib/nutrition/progress";
import { violations } from "@/lib/nutrition/restrictions";
import { getNutritionSetup, plannerPrefs, type NutritionSetup } from "@/lib/nutrition/setup";
import { mealForHour, suggestMeals } from "@/lib/nutrition/suggest";
import { getBodyWeights } from "@/lib/progress/queries";

// Nutrition context and tools for the coach. Reads come from the diary and the
// food database; the two writes (log a food, swap a planned dish) go through the
// same validated functions as the UI and require the user's explicit go-ahead.

export const NUTRITION_RULES = `Dinh dưỡng:
- Dùng phần DINH DƯỠNG bên dưới và các công cụ. Con số calo, đạm, giá LUÔN lấy từ công cụ hoặc dữ liệu được cung cấp; không tự ước tính hay bịa.
- Chỉ biết những gì người dùng đã ghi vào nhật ký. Không nói như thể biết họ đã ăn gì nếu chưa ghi; nếu họ kể đã ăn món chưa ghi, đề nghị ghi giúp.
- Calo, đạm của món ghép (phở, cơm tấm...) là ước tính theo công thức phổ biến; nói rõ khi cần.
- Gợi ý món: gọi suggestMeals (đã lọc dị ứng, chế độ ăn, ngân sách) hoặc searchFoods. Không gợi ý món có thành phần người dùng dị ứng.
- Ghi món vào nhật ký (logFood) hoặc đổi món trong thực đơn (replaceMealPlanItem): trước hết nói rõ sẽ ghi/đổi món gì, khẩu phần bao nhiêu, rồi hỏi "Bạn xác nhận nhé?". Chỉ gọi công cụ với confirmed=true sau khi người dùng đồng ý ở tin nhắn sau.
- Không chẩn đoán bệnh, không đo được tỉ lệ mỡ chính xác, không hứa kết quả. Một lần cân không chứng minh tăng/giảm mỡ.`;

const n = (v: number) => Math.round(v).toLocaleString("vi-VN");

/** Compact nutrition snapshot for the system prompt; empty when the user hasn't set nutrition up. */
export async function buildNutritionContext(profile: OnboardedProfile) {
  const setup = await getNutritionSetup(profile);
  if (!setup) return "DINH DƯỠNG: chưa thiết lập. Nếu người dùng hỏi về ăn uống, gợi ý vào mục Dinh dưỡng để thiết lập.";
  const today = dayKey(new Date());
  const [logs, plan, totals28, weights, adherence] = await Promise.all([
    getDayLogs(profile.id, today),
    getMealPlan(profile.id, today),
    getDailyTotals(profile.id, addDays(today, -27), today),
    getBodyWeights(profile.id),
    getPlanAdherence(profile.id, addDays(today, -27), today),
  ]);
  const { targets, nutrition: nut } = setup;
  const t = dayTotals(logs).day;
  const left = subtractMacros(targets, t);
  const summary = summarizeNutrition(totals28, targets, weights, adherence, today);

  const lines = [
    "DINH DƯỠNG:",
    `- Mục tiêu: ${NUTRITION_GOAL_OPTIONS[nut.goal].label}; mỗi ngày ${n(targets.kcal)} kcal, đạm ${targets.protein} g, tinh bột ${targets.carbs} g, béo ${targets.fat} g (${nut.targetMode === "custom" ? "người dùng tự đặt" : "ước tính"}).`,
    `- Chế độ ăn: ${DIET_OPTIONS[nut.dietType].label}${nut.restrictions.length ? `; ${nut.restrictions.map((r) => RESTRICTION_LABEL[r as Restriction] ?? r).join(", ")}` : ""}.`,
    `- Dị ứng: ${[...nut.allergies.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a), nut.allergyNotes].filter(Boolean).join(", ") || "không"}. Không thích: ${nut.dislikes.join(", ") || "không nêu"}.`,
    `- ${nut.mealsPerDay} bữa/ngày${nut.dailyBudgetVnd ? `, ngân sách ~${n(nut.dailyBudgetVnd)}đ/ngày` : ""}.`,
  ];
  if (setup.calculated.restricted) lines.push("- Có lưu ý sức khỏe hoặc dưới 18 tuổi: KHÔNG khuyên ăn thiếu/ăn dư; khuyên hỏi bác sĩ, chuyên gia dinh dưỡng.");
  lines.push(
    logs.length
      ? `- Hôm nay đã ghi ${logs.length} món: ${n(t.kcal)} kcal, đạm ${n(t.protein)} g → còn ${n(left.kcal)} kcal, đạm ${n(left.protein)} g.`
      : "- Hôm nay chưa ghi món nào.",
  );
  for (const l of logs.slice(0, 12)) lines.push(`  · ${MEAL_LABEL[l.meal]}: ${l.foodName} (${n(l.kcal)} kcal, đạm ${n(l.protein)} g)`);
  if (plan && plan.items.length) {
    lines.push(`- Thực đơn hôm nay: ${plan.items.map((i) => `${MEAL_LABEL[i.meal]}: ${i.food.nameVi}${i.eatenLogId ? " (đã ăn)" : ""}`).join("; ")}.`);
  }
  lines.push(
    summary.avg7
      ? `- 7 ngày qua: ghi đủ ${summary.loggedDays7}/7 ngày, TB ${n(summary.avg7.kcal)} kcal, đạm ${n(summary.avg7.protein)} g.`
      : "- 7 ngày qua: chưa có ngày nào ghi đủ.",
  );
  return lines.join("\n");
}

async function requireSetup(profile: OnboardedProfile): Promise<NutritionSetup | { ok: false; error: string }> {
  const setup = await getNutritionSetup(profile);
  return setup ?? { ok: false as const, error: "Người dùng chưa thiết lập hồ sơ dinh dưỡng." };
}

export function nutritionTools(profile: OnboardedProfile) {
  return {
    getNutritionDay: tool({
      description: "Xem nhật ký ăn của một ngày: các món đã ghi, tổng calo/đạm/tinh bột/béo và phần còn lại so với mục tiêu.",
      inputSchema: z.object({ date: z.string().optional().describe("YYYY-MM-DD, bỏ trống = hôm nay") }),
      execute: async ({ date }) => {
        const setup = await requireSetup(profile);
        if ("ok" in setup) return setup;
        const day = date && isLoggableDay(date) ? date : dayKey(new Date());
        const logs = await getDayLogs(profile.id, day);
        const t = dayTotals(logs).day;
        const r = (v: number) => Math.round(v);
        return {
          ok: true as const,
          day,
          entries: logs.map((l) => ({ meal: MEAL_LABEL[l.meal], food: l.foodName, kcal: r(l.kcal), protein: r(l.protein), estimate: l.confidence !== "reference" })),
          total: { kcal: r(t.kcal), protein: r(t.protein), carbs: r(t.carbs), fat: r(t.fat) },
          target: setup.targets,
          remaining: { kcal: r(setup.targets.kcal - t.kcal), protein: r(setup.targets.protein - t.protein) },
        };
      },
    }),

    searchFoods: tool({
      description: "Tìm món/nguyên liệu trong cơ sở dữ liệu món Việt. Trả về id, khẩu phần chuẩn, calo, đạm, giá ước tính và cảnh báo dị ứng.",
      inputSchema: z.object({ query: z.string().min(1).max(60) }),
      execute: async ({ query }) => {
        const setup = await requireSetup(profile);
        if ("ok" in setup) return setup;
        const rules = plannerPrefs(setup.nutrition);
        const rows = await searchFoods(query, 8);
        return {
          ok: true as const,
          foods: rows.map((f) => {
            const s = f.servings[0];
            const m = macrosFor(f, s.grams);
            const v = violations(f, rules).filter((x) => x.kind !== "dislike");
            return {
              id: f.id,
              name: f.nameVi,
              serving: s.label,
              kcal: Math.round(m.kcal),
              protein: Math.round(m.protein),
              priceVnd: f.priceVnd,
              warning: v.length ? v.map((x) => x.reason).join("; ") : undefined,
            };
          }),
        };
      },
    }),

    suggestMeals: tool({
      description: "Gợi ý vài món Việt cho một bữa, dựa trên phần calo/đạm còn lại hôm nay, đã lọc dị ứng, chế độ ăn, thời gian nấu. Calo, giá do hệ thống tính.",
      inputSchema: z.object({
        meal: z.enum(MEAL_TYPES).optional(),
        maxPriceVnd: z.number().int().min(5000).max(2_000_000).optional(),
        context: z.enum(["home", "out"]).optional().describe("home = nấu ở nhà, out = mua ngoài"),
        maxPrepMinutes: z.number().int().min(0).max(240).optional(),
        highProtein: z.boolean().optional(),
        exclude: z.array(z.string().max(30)).max(5).optional().describe("Món/nguyên liệu muốn tránh lần này"),
      }),
      execute: async (input) => {
        const setup = await requireSetup(profile);
        if ("ok" in setup) return setup;
        const today = dayKey(new Date());
        const logs = await getDayLogs(profile.id, today);
        const remaining = subtractMacros(setup.targets, dayTotals(logs).day);
        const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "numeric", hour12: false }).format(new Date()));
        const meal = input.meal ?? mealForHour(hour);
        const eaten = new Set(logs.map((l) => l.meal));
        const mealsLeft = Math.max(1, mealSlots(setup.nutrition.mealsPerDay).filter((s) => !eaten.has(s)).length);
        const options = suggestMeals(await getPlannerFoods(), plannerPrefs(setup.nutrition), { ...input, meal, exclude: input.exclude ?? [], alreadyAte: [] }, remaining, {
          mealsLeft,
          eatenTodayIds: logs.map((l) => l.foodId),
          seed: today,
        });
        return {
          ok: true as const,
          meal: MEAL_LABEL[meal],
          options: options.map((o) => ({
            foodId: o.food.id,
            name: o.food.nameVi,
            portion: `${o.qty} × ${o.food.servings[0].label}`,
            servingLabel: o.food.servings[0].label,
            servingQty: o.qty,
            kcal: Math.round(o.macros.kcal),
            protein: Math.round(o.macros.protein),
            priceVnd: o.price,
            why: o.reason,
          })),
        };
      },
    }),

    logFood: tool({
      description:
        "Ghi một món vào nhật ký ăn. CHỈ gọi khi người dùng đã xác nhận rõ ràng ở tin nhắn trước (confirmed=true). foodId lấy từ searchFoods/suggestMeals.",
      inputSchema: z.object({
        foodId: z.string(),
        meal: z.enum(MEAL_TYPES),
        servingLabel: z.string().describe("Đơn vị khẩu phần đúng như công cụ trả về, ví dụ '1 tô', hoặc 'g' để ghi theo gam"),
        servingQty: z.number().positive().max(3000),
        date: z.string().optional().describe("YYYY-MM-DD, bỏ trống = hôm nay"),
        confirmed: z.boolean().describe("true chỉ khi người dùng đã đồng ý ghi món này"),
      }),
      execute: async ({ confirmed, date, ...input }) => {
        if (!confirmed) return { ok: false as const, error: "Chưa ghi: hãy hỏi người dùng xác nhận trước." };
        return addFoodLog(profile.id, { ...input, day: date ?? dayKey(new Date()) });
      },
    }),

    replaceMealPlanItem: tool({
      description: "Đổi món của một bữa trong thực đơn đã lưu. CHỈ gọi sau khi người dùng xác nhận (confirmed=true). newFoodId lấy từ searchFoods/suggestMeals.",
      inputSchema: z.object({
        date: z.string().optional().describe("YYYY-MM-DD, bỏ trống = hôm nay"),
        meal: z.enum(MEAL_TYPES),
        newFoodId: z.string(),
        confirmed: z.boolean(),
      }),
      execute: async ({ date, meal, newFoodId, confirmed }) => {
        if (!confirmed) return { ok: false as const, error: "Chưa đổi: hãy hỏi người dùng xác nhận trước." };
        const setup = await requireSetup(profile);
        if ("ok" in setup) return setup;
        const day = date ?? dayKey(new Date());
        const [item] = await db
          .select({ id: schema.mealPlanItems.id })
          .from(schema.mealPlanItems)
          .innerJoin(schema.mealPlans, eq(schema.mealPlans.id, schema.mealPlanItems.mealPlanId))
          .where(and(eq(schema.mealPlans.userId, profile.id), eq(schema.mealPlans.planDate, day), eq(schema.mealPlanItems.meal, meal)))
          .limit(1);
        if (!item) return { ok: false as const, error: `Không có ${MEAL_LABEL[meal].toLowerCase()} trong thực đơn ngày ${shortDate(day)}.` };
        return replacePlanItem(setup, profile.id, item.id, newFoodId);
      },
    }),

    weeklyNutritionSummary: tool({
      description: "Tóm tắt chế độ ăn 7 ngày qua từ nhật ký: số ngày ghi đủ, trung bình calo/đạm, độ đều đặn, theo thực đơn, xu hướng cân nặng.",
      inputSchema: z.object({}),
      execute: async () => {
        const setup = await requireSetup(profile);
        if ("ok" in setup) return setup;
        const today = dayKey(new Date());
        const from = addDays(today, -27);
        const [totals, weights, adherence] = await Promise.all([
          getDailyTotals(profile.id, from, today),
          getBodyWeights(profile.id),
          getPlanAdherence(profile.id, from, today),
        ]);
        const s = summarizeNutrition(totals, setup.targets, weights, adherence, today);
        return { ok: true as const, loggedDays7: s.loggedDays7, observations: s.observations };
      },
    }),
  };
}
