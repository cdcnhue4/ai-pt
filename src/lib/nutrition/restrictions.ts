import type { DietType } from "@/lib/db/enums";
import { ALLERGEN_LABEL, type Allergen } from "./food-data";
import type { Restriction } from "./profile";
import { containsKeyword } from "./text";

// Which foods a user must never be offered, and which they'd rather not see.
// Allergies, diet and restrictions are HARD rules (a food that breaks one is
// excluded from suggestions and plans, whatever the AI says). Dislikes are SOFT:
// excluded when there's an alternative, never confused with allergies.

export type FoodFacts = {
  nameVi: string;
  aliases: string[];
  searchText: string;
  allergens: string[];
  animals: string[];
};

export type DietRules = {
  allergies: string[];
  allergyNotes: string | null;
  dietType: DietType;
  restrictions: string[];
  dislikes: string[];
};

const MEAT = ["pork", "beef", "poultry", "other_meat"];
const FORBIDDEN_ANIMALS: Record<DietType, string[]> = {
  none: [],
  pescatarian: MEAT,
  vegetarian: [...MEAT, "fish", "seafood"],
  vegan: [...MEAT, "fish", "seafood", "egg", "dairy"],
};
const RESTRICTION_ANIMAL: Record<Restriction, string> = { no_pork: "pork", no_beef: "beef" };

export type Violation = { kind: "allergy" | "diet" | "dislike"; reason: string };

function haystack(food: FoodFacts) {
  return [food.nameVi, ...food.aliases, food.searchText].join(" ");
}

/** Every rule the food breaks, hard ones first. Empty means it's fine to suggest. */
export function violations(food: FoodFacts, rules: DietRules): Violation[] {
  const found: Violation[] = [];

  for (const a of rules.allergies) {
    if (food.allergens.includes(a)) {
      found.push({ kind: "allergy", reason: `Có ${ALLERGEN_LABEL[a as Allergen]?.toLowerCase() ?? a}` });
    }
  }
  // Free-text allergies ("hạt điều, kiwi") are matched against names and ingredients.
  for (const note of (rules.allergyNotes ?? "").split(/[,;]/)) {
    if (note.trim() && containsKeyword(haystack(food), note)) {
      found.push({ kind: "allergy", reason: `Có thể có ${note.trim()}` });
    }
  }

  const forbidden = new Set(FORBIDDEN_ANIMALS[rules.dietType]);
  for (const r of rules.restrictions) {
    const animal = RESTRICTION_ANIMAL[r as Restriction];
    if (animal) forbidden.add(animal);
  }
  const hit = food.animals.filter((a) => forbidden.has(a));
  if (hit.length > 0) found.push({ kind: "diet", reason: "Không hợp chế độ ăn của bạn" });

  for (const d of rules.dislikes) {
    if (containsKeyword(haystack(food), d)) found.push({ kind: "dislike", reason: `Có ${d}, món bạn không thích` });
  }
  return found;
}

export function isHardViolation(v: Violation) {
  return v.kind !== "dislike";
}

/** True when the food breaks no allergy, diet or restriction rule. */
export function isAllowed(food: FoodFacts, rules: DietRules) {
  return !violations(food, rules).some(isHardViolation);
}

/** True when the food is allowed and not disliked either. */
export function isPreferred(food: FoodFacts, rules: DietRules) {
  return violations(food, rules).length === 0;
}
