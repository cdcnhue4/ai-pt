import { z } from "zod";
import type { MealType } from "@/lib/db/enums";
import { MEAL_LABEL } from "./food-data";
import { planDay, rankForSlot, reasonFor, validatePick, type PlannedItem, type PlannerFood, type PlannerPrefs, type Portion, type SlotTarget } from "./planner";
import type { Macros } from "./portions";
import { COOKING_TIME_OPTIONS, DIET_OPTIONS, EATING_PATTERN_OPTIONS, NUTRITION_GOAL_OPTIONS } from "./profile";

// The AI half of meal planning, kept free of database and network code so it
// can be unit-tested: the prompt, the output schema, and the validation that
// turns model output into a plan using only real foods and application math.

export const aiPlanSchema = z.object({
  notes: z.string().describe("1–2 câu lời khuyên ngắn bằng tiếng Việt cho thực đơn, không nêu con số dinh dưỡng"),
  days: z.array(
    z.object({
      meals: z.array(
        z.object({
          slot: z.number().int().min(0).max(4).describe("Số thứ tự bữa trong ngày, bắt đầu từ 0"),
          foodId: z.string().describe("id chính xác từ danh sách món"),
          reason: z.string().describe("Một câu tiếng Việt: vì sao món này hợp, không bịa con số"),
        }),
      ),
    }),
  ),
});
export type AiPlanOutput = z.infer<typeof aiPlanSchema>;

export const PLAN_SYSTEM_PROMPT = `Bạn là chuyên gia dinh dưỡng thể hình, soạn thực đơn món Việt thực tế cho người tập gym.
Quy tắc bắt buộc:
1. CHỈ chọn foodId có trong danh sách, chép chính xác. Không tự nghĩ ra món.
2. Mỗi bữa (slot) chọn đúng 1 món hợp với loại bữa đó (cột "bữa").
3. Không lặp món trong cùng một ngày; nhiều ngày thì đa dạng, hạn chế lặp lại.
4. Ưu tiên món nhiều đạm, gần mức calo của bữa, hợp ngân sách và thói quen nấu nướng.
5. Tôn trọng món người dùng thích và tránh món họ không thích.
6. Không ghi số calo, gam hay giá trong reason; hệ thống tự tính. Viết tiếng Việt tự nhiên, ngắn gọn.`;

function candidateLines(foods: PlannerFood[]) {
  return foods
    .map((f) => {
      const g = f.servings[0].grams;
      const kcal = Math.round((f.kcal * g) / 100);
      const protein = Math.round((f.protein * g) / 100);
      const price = f.priceVnd === null ? "?" : `${Math.round(f.priceVnd / 1000)}k`;
      const prep = f.context === "out" ? "mua sẵn" : f.prepMinutes > 0 ? `nấu ${f.prepMinutes}p` : "sẵn";
      return `${f.id} | ${f.nameVi} | bữa: ${f.mealTypes.join(",")} | ${f.servings[0].label}: ${kcal} kcal, ${protein} g đạm | ${price} | ${prep}`;
    })
    .join("\n");
}

/**
 * Only preference labels and the already-filtered food list go to the model:
 * no name, age, weight, allergies or health information.
 */
export function buildPlanPrompt(prefs: PlannerPrefs, targets: SlotTarget[], days: number, foods: PlannerFood[]) {
  const slots = targets
    .map((t, i) => `${i}: ${MEAL_LABEL[t.meal]} ~${Math.round(t.kcal)} kcal, ~${Math.round(t.protein)} g đạm${t.budget ? `, ~${Math.round(t.budget / 1000)}k` : ""}`)
    .join("\n");
  return `Người dùng:
- Mục tiêu: ${NUTRITION_GOAL_OPTIONS[prefs.goal].label}
- Thói quen: ${EATING_PATTERN_OPTIONS[prefs.eatingPattern].label}; thời gian nấu: ${COOKING_TIME_OPTIONS[prefs.cookingTime].label}
- Chế độ ăn: ${DIET_OPTIONS[prefs.dietType].label}
- Thích: ${prefs.likes.join(", ") || "không nêu"}
- Không thích: ${prefs.dislikes.join(", ") || "không nêu"}

Các bữa mỗi ngày (slot: bữa, mức gợi ý):
${slots}

Danh sách món được phép (id | tên | bữa | khẩu phần chuẩn | giá ước tính | chuẩn bị):
${candidateLines(foods)}

Hãy soạn thực đơn cho ĐÚNG ${days} ngày (mảng days có ${days} phần tử), mỗi ngày đủ ${targets.length} slot.`;
}

export type DayPlan = { items: PlannedItem[]; empty: MealType[] };

export class InvalidAiPlanError extends Error {}

/**
 * Validates the AI's picks slot by slot with the same hard rules the rule-based
 * planner uses; a bad pick (unknown id, wrong meal, repeat, allergen...) is
 * replaced by the best rule-based choice. Throws InvalidAiPlanError if most
 * picks were unusable, so the caller tries another model or falls back.
 */
export function applyAiPlan(
  output: AiPlanOutput,
  days: number,
  foods: PlannerFood[],
  prefs: PlannerPrefs,
  targets: SlotTarget[],
  seed: string,
  skipMeals: Set<MealType>[] = [],
): DayPlan[] {
  const byId = new Map(foods.map((f) => [f.id, f]));
  let valid = 0;
  let total = 0;
  const recent: string[] = [];

  const result = Array.from({ length: days }, (_, d) => {
    const picks = output.days[d]?.meals ?? [];
    const usedToday = new Set<string>();
    const items: PlannedItem[] = [];
    const empty: MealType[] = [];
    targets.forEach((target, slot) => {
      if (skipMeals[d]?.has(target.meal)) return;
      total++;
      const pick = picks.find((p) => p.slot === slot);
      let portion: Portion | null = pick ? validatePick(pick.foodId, byId, prefs, target, usedToday) : null;
      let reason = portion ? (pick?.reason.trim().slice(0, 200) ?? "") : "";
      if (portion) valid++;
      const ranked = rankForSlot(foods, {
        prefs,
        target,
        usedToday,
        recentCounts: new Map(recent.map((id) => [id, 1])),
        seed: `${seed}:${d}`,
      });
      if (!portion) portion = ranked[0] ?? null;
      if (!portion) {
        empty.push(target.meal);
        return;
      }
      const chosen = portion;
      usedToday.add(chosen.food.id);
      recent.push(chosen.food.id);
      items.push({
        meal: target.meal,
        position: slot,
        portion: chosen,
        alternatives: ranked.filter((p) => p.food.id !== chosen.food.id).slice(0, 3).map((p) => p.food.id),
        reason: reason || reasonFor(chosen, target, prefs.goal),
      });
      reason = "";
    });
    return { items, empty };
  });

  if (total > 0 && valid / total < 0.5) throw new InvalidAiPlanError(`AI plan: only ${valid}/${total} picks were valid`);
  return result;
}

/** The no-AI path: rule-based days with variety carried across days. */
export function rulePlans(foods: PlannerFood[], prefs: PlannerPrefs, day: Macros, days: number, seed: string, skipMeals: Set<MealType>[] = []): DayPlan[] {
  const recent: string[] = [];
  return Array.from({ length: days }, (_, d) => {
    const plan = planDay(foods, prefs, day, { seed: `${seed}:${d}`, recentFoodIds: recent });
    const skip = skipMeals[d] ?? new Set<MealType>();
    const items = plan.items.filter((i) => !skip.has(i.meal));
    recent.push(...items.map((i) => i.portion.food.id));
    return { items, empty: plan.empty.filter((m) => !skip.has(m)) };
  });
}
