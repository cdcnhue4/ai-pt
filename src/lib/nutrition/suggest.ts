import type { MealType } from "@/lib/db/enums";
import { COOKING_TIME_OPTIONS } from "./profile";
import { portionOf, reasonFor, scaleTo, fitsKitchen, hash01, type PlannerFood, type PlannerPrefs, type Portion } from "./planner";
import { violations } from "./restrictions";
import type { Macros } from "./portions";
import { containsKeyword, normalizeVi } from "./text";

// "Hôm nay ăn gì?": turns a request ("còn 40k cho bữa tối", "không muốn ăn gà")
// into filters, then ranks real foods against what is left of today's targets.
// Parsing here is rule-based; the server may ask an AI to fill the same
// structure for phrasings these rules miss, and validates it with the schema.

export type MealRequest = {
  meal?: MealType;
  /** Max VND for this meal. */
  maxPriceVnd?: number;
  context?: "home" | "out";
  maxPrepMinutes?: number;
  highProtein?: boolean;
  /** Ingredients or dishes to avoid for this request only. */
  exclude: string[];
  /** Foods the user says they already ate today (text, not yet matched to the diary). */
  alreadyAte: string[];
};

const MEAL_WORDS: [RegExp, MealType][] = [
  [/\b(bua )?sang\b/, "breakfast"],
  [/\b(bua )?trua\b/, "lunch"],
  [/\b(bua )?(toi|chieu toi)\b/, "dinner"],
  [/\b(bua phu|an vat|an xe|bua xe)\b/, "snack"],
];

/** "40.000 đồng", "40k", "40 nghìn", "40000đ" → 40000. Works on the original (accented) text. */
export function parseMoney(text: string): number | undefined {
  const m = text.match(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|nghìn|ngàn|nghin|ngan|đồng|dong|đ|vnd|vnđ)\b/i)
    ?? text.match(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|đ)(?![a-zà-ỹ])/i);
  if (!m) return undefined;
  const unit = m[2].toLowerCase();
  const raw = m[1];
  const grouped = /^\d{1,3}([.,]\d{3})+$/.test(raw);
  let value = grouped ? Number(raw.replace(/[.,]/g, "")) : Number(raw.replace(",", "."));
  if (["k", "nghìn", "ngàn", "nghin", "ngan"].includes(unit)) value *= 1000;
  if (!Number.isFinite(value) || value < 5000 || value > 5_000_000) return undefined;
  return Math.round(value);
}

/** Rule-based parse of a free-text request. Anything it can't read is simply left out. */
export function parseMealRequest(text: string): MealRequest {
  const n = normalizeVi(text);
  const req: MealRequest = { exclude: [], alreadyAte: [] };
  // Clauses about what was already eaten ("đã ăn phở vào buổi sáng") name a past
  // meal; the meal being asked about is in the other clauses.
  const clauses = text.split(/[,.;!?\n]/).map(normalizeVi).filter(Boolean);
  const ATE = /\b(?:da an|vua an|an roi)\b/;
  const askClauses = clauses.filter((c) => !ATE.test(c));

  for (const source of [askClauses.join(" "), n]) {
    const hit = MEAL_WORDS.find(([re]) => re.test(source));
    if (hit) {
      req.meal = hit[1];
      break;
    }
  }

  const money = parseMoney(text);
  if (money !== undefined) req.maxPriceVnd = money;

  const minutes = n.match(/(\d{1,3})\s*phut/);
  if (minutes) req.maxPrepMinutes = Math.min(240, Number(minutes[1]));

  if (/\b(com nha|nau o nha|tu nau|o nha|nau an|nau com)\b/.test(n)) req.context = "home";
  else if (/\b(an ngoai|mua|quan|dat do|giao hang|mang ve)\b/.test(n)) req.context = "out";

  if (/\b(protein|dam|nhieu thit|tang co)\b/.test(n)) req.highProtein = true;

  for (const c of clauses) {
    // "không muốn ăn thịt gà hôm nay", "không ăn hành", "tránh đồ chiên"
    for (const m of c.matchAll(/\b(?:khong (?:muon )?an|khong thich|tranh|kieng)\s+([a-z ]+?)(?=\s+(?:hom nay|nua|toi nay|trua nay|sang nay)\b|$|\s+(?:va|nhung|ma)\b)/g)) {
      const words = m[1].trim().split(" ").slice(0, 3).join(" ");
      if (words) req.exclude.push(words);
    }
    // "đã ăn phở vào buổi sáng"
    for (const m of c.matchAll(/\b(?:da an|vua an|an roi)\s+([a-z ]+?)(?=\s+(?:vao|buoi|luc|hom|roi|sang|trua|toi)\b|$)/g)) {
      const words = m[1].trim().split(" ").slice(0, 3).join(" ");
      if (words) req.alreadyAte.push(words);
    }
  }
  return req;
}

