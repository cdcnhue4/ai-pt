import type { CookingTime, EatingPattern, MealType, NutritionGoal } from "@/lib/db/enums";
import { COOKING_TIME_OPTIONS } from "./profile";
import { macrosFor, quarterStep, type Macros, type ServingUnit } from "./portions";
import { isAllowed, violations, type DietRules, type FoodFacts } from "./restrictions";
import { containsKeyword } from "./text";

// Rule-based meal selection over the real food database. Used directly when no
// AI model answers, and to validate/fill whatever the AI picks. Pure and
// deterministic for a given seed, so it can be unit-tested.

export type PlannerFood = FoodFacts & {
  id: string;
  kind: string;
  category: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  servings: ServingUnit[];
  mealTypes: string[];
  context: string;
  prepMinutes: number;
  priceVnd: number | null;
  confidence: string;
};

export type PlannerPrefs = DietRules & {
  goal: NutritionGoal;
  mealsPerDay: number;
  dailyBudgetVnd: number | null;
  eatingPattern: EatingPattern;
  cookingTime: CookingTime;
  likes: string[];
};

export type Portion = {
  food: PlannerFood;
  /** Multiplier of the default serving. */
  qty: number;
  grams: number;
  macros: Macros;
  /** Estimated VND for this portion, or null when the food has no price. */
  price: number | null;
};

const SHARE: Record<MealType, number> = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };

/** Meal slots for a day, in eating order. */
export function mealSlots(mealsPerDay: number): MealType[] {
  switch (mealsPerDay) {
    case 2:
      return ["lunch", "dinner"];
    case 4:
      return ["breakfast", "lunch", "snack", "dinner"];
    case 5:
      return ["breakfast", "snack", "lunch", "snack", "dinner"];
    default:
      return ["breakfast", "lunch", "dinner"];
  }
}

/** Fraction of the day's targets each slot gets; sums to 1. */
export function slotShares(slots: MealType[]) {
  const total = slots.reduce((n, s) => n + SHARE[s], 0);
  return slots.map((s) => SHARE[s] / total);
}

export function portionOf(food: PlannerFood, qty: number): Portion {
  const grams = Math.round(food.servings[0].grams * qty);
  return {
    food,
    qty,
    grams,
    macros: macrosFor(food, grams),
    price: food.priceVnd === null ? null : Math.round((food.priceVnd * qty) / 1000) * 1000,
  };
}

/** Serving multiplier (in quarters, 0.5–2) that best reaches `kcal`. */
export function scaleTo(food: PlannerFood, kcal: number) {
  const perServing = (food.kcal * food.servings[0].grams) / 100;
  if (perServing <= 0) return 1;
  return quarterStep(kcal / perServing);
}

/** Portion sized for the slot's calories; over budget, a smaller portion (down to half) before giving the dish up. */
export function portionForTarget(food: PlannerFood, target: Pick<SlotTarget, "kcal" | "budget">) {
  let qty = scaleTo(food, target.kcal);
  if (target.budget !== null && food.priceVnd !== null) {
    while (qty > 0.5 && food.priceVnd * qty > target.budget * BUDGET_SLACK) qty -= 0.25;
  }
  return portionOf(food, qty);
}

/** Can the user get this food given how they cook? Home dishes need enough cooking time. */
export function fitsKitchen(food: PlannerFood, cookingTime: CookingTime) {
  if (food.context !== "home") return true;
  return food.prepMinutes <= COOKING_TIME_OPTIONS[cookingTime].maxMinutes;
}

