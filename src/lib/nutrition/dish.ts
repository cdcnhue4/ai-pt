import type { DishSeed, FoodSeed, IngredientSeed, Nutrients100 } from "./food-data";
import { normalizeVi } from "./text";

// Turns the curated seed files into foods-table rows. Dish nutrients are computed
// from their recipe here, deterministically, so a dish is never a hand-typed
// number. Pure: used by the seed script and tests.

type Totals = Required<Nutrients100>;

const NUTRIENT_KEYS = ["kcal", "protein", "carbs", "fat", "fiber", "sugar", "sodiumMg"] as const;

export class FoodDataError extends Error {}

/** Nutrients per 100 g of a dish, plus its weight and the allergens/animals it inherits. */
export function computeDish(dish: DishSeed, ingredients: Map<string, IngredientSeed>) {
  const totals: Totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodiumMg: 0 };
  /** Optional nutrients are only reported when every ingredient has them. */
  const complete = { fiber: true, sugar: true, sodiumMg: true };
  const allergens = new Set<string>();
  const animals = new Set<string>();
  let grams = 0;

  for (const { ingredient: id, grams: g } of dish.recipe) {
    const ing = ingredients.get(id);
    if (!ing) throw new FoodDataError(`${dish.id}: unknown ingredient "${id}"`);
    grams += g;
    for (const key of NUTRIENT_KEYS) {
      const v = ing.per100g[key];
      if (v === undefined) {
        if (key in complete) complete[key as keyof typeof complete] = false;
        continue;
      }
      totals[key] += (v * g) / 100;
    }
    ing.allergens.forEach((a) => allergens.add(a));
    animals.add(ing.animal);
  }

  const servingGrams = dish.servings[0].grams;
  if (Math.abs(servingGrams - grams) > 1) {
    throw new FoodDataError(`${dish.id}: default serving is ${servingGrams} g but the recipe adds up to ${grams} g`);
  }

  const per100 = (v: number) => Math.round(((v * 100) / grams) * 10) / 10;
  const per100g: Nutrients100 = {
    kcal: Math.round((totals.kcal * 100) / grams),
    protein: per100(totals.protein),
    carbs: per100(totals.carbs),
    fat: per100(totals.fat),
    ...(complete.fiber && { fiber: per100(totals.fiber) }),
    ...(complete.sugar && { sugar: per100(totals.sugar) }),
    ...(complete.sodiumMg && { sodiumMg: Math.round((totals.sodiumMg * 100) / grams) }),
  };
  return { per100g, grams, allergens: [...allergens].sort(), animals: [...animals].sort() };
}

/** Rows for the foods table from validated seed records (ingredients and dishes together). */
export function buildFoodRows(seeds: FoodSeed[]) {
  const ids = new Set<string>();
  for (const s of seeds) {
    if (ids.has(s.id)) throw new FoodDataError(`duplicate food id "${s.id}"`);
    ids.add(s.id);
  }
  const ingredients = new Map(
    seeds.filter((s): s is IngredientSeed => s.kind === "ingredient").map((s) => [s.id, s]),
  );

  return seeds.map((s) => {
    const computed =
      s.kind === "dish"
        ? computeDish(s, ingredients)
        : { per100g: s.per100g, allergens: [...s.allergens].sort(), animals: [s.animal] };
    const ingredientNames =
      s.kind === "dish" ? s.recipe.map((r) => [ingredients.get(r.ingredient)!.nameVi, ...ingredients.get(r.ingredient)!.aliases].join(" ")) : [];

    return {
      id: s.id,
      kind: s.kind,
      nameVi: s.nameVi,
      aliases: s.aliases,
      category: s.category,
      description: s.description ?? null,
      kcal: computed.per100g.kcal,
      protein: computed.per100g.protein,
      carbs: computed.per100g.carbs,
      fat: computed.per100g.fat,
      fiber: computed.per100g.fiber ?? null,
      sugar: computed.per100g.sugar ?? null,
      sodiumMg: computed.per100g.sodiumMg ?? null,
      servings: s.servings,
      recipe: s.kind === "dish" ? s.recipe : null,
      ingredientIds: s.kind === "dish" ? s.recipe.map((r) => r.ingredient) : [],
      allergens: computed.allergens,
      animals: computed.animals,
      mealTypes: s.mealTypes,
      context: s.context,
      prepMinutes: s.prepMinutes,
      priceVnd: s.priceVnd ?? null,
      priceNote: s.priceNote ?? null,
      prepSteps: s.prepSteps ?? null,
      assumptions: s.assumptions ?? null,
      sourceName: s.kind === "ingredient" ? s.source.name : "Tính từ công thức (nguyên liệu theo USDA FoodData Central)",
      sourceRef: s.kind === "ingredient" ? s.source.ref : null,
      sourceUrl: s.kind === "ingredient" ? (s.source.url ?? null) : null,
      // A dish is only as good as its weakest ingredient value.
      confidence:
        s.kind === "dish" && s.recipe.some((r) => ingredients.get(r.ingredient)!.confidence === "rough_estimate")
          ? "rough_estimate"
          : s.confidence,
      searchText: normalizeVi([s.nameVi, ...s.aliases, ...ingredientNames].join(" ")),
    };
  });
}

export type FoodRow = ReturnType<typeof buildFoodRows>[number];