/** Meal to suggest by Vietnam clock time when the user didn't say. */
export function mealForHour(hour: number): MealType {
  if (hour < 10) return "breakfast";
  if (hour < 14) return "lunch";
  if (hour < 17) return "snack";
  return "dinner";
}

export type Suggestion = Portion & { reason: string; note?: string };

/**
 * Ranked options for one meal. Hard filters: diet rules, the request's budget,
 * cooking time, context and exclusions. Portions aim at what is left of today
 * divided over the meals still to come.
 */
export function suggestMeals(
  foods: PlannerFood[],
  prefs: PlannerPrefs,
  req: MealRequest & { meal: MealType },
  remaining: Macros,
  {
    mealsLeft,
    eatenTodayIds = [],
    seed = "",
    limit = 4,
  }: { mealsLeft: number; eatenTodayIds?: string[]; seed?: string; limit?: number },
): Suggestion[] {
  const share = 1 / Math.max(1, mealsLeft);
  const minKcal = req.meal === "snack" ? 120 : 300;
  const targetKcal = Math.max(minKcal, remaining.kcal * share);
  const targetProtein = Math.max(req.meal === "snack" ? 8 : 20, remaining.protein * share);
  const maxPrep = req.maxPrepMinutes ?? COOKING_TIME_OPTIONS[prefs.cookingTime].maxMinutes;
  const eaten = new Set(eatenTodayIds);

  const scored: { s: number; portion: Portion }[] = [];
  for (const food of foods) {
    if (!food.mealTypes.includes(req.meal)) continue;
    const v = violations(food, prefs);
    if (v.some((x) => x.kind !== "dislike")) continue;
    if (req.exclude.some((e) => containsKeyword(`${food.nameVi} ${food.aliases.join(" ")} ${food.searchText}`, e))) continue;
    if (req.context === "home" && food.context === "out") continue;
    if (req.context === "out" && food.context === "home") continue;
    if (food.context === "home" && food.prepMinutes > maxPrep) continue;
    if (!req.maxPrepMinutes && !fitsKitchen(food, prefs.cookingTime)) continue;

    let qty = scaleTo(food, targetKcal);
    if (req.maxPriceVnd !== undefined) {
      if (food.priceVnd === null) continue; // can't promise it fits the budget
      while (qty > 0.5 && food.priceVnd * qty > req.maxPriceVnd) qty -= 0.25;
      if (food.priceVnd * qty > req.maxPriceVnd) continue;
    }
    const portion = portionOf(food, qty);

    let s = (Math.abs(portion.macros.kcal - targetKcal) / targetKcal) * 30;
    const proteinWeight = req.highProtein ? 60 : 25;
    s += Math.max(0, 1 - portion.macros.protein / targetProtein) * proteinWeight;
    if (req.highProtein) s -= Math.min(20, (portion.macros.protein / Math.max(portion.macros.kcal, 1)) * 100);
    if (eaten.has(food.id)) s += 25;
    if (v.length > 0) s += 40;
    if (prefs.likes.some((l) => containsKeyword(`${food.nameVi} ${food.searchText}`, l))) s -= 8;
    s += hash01(`${seed}:${food.id}`) * 5;
    scored.push({ s, portion });
  }

  scored.sort((a, b) => a.s - b.s || a.portion.food.id.localeCompare(b.portion.food.id));
  const target = { meal: req.meal, kcal: targetKcal, protein: targetProtein, budget: req.maxPriceVnd ?? null };
  return scored.slice(0, limit).map(({ portion }) => ({
    ...portion,
    reason: reasonFor(portion, target, prefs.goal),
    note: eaten.has(portion.food.id) ? "Bạn đã ăn món này hôm nay." : undefined,
  }));
}