/** Small deterministic pseudo-random number in [0, 1) from a string, for varied but reproducible picks. */
export function hash01(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export type SlotTarget = {
  meal: MealType;
  kcal: number;
  protein: number;
  /** VND available for this slot, or null for no budget. */
  budget: number | null;
};

type ScoreContext = {
  prefs: PlannerPrefs;
  target: SlotTarget;
  /** Food ids already used today (excluded) and on recent days (penalised). */
  usedToday: Set<string>;
  recentCounts: Map<string, number>;
  seed: string;
};

/** Lower is better; null means the food can't go in this slot at all. */
function score(food: PlannerFood, { prefs, target, usedToday, recentCounts, seed }: ScoreContext) {
  if (!food.mealTypes.includes(target.meal)) return null;
  if (usedToday.has(food.id)) return null;
  if (!fitsKitchen(food, prefs.cookingTime)) return null;
  const v = violations(food, prefs);
  if (v.some((x) => x.kind !== "dislike")) return null;

  const portion = portionForTarget(food, target);
  let s = (Math.abs(portion.macros.kcal - target.kcal) / Math.max(target.kcal, 1)) * 30;
  s += Math.max(0, 1 - portion.macros.protein / Math.max(target.protein, 1)) * 25;

  if (target.budget !== null) {
    if (portion.price === null) s += 4;
    else {
      const over = portion.price / Math.max(target.budget, 1);
      if (over > BUDGET_SLACK) return null;
      if (over > 1) s += (over - 1) * 60;
    }
  }
  if (prefs.eatingPattern === "home" && food.context === "out") s += 12;
  if (prefs.eatingPattern === "out" && food.context === "home" && food.prepMinutes > 5) s += 12;
  if (v.length > 0) s += 40; // disliked: only if nothing else fits
  if (prefs.likes.some((l) => containsKeyword(`${food.nameVi} ${food.searchText}`, l))) s -= 8;
  s += (recentCounts.get(food.id) ?? 0) * 12;
  s += hash01(`${seed}:${target.meal}:${food.id}`) * 6;
  return { score: s, portion };
}

/** How far one meal may go over its share of the daily budget. */
export const BUDGET_SLACK = 1.25;

/**
 * Ranked portions for a slot. If nothing fits the budget, the cheapest allowed
 * options come back instead of an empty slot (prices are estimates anyway).
 */
export function rankForSlot(foods: PlannerFood[], ctx: ScoreContext): Portion[] {
  const ranked = rankWithin(foods, ctx);
  if (ranked.length > 0 || ctx.target.budget === null) return ranked;
  return rankWithin(foods, { ...ctx, target: { ...ctx.target, budget: null } }).sort(
    (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
  );
}

function rankWithin(foods: PlannerFood[], ctx: ScoreContext) {
  return foods
    .map((f) => ({ food: f, result: score(f, ctx) }))
    .filter((x): x is { food: PlannerFood; result: NonNullable<ReturnType<typeof score>> } => x.result !== null)
    .sort((a, b) => a.result.score - b.result.score || a.food.id.localeCompare(b.food.id))
    .map((x) => x.result.portion);
}

export type PlannedItem = {
  meal: MealType;
  position: number;
  portion: Portion;
  alternatives: string[];
  reason: string;
};

const vnd = (v: number) => `${v.toLocaleString("vi-VN")}đ`;

/** Short Vietnamese explanation of why a portion fits, from its real numbers. */
export function reasonFor(p: Portion, target: SlotTarget, goal: NutritionGoal) {
  const parts: string[] = [];
  const protein = Math.round(p.macros.protein);
  if (protein >= 25) parts.push(`nhiều đạm (~${protein} g)`);
  else if (protein >= 12) parts.push(`có ${protein} g đạm`);
  const kcal = Math.round(p.macros.kcal);
  if (Math.abs(kcal - target.kcal) <= target.kcal * 0.2) {
    parts.push(goal === "lose_fat" ? `vừa calo cho bữa này (~${kcal} kcal)` : `đủ năng lượng cho bữa này (~${kcal} kcal)`);
  }
  if (p.price !== null) {
    parts.push(target.budget !== null && p.price <= target.budget ? `trong ngân sách (~${vnd(p.price)})` : `khoảng ${vnd(p.price)}`);
  }
  if (p.food.context === "home" && p.food.prepMinutes > 0) parts.push(`nấu khoảng ${p.food.prepMinutes} phút`);
  else if (p.food.context === "out") parts.push("dễ mua ở quán");
  const text = parts.join(", ");
  return text ? text[0].toUpperCase() + text.slice(1) + "." : "Hợp với bữa này.";
}

export type DayTargets = Macros;

/** Splits day targets (and the budget) across the user's meal slots. */
export function slotTargets(prefs: Pick<PlannerPrefs, "mealsPerDay" | "dailyBudgetVnd">, day: DayTargets): SlotTarget[] {
  const slots = mealSlots(prefs.mealsPerDay);
  return slotShares(slots).map((share, i) => ({
    meal: slots[i],
    kcal: day.kcal * share,
    protein: day.protein * share,
    budget: prefs.dailyBudgetVnd === null ? null : prefs.dailyBudgetVnd * share,
  }));
}

/**
 * One day of meals chosen by rules. `recentFoodIds` (from previous days of a
 * multi-day plan) lowers repetition. Slots with no allowed food are left out,
 * and the caller reports them, rather than filled with something unsafe.
 */
export function planDay(
  foods: PlannerFood[],
  prefs: PlannerPrefs,
  day: DayTargets,
  { seed, recentFoodIds = [] }: { seed: string; recentFoodIds?: string[] },
) {
  const targets = slotTargets(prefs, day);
  const usedToday = new Set<string>();
  const recentCounts = new Map<string, number>();
  for (const id of recentFoodIds) recentCounts.set(id, (recentCounts.get(id) ?? 0) + 1);

  const items: PlannedItem[] = [];
  const empty: MealType[] = [];
  targets.forEach((target, position) => {
    const ranked = rankForSlot(foods, { prefs, target, usedToday, recentCounts, seed });
    const best = ranked[0];
    if (!best) {
      empty.push(target.meal);
      return;
    }
    usedToday.add(best.food.id);
    items.push({
      meal: target.meal,
      position,
      portion: best,
      alternatives: ranked.slice(1, 4).map((p) => p.food.id),
      reason: reasonFor(best, target, prefs.goal),
    });
  });
  return { items, empty, targets };
}

/**
 * Re-applies the hard rules and portioning to foods someone else (the AI)
 * picked: unknown ids, foods for the wrong meal, repeats and anything breaking
 * an allergy/diet rule are rejected. Returns the portion or null.
 */
export function validatePick(
  foodId: string,
  foodsById: Map<string, PlannerFood>,
  prefs: PlannerPrefs,
  target: SlotTarget,
  usedToday: Set<string>,
): Portion | null {
  const food = foodsById.get(foodId);
  if (!food) return null;
  if (!food.mealTypes.includes(target.meal) || usedToday.has(food.id)) return null;
  if (!isAllowed(food, prefs) || !fitsKitchen(food, prefs.cookingTime)) return null;
  const portion = portionForTarget(food, target);
  if (target.budget !== null && portion.price !== null && portion.price > target.budget * BUDGET_SLACK) return null;
  return portion;
}
