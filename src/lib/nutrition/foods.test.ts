import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildFoodRows, computeDish, FoodDataError } from "./dish";
import { foodSeedFile, type FoodSeed, type IngredientSeed } from "./food-data";
import { gramsFor, macrosFor, roundMacros, servingText, sumMacros } from "./portions";
import { isAllowed, violations, type DietRules } from "./restrictions";
import { containsKeyword, normalizeVi } from "./text";

const src = { name: "test", ref: "FDC 0" };
const ingredients: FoodSeed[] = foodSeedFile.parse([
  { kind: "ingredient", id: "rice", nameVi: "Cơm trắng", category: "nguyen_lieu", servings: [{ label: "1 chén", grams: 150 }], per100g: { kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3 }, animal: "plant", source: src },
  { kind: "ingredient", id: "beef", nameVi: "Thịt bò", aliases: ["bò"], category: "thit", servings: [{ label: "1 lạng", grams: 100 }], per100g: { kcal: 200, protein: 26, carbs: 0, fat: 10 }, animal: "beef", source: src },
  { kind: "ingredient", id: "fish-sauce", nameVi: "Nước mắm", category: "nguyen_lieu", servings: [{ label: "1 muỗng canh", grams: 18 }], per100g: { kcal: 35, protein: 5, carbs: 3.6, fat: 0 }, allergens: ["fish"], animal: "fish", source: src },
  { kind: "ingredient", id: "tofu", nameVi: "Đậu phụ", aliases: ["đậu hũ"], category: "dau_chay", servings: [{ label: "1 bìa", grams: 100 }], per100g: { kcal: 144, protein: 17, carbs: 3, fat: 8.7 }, allergens: ["soy"], animal: "plant", source: src },
]);

const dishes: FoodSeed[] = foodSeedFile.parse([
  { kind: "dish", id: "com-bo", nameVi: "Cơm bò", category: "com", servings: [{ label: "1 đĩa", grams: 268 }], recipe: [{ ingredient: "rice", grams: 200 }, { ingredient: "beef", grams: 60 }, { ingredient: "fish-sauce", grams: 8 }], mealTypes: ["lunch", "dinner"] },
  { kind: "dish", id: "com-dau", nameVi: "Cơm đậu phụ", category: "com", servings: [{ label: "1 đĩa", grams: 300 }], recipe: [{ ingredient: "rice", grams: 200 }, { ingredient: "tofu", grams: 100 }], mealTypes: ["lunch", "dinner"] },
]);

const byId = new Map(ingredients.filter((i): i is IngredientSeed => i.kind === "ingredient").map((i) => [i.id, i]));

describe("computeDish", () => {
  it("sums ingredients and expresses them per 100 g", () => {
    const d = computeDish(dishes[0] as Extract<FoodSeed, { kind: "dish" }>, byId);
    const kcal = 130 * 2 + 200 * 0.6 + 35 * 0.08; // 382.8 for 268 g
    assert.equal(d.grams, 268);
    assert.equal(d.per100g.kcal, Math.round((kcal * 100) / 268));
    assert.deepEqual(d.allergens, ["fish"]);
    assert.deepEqual(d.animals, ["beef", "fish", "plant"]);
  });

  it("omits optional nutrients unless every ingredient has them", () => {
    const d = computeDish(dishes[1] as Extract<FoodSeed, { kind: "dish" }>, byId);
    assert.equal(d.per100g.fiber, undefined);
  });

  it("rejects unknown ingredients and serving weights that don't match the recipe", () => {
    const bad = { ...(dishes[0] as Extract<FoodSeed, { kind: "dish" }>), recipe: [{ ingredient: "nope", grams: 268 }] };
    assert.throws(() => computeDish(bad, byId), FoodDataError);
    const wrongWeight = { ...(dishes[0] as Extract<FoodSeed, { kind: "dish" }>), servings: [{ label: "1 đĩa", grams: 400 }] };
    assert.throws(() => computeDish(wrongWeight, byId), FoodDataError);
  });

  it("rejects duplicate ids", () => {
    assert.throws(() => buildFoodRows([...ingredients, ingredients[0]]), FoodDataError);
  });

  it("indexes ingredient names for search", () => {
    const rows = buildFoodRows([...ingredients, ...dishes]);
    const comDau = rows.find((r) => r.id === "com-dau")!;
    assert.ok(comDau.searchText.includes("dau hu"));
    assert.equal(comDau.confidence, "recipe_estimate");
    assert.equal(rows.find((r) => r.id === "rice")!.confidence, "reference");
  });
});

describe("portions", () => {
  const servings = [{ label: "1 tô", grams: 550 }];

  it("converts servings and grams", () => {
    assert.equal(gramsFor(servings, "1 tô", 1.5), 825);
    assert.equal(gramsFor(servings, "g", 120), 120);
    assert.equal(gramsFor(servings, "1 đĩa", 1), null);
    assert.equal(gramsFor(servings, "1 tô", 0), null);
    assert.equal(gramsFor(servings, "1 tô", -1), null);
    assert.equal(gramsFor(servings, "g", 5000), null);
  });

  it("scales per-100 g values and sums without double counting", () => {
    const per100 = { kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3 };
    const one = macrosFor(per100, 150);
    assert.equal(roundMacros(one).kcal, 195);
    const total = roundMacros(sumMacros([one, one]));
    assert.deepEqual(total, { kcal: 390, protein: 8.1, carbs: 84.6, fat: 0.9 });
  });

  it("formats quantities in Vietnamese", () => {
    assert.equal(servingText("1 tô", 1.5), "1,5 tô");
    assert.equal(servingText("g", 200), "200 g");
  });
});

describe("restrictions", () => {
  const rows = buildFoodRows([...ingredients, ...dishes]);
  const comBo = rows.find((r) => r.id === "com-bo")!;
  const comDau = rows.find((r) => r.id === "com-dau")!;
  const base: DietRules = { allergies: [], allergyNotes: null, dietType: "none", restrictions: [], dislikes: [] };

  it("treats fish sauce as a fish allergen", () => {
    assert.equal(isAllowed(comBo, { ...base, allergies: ["fish"] }), false);
    assert.equal(violations(comBo, { ...base, allergies: ["fish"] })[0].kind, "allergy");
  });

  it("excludes meat and fish sauce for vegetarians, allows tofu", () => {
    assert.equal(isAllowed(comBo, { ...base, dietType: "vegetarian" }), false);
    assert.equal(isAllowed(comDau, { ...base, dietType: "vegetarian" }), true);
  });

  it("applies religious restrictions", () => {
    assert.equal(isAllowed(comBo, { ...base, restrictions: ["no_beef"] }), false);
    assert.equal(isAllowed(comBo, { ...base, restrictions: ["no_pork"] }), true);
  });

  it("dislikes are soft, never hard", () => {
    const v = violations(comBo, { ...base, dislikes: ["bò"] });
    assert.equal(v[0].kind, "dislike");
    assert.equal(isAllowed(comBo, { ...base, dislikes: ["bò"] }), true);
  });

  it("matches free-text allergies against ingredients", () => {
    assert.equal(isAllowed(comDau, { ...base, allergyNotes: "đậu hũ" }), false);
  });
});

describe("text", () => {
  it("normalizes diacritics and đ", () => {
    assert.equal(normalizeVi("Phở Bò Đặc Biệt!"), "pho bo dac biet");
  });

  it("matches whole words only", () => {
    assert.equal(containsKeyword("Phở gà", "gà"), true);
    assert.equal(containsKeyword("Gạo lứt", "gà"), false);
    assert.equal(containsKeyword("Bún thịt nướng", "thit nuong"), true);
  });
});
