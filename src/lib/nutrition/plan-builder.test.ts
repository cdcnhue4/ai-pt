import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aiPlanSchema, applyAiPlan, buildPlanPrompt, InvalidAiPlanError, rulePlans } from "./plan-builder";
import { slotTargets, type PlannerFood, type PlannerPrefs } from "./planner";

function food(id: string, meals: string[], extra: Partial<PlannerFood> = {}): PlannerFood {
  return {
    id,
    nameVi: id,
    kind: "dish",
    category: "com",
    aliases: [],
    searchText: id.replace(/-/g, " "),
    allergens: [],
    animals: ["plant"],
    kcal: 150,
    protein: 9,
    carbs: 20,
    fat: 4,
    servings: [{ label: "1 đĩa", grams: 400 }],
    mealTypes: meals,
    context: "out",
    prepMinutes: 0,
    priceVnd: 40000,
    confidence: "recipe_estimate",
    ...extra,
  };
}

const foods = [
  food("xoi", ["breakfast"]),
  food("banh-mi", ["breakfast"], { allergens: ["gluten"] }),
  food("com-ga", ["lunch", "dinner"], { animals: ["poultry"] }),
  food("com-tam", ["lunch", "dinner"], { animals: ["pork"] }),
  food("bun-tom", ["lunch", "dinner"], { allergens: ["shellfish"], animals: ["seafood"] }),
  food("dau-phu", ["lunch", "dinner"], { allergens: ["soy"] }),
];
const prefs: PlannerPrefs = {
  goal: "maintain",
  mealsPerDay: 3,
  dailyBudgetVnd: null,
  eatingPattern: "mixed",
  cookingTime: "medium",
  likes: [],
  allergies: ["shellfish"],
  allergyNotes: null,
  dietType: "none",
  restrictions: [],
  dislikes: [],
};
const targets = slotTargets(prefs, { kcal: 2000, protein: 100, carbs: 250, fat: 60 });

describe("applyAiPlan", () => {
  it("keeps valid picks and their reasons, computing portions itself", () => {
    const out = applyAiPlan(
      { notes: "", days: [{ meals: [{ slot: 0, foodId: "xoi", reason: "Nhanh gọn." }, { slot: 1, foodId: "com-ga", reason: "Nhiều đạm." }, { slot: 2, foodId: "dau-phu", reason: "Nhẹ bụng." }] }] },
      1,
      foods,
      prefs,
      targets,
      "s",
    );
    assert.deepEqual(out[0].items.map((i) => i.portion.food.id), ["xoi", "com-ga", "dau-phu"]);
    assert.equal(out[0].items[1].reason, "Nhiều đạm.");
    for (const i of out[0].items) assert.equal(i.portion.grams, Math.round(400 * i.portion.qty));
  });

  it("replaces invented ids, allergens, wrong meals and repeats with rule-based picks", () => {
    const out = applyAiPlan(
      { notes: "", days: [{ meals: [{ slot: 0, foodId: "xoi", reason: "ok" }, { slot: 1, foodId: "bun-tom", reason: "bad: allergen" }, { slot: 2, foodId: "com-ga", reason: "ok" }] }] },
      1,
      foods,
      prefs,
      targets,
      "s",
    );
    const ids = out[0].items.map((i) => i.portion.food.id);
    assert.ok(!ids.includes("bun-tom"));
    assert.equal(new Set(ids).size, ids.length);
    // The replacement's reason comes from the rules, not the rejected AI text.
    assert.notEqual(out[0].items[1].reason, "bad: allergen");
  });

  it("throws when most picks are unusable so the caller can fall back", () => {
    assert.throws(
      () =>
        applyAiPlan(
          { notes: "", days: [{ meals: [{ slot: 0, foodId: "pizza", reason: "" }, { slot: 1, foodId: "bun-tom", reason: "" }, { slot: 2, foodId: "xoi", reason: "" }] }] },
          1,
          foods,
          prefs,
          targets,
          "s",
        ),
      InvalidAiPlanError,
    );
  });

  it("handles a model that returns fewer days than asked", () => {
    assert.throws(() => applyAiPlan({ notes: "", days: [] }, 2, foods, prefs, targets, "s"), InvalidAiPlanError);
  });

  it("the schema rejects malformed output", () => {
    assert.equal(aiPlanSchema.safeParse({ days: [{ meals: [{ slot: "lunch", foodId: 3 }] }] }).success, false);
  });
});

describe("rulePlans", () => {
  it("builds every requested day without allergens", () => {
    const days = rulePlans(foods, prefs, { kcal: 2000, protein: 100, carbs: 250, fat: 60 }, 7, "w");
    assert.equal(days.length, 7);
    for (const d of days) for (const i of d.items) assert.ok(!i.portion.food.allergens.includes("shellfish"));
  });

  it("skips meals that were already eaten", () => {
    const days = rulePlans(foods, prefs, { kcal: 2000, protein: 100, carbs: 250, fat: 60 }, 1, "w", [new Set(["breakfast"])]);
    assert.ok(days[0].items.every((i) => i.meal !== "breakfast"));
  });
});

describe("buildPlanPrompt", () => {
  it("lists only the given foods and no personal data", () => {
    const prompt = buildPlanPrompt(prefs, targets, 1, foods.slice(0, 2));
    assert.ok(prompt.includes("xoi |"));
    assert.ok(!prompt.includes("com-ga"));
    assert.ok(!/tuổi|cân nặng|kg\b/.test(prompt));
  });
});
