// Portion and nutrient arithmetic. Food records store nutrients per 100 g; a
// logged or planned item stores grams. Everything else is derived here so the
// diary, planner and coach can't disagree about a total.

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

/** Nutrients in `grams` of a food whose values are per 100 g. */
export function macrosFor(per100: Macros, grams: number): Macros {
  const f = grams / 100;
  return { kcal: per100.kcal * f, protein: per100.protein * f, carbs: per100.carbs * f, fat: per100.fat * f };
}

export function addMacros(a: Macros, b: Macros): Macros {
  return { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat };
}

export function sumMacros(items: Macros[]): Macros {
  return items.reduce(addMacros, ZERO);
}

export function subtractMacros(a: Macros, b: Macros): Macros {
  return { kcal: a.kcal - b.kcal, protein: a.protein - b.protein, carbs: a.carbs - b.carbs, fat: a.fat - b.fat };
}

/** Storage precision: one decimal for grams of macros, whole kcal. */
export function roundMacros(m: Macros): Macros {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { kcal: Math.round(m.kcal), protein: r1(m.protein), carbs: r1(m.carbs), fat: r1(m.fat) };
}

export type ServingUnit = { label: string; grams: number };

/** The pseudo-serving for logging by weight. */
export const GRAM_UNIT = "g";

/**
 * Grams for a quantity of a serving. `label` is one of the food's serving labels
 * or "g" (quantity is then the weight itself). Returns null for an unknown label
 * or a quantity outside sane bounds, so callers reject the input.
 */
export function gramsFor(servings: ServingUnit[], label: string, qty: number): number | null {
  if (!Number.isFinite(qty) || qty <= 0) return null;
  if (label === GRAM_UNIT) return qty <= 3000 ? qty : null;
  const serving = servings.find((s) => s.label === label);
  if (!serving || qty > 20) return null;
  return Math.round(serving.grams * qty * 10) / 10;
}

/** Rounds a serving multiplier to the nearest quarter within [min, max], e.g. 1.37 → 1.25. */
export function quarterStep(value: number, min = 0.5, max = 2) {
  return Math.min(max, Math.max(min, Math.round(value * 4) / 4));
}

/** "1,5 tô", "200 g". */
export function servingText(label: string, qty: number) {
  const n = qty.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  if (label === GRAM_UNIT) return `${n} g`;
  // Labels are written for one serving ("1 tô"); swap the leading 1 for the quantity.
  const unit = label.replace(/^1\s+/, "");
  return unit === label ? `${n} × ${label}` : `${n} ${unit}`;
}
