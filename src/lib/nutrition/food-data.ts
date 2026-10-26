import { z } from "zod";
import { MEAL_TYPES, type MealType } from "@/lib/db/enums";

// Shape of the curated food files in data/foods/*.json. The seed script
// validates them with these schemas, computes dish nutrients from recipes, and
// upserts everything into the foods table. Adding a food means editing JSON and
// re-running `npm run db:seed-foods`; no code change.
//
// Two kinds of record:
// - ingredient: nutrients per 100 g copied from a reference dataset (USDA FoodData
//   Central SR Legacy, public domain), with the FDC id so values can be re-checked.
// - dish: a composite Vietnamese dish described by an as-eaten recipe (cooked rice,
//   cooked noodles, broth...) of ingredient ids. Its nutrients are COMPUTED from the
//   recipe, so they are estimates and are labelled as such everywhere.
//
// Pure module: imported by scripts, tests and server code alike.

export const FOOD_CATEGORIES = [
  "com",
  "bun_pho",
  "banh_xoi_chao",
  "thit",
  "ca_hai_san",
  "trung",
  "dau_chay",
  "rau_cu",
  "trai_cay",
  "sua",
  "do_uong",
  "an_vat",
  "nguyen_lieu",
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const FOOD_CATEGORY_LABEL: Record<FoodCategory, string> = {
  com: "Cơm",
  bun_pho: "Bún, phở, mì, miến",
  banh_xoi_chao: "Bánh mì, xôi, cháo",
  thit: "Thịt",
  ca_hai_san: "Cá và hải sản",
  trung: "Trứng",
  dau_chay: "Đậu phụ và món chay",
  rau_cu: "Rau củ",
  trai_cay: "Trái cây",
  sua: "Sữa và chế phẩm",
  do_uong: "Đồ uống",
  an_vat: "Ăn vặt",
  nguyen_lieu: "Nguyên liệu",
};

/** Common allergens. An ingredient lists the ones it contains; a dish inherits them from its recipe. */
export const ALLERGENS = ["peanut", "tree_nut", "shellfish", "fish", "egg", "milk", "soy", "gluten", "sesame"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const ALLERGEN_LABEL: Record<Allergen, string> = {
  peanut: "Đậu phộng (lạc)",
  tree_nut: "Các loại hạt (điều, óc chó...)",
  shellfish: "Tôm, cua, sò, ốc",
  fish: "Cá (kể cả nước mắm)",
  egg: "Trứng",
  milk: "Sữa",
  soy: "Đậu nành (đậu phụ, sữa đậu)",
  gluten: "Gluten (lúa mì: bánh mì, mì)",
  sesame: "Mè (vừng)",
};

/**
 * What kind of animal product an ingredient is, for vegetarian filtering.
 * "plant" covers everything else (grains, vegetables, oil, sugar...).
 */
export const ANIMAL_TYPES = ["pork", "beef", "poultry", "fish", "seafood", "egg", "dairy", "other_meat", "plant"] as const;
export type AnimalType = (typeof ANIMAL_TYPES)[number];

export { MEAL_TYPES, type MealType };

export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: "Bữa sáng",
  lunch: "Bữa trưa",
  dinner: "Bữa tối",
  snack: "Bữa phụ",
};

/** Where a dish is usually eaten: cooked at home, bought out, or either. */
export const FOOD_CONTEXTS = ["home", "out", "both"] as const;
export type FoodContext = (typeof FOOD_CONTEXTS)[number];

export const CONFIDENCE = ["reference", "recipe_estimate", "rough_estimate"] as const;
export type Confidence = (typeof CONFIDENCE)[number];

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  reference: "Số liệu tham chiếu",
  recipe_estimate: "Ước tính theo công thức",
  rough_estimate: "Ước tính sơ bộ",
};

const nutrients = z.object({
  kcal: z.number().min(0).max(950),
  protein: z.number().min(0).max(100),
  carbs: z.number().min(0).max(100),
  fat: z.number().min(0).max(100),
  fiber: z.number().min(0).max(100).optional(),
  sugar: z.number().min(0).max(100).optional(),
  sodiumMg: z.number().min(0).max(40000).optional(),
});
export type Nutrients100 = z.infer<typeof nutrients>;

const serving = z.object({
  /** Vietnamese household unit, e.g. "1 chén", "1 tô", "1 quả". */
  label: z.string().min(1).max(40),
  grams: z.number().positive().max(2000),
});
export type Serving = z.infer<typeof serving>;

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id must be kebab-case ascii");

const common = {
  id,
  nameVi: z.string().min(1).max(80),
  /** Other names and spellings people search for, without and with diacritics. */
  aliases: z.array(z.string().min(1)).default([]),
  category: z.enum(FOOD_CATEGORIES),
  description: z.string().max(400).optional(),
  /** First entry is the default serving shown in search and used by the planner. */
  servings: z.array(serving).min(1),
  /** Meals this food fits; empty means it is only logged, never suggested. */
  mealTypes: z.array(z.enum(MEAL_TYPES)).default([]),
  context: z.enum(FOOD_CONTEXTS).default("both"),
  /** Hands-on minutes to prepare at home; 0 for ready-to-eat. */
  prepMinutes: z.number().int().min(0).max(240).default(0),
  /**
   * Rough price in VND for the DEFAULT serving (first in `servings`), bought or
   * cooked in a Vietnamese city. Always shown as an estimate. Omit when unknown.
   */
  priceVnd: z.number().int().min(0).max(1_000_000).optional(),
  priceNote: z.string().max(200).optional(),
  /** Short home preparation steps in Vietnamese, for dishes worth explaining. */
  prepSteps: z.array(z.string().max(200)).max(8).optional(),
  /** Free-form notes on what was assumed (recipe, oil, portion). */
  assumptions: z.string().max(500).optional(),
};

export const ingredientSeed = z.object({
  ...common,
  kind: z.literal("ingredient"),
  per100g: nutrients,
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  animal: z.enum(ANIMAL_TYPES),
  source: z.object({
    name: z.string().min(1),
    /** e.g. USDA FDC id, so the value can be re-checked at fdc.nal.usda.gov. */
    ref: z.string().min(1),
    url: z.url().optional(),
  }),
  confidence: z.enum(CONFIDENCE).default("reference"),
});
export type IngredientSeed = z.infer<typeof ingredientSeed>;

export const dishSeed = z.object({
  ...common,
  kind: z.literal("dish"),
  /** As-eaten ingredients for ONE default serving; grams add up to the serving weight. */
  recipe: z
    .array(z.object({ ingredient: id, grams: z.number().positive().max(2000) }))
    .min(1),
  confidence: z.enum(CONFIDENCE).default("recipe_estimate"),
});
export type DishSeed = z.infer<typeof dishSeed>;

export const foodSeed = z.discriminatedUnion("kind", [ingredientSeed, dishSeed]);
export type FoodSeed = z.infer<typeof foodSeed>;

export const foodSeedFile = z.array(foodSeed);
