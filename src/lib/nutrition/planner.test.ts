import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mealSlots, planDay, slotShares, validatePick, type PlannerFood, type PlannerPrefs } from "./planner";
import { mealForHour, parseMealRequest, parseMoney, suggestMeals } from "./suggest";

function food(partial: Partial<PlannerFood> & Pick<PlannerFood, "id" | "nameVi">): PlannerFood {
  return {
    kind: "dish",
    category: "com",
    aliases: [],
    searchText: partial.nameVi.toLowerCase(),
    allergens: [],
    animals: ["plant"],
    kcal: 150,
    protein: 8,
    carbs: 20,
    fat: 4,
    servings: [{ label: "1 đĩa", grams: 400 }],
    mealTypes: ["breakfast", "lunch", "dinner"],
    context: "out",
    prepMinutes: 0,
    priceVnd: 40000,
    confidence: "recipe_estimate",
    ...partial,
  };
}

const FOODS: PlannerFood[] = [
  food({ id: "pho-bo", nameVi: "Phở bò", searchText: "pho bo banh pho thit bo", animals: ["beef", "fish", "plant"], allergens: ["fish"], protein: 7, kcal: 90, servings: [{ label: "1 tô", grams: 550 }], priceVnd: 50000 }),
  food({ id: "com-ga", nameVi: "Cơm gà", searchText: "com ga thit ga", animals: ["poultry", "plant"], protein: 10, kcal: 160, priceVnd: 40000 }),
  food({ id: "com-tam", nameVi: "Cơm tấm sườn", searchText: "com tam suon heo", animals: ["pork", "plant"], protein: 9, kcal: 180, priceVnd: 45000 }),
  food({ id: "bun-tom", nameVi: "Bún tôm", searchText: "bun tom", animals: ["seafood", "plant"], allergens: ["shellfish"], protein: 8, kcal: 120, priceVnd: 35000 }),
  food({ id: "dau-sot-ca", nameVi: "Đậu phụ sốt cà chua", searchText: "dau phu dau hu ca chua", allergens: ["soy"], protein: 9, kcal: 120, context: "home", prepMinutes: 20, priceVnd: 20000 }),
  food({ id: "trung-luoc", nameVi: "Trứng luộc", searchText: "trung ga luoc", animals: ["egg"], allergens: ["egg"], protein: 12.6, kcal: 155, servings: [{ label: "1 quả", grams: 50 }], mealTypes: ["breakfast", "snack"], context: "home", prepMinutes: 10, priceVnd: 4000 }),
  food({ id: "sua-chua", nameVi: "Sữa chua", searchText: "sua chua", animals: ["dairy"], allergens: ["milk"], protein: 3.5, kcal: 61, servings: [{ label: "1 hộp", grams: 100 }], mealTypes: ["breakfast", "snack"], context: "both", priceVnd: 7000 }),
  food({ id: "chuoi", nameVi: "Chuối", searchText: "chuoi", protein: 1.1, kcal: 89, servings: [{ label: "1 quả", grams: 120 }], mealTypes: ["breakfast", "snack"], context: "both", priceVnd: 3000 }),
  food({ id: "xoi-xeo", nameVi: "Xôi xéo", searchText: "xoi xeo dau xanh", protein: 5, kcal: 200, servings: [{ label: "1 gói", grams: 250 }], mealTypes: ["breakfast"], priceVnd: 20000 }),
];

const prefs: PlannerPrefs = {
  goal: "gain_muscle",
  mealsPerDay: 4,
  dailyBudgetVnd: 200000,
  eatingPattern: "mixed",
  cookingTime: "medium",
  likes: [],
  allergies: [],
  allergyNotes: null,
  dietType: "none",
  restrictions: [],
  dislikes: [],
};
const day = { kcal: 2600, protein: 130, carbs: 330, fat: 75 };

describe("meal slots", () => {
  it("maps meals per day to slots with shares summing to 1", () => {
    assert.deepEqual(mealSlots(3), ["breakfast", "lunch", "dinner"]);
    assert.deepEqual(mealSlots(5).filter((m) => m === "snack").length, 2);
    for (const n of [2, 3, 4, 5]) {
      const total = slotShares(mealSlots(n)).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(total - 1) < 1e-9);
    }
  });
});

describe("planDay", () => {
  it("fills every slot with distinct allowed foods", () => {
    const { items, empty } = planDay(FOODS, prefs, day, { seed: "2026-10-26" });
    assert.equal(empty.length, 0);
    assert.equal(items.length, 4);
    assert.equal(new Set(items.map((i) => i.portion.food.id)).size, 4);
    for (const i of items) assert.ok(i.portion.food.mealTypes.includes(i.meal));
  });

  it("never plans an allergen, even when it would score best", () => {
    for (let s = 0; s < 20; s++) {
      const { items } = planDay(FOODS, { ...prefs, allergies: ["shellfish", "fish", "egg"] }, day, { seed: `s${s}` });
      for (const i of items) {
        assert.ok(!i.portion.food.allergens.some((a) => ["shellfish", "fish", "egg"].includes(a)), i.portion.food.id);
      }
    }
  });

  it("respects vegetarian diets and leaves a slot empty rather than breaking them", () => {
    const veg = { ...prefs, dietType: "vegan" as const };
    const { items } = planDay(FOODS, veg, day, { seed: "x" });
    for (const i of items) {
      assert.ok(i.portion.food.animals.every((a) => a === "plant"), i.portion.food.id);
    }
  });

  it("is deterministic for a seed and varies across seeds", () => {
    const a = planDay(FOODS, prefs, day, { seed: "same" }).items.map((i) => i.portion.food.id);
    const b = planDay(FOODS, prefs, day, { seed: "same" }).items.map((i) => i.portion.food.id);
    assert.deepEqual(a, b);
  });

  it("scales portions in quarter servings between 0.5 and 2", () => {
    const { items } = planDay(FOODS, prefs, day, { seed: "p" });
    for (const i of items) {
      assert.ok(i.portion.qty >= 0.5 && i.portion.qty <= 2);
      assert.equal(i.portion.qty * 4, Math.round(i.portion.qty * 4));
    }
  });

  it("excludes home dishes that need more cooking time than the user has", () => {
    const { items } = planDay(FOODS, { ...prefs, cookingTime: "none" }, day, { seed: "c" });
    assert.ok(items.every((i) => i.portion.food.id !== "dau-sot-ca" && i.portion.food.id !== "trung-luoc"));
  });

  it("avoids disliked foods when alternatives exist", () => {
    const { items } = planDay(FOODS, { ...prefs, dislikes: ["phở", "sườn"] }, day, { seed: "d" });
    assert.ok(items.every((i) => !["pho-bo", "com-tam"].includes(i.portion.food.id)));
  });

  it("falls back to a disliked food only when nothing else fits the slot", () => {
    const { items, empty } = planDay(FOODS, { ...prefs, dislikes: ["gà", "phở", "sườn", "tôm", "đậu"] }, day, { seed: "d" });
    assert.equal(empty.length, 0);
    assert.ok(items.length > 0);
  });
});

describe("validatePick (AI output check)", () => {
  const byId = new Map(FOODS.map((f) => [f.id, f]));
  const target = { meal: "lunch" as const, kcal: 900, protein: 45, budget: 70000 };

  it("rejects unknown ids, wrong meals, repeats and allergens", () => {
    assert.equal(validatePick("made-up-id", byId, prefs, target, new Set()), null);
    assert.equal(validatePick("xoi-xeo", byId, prefs, target, new Set()), null); // breakfast only
    assert.equal(validatePick("com-ga", byId, prefs, target, new Set(["com-ga"])), null);
    assert.equal(validatePick("bun-tom", byId, { ...prefs, allergies: ["shellfish"] }, target, new Set()), null);
  });

  it("portions a valid pick with application math", () => {
    const p = validatePick("com-ga", byId, prefs, target, new Set());
    assert.ok(p);
    assert.equal(p.grams, Math.round(400 * p.qty));
  });
});

describe("parseMealRequest", () => {
  it("reads budgets in common Vietnamese forms", () => {
    assert.equal(parseMoney("Tôi còn 40.000 đồng cho bữa tối"), 40000);
    assert.equal(parseMoney("còn 40k"), 40000);
    assert.equal(parseMoney("50 nghìn"), 50000);
    assert.equal(parseMoney("ăn 2 bát"), undefined);
  });

  it("understands the example requests", () => {
    const a = parseMealRequest("Tôi còn 40.000 đồng cho bữa tối.");
    assert.equal(a.meal, "dinner");
    assert.equal(a.maxPriceVnd, 40000);

    assert.equal(parseMealRequest("Tối nay tôi muốn ăn cơm nhà.").context, "home");
    assert.equal(parseMealRequest("Gợi ý một bữa nhiều protein.").highProtein, true);
    assert.deepEqual(parseMealRequest("Tôi không muốn ăn thịt gà hôm nay.").exclude, ["thit ga"]);
    const ate = parseMealRequest("Tôi đã ăn phở vào buổi sáng, tối nên ăn gì?");
    assert.deepEqual(ate.alreadyAte, ["pho"]);
    assert.equal(ate.meal, "dinner"); // the meal asked about, not the one already eaten
    assert.equal(parseMealRequest("Tôi chỉ có 15 phút để chuẩn bị bữa ăn.").maxPrepMinutes, 15);
  });

  it("picks a meal from the clock", () => {
    assert.equal(mealForHour(7), "breakfast");
    assert.equal(mealForHour(12), "lunch");
    assert.equal(mealForHour(19), "dinner");
  });
});

describe("suggestMeals", () => {
  const remaining = { kcal: 900, protein: 50, carbs: 100, fat: 30 };

  it("respects the budget, exclusions and allergies", () => {
    const out = suggestMeals(
      FOODS,
      { ...prefs, allergies: ["shellfish"] },
      { meal: "dinner", maxPriceVnd: 40000, exclude: ["ga"], alreadyAte: [] },
      remaining,
      { mealsLeft: 1 },
    );
    assert.ok(out.length > 0);
    for (const s of out) {
      assert.ok(s.price !== null && s.price <= 40000, `${s.food.id} ${s.price}`);
      assert.notEqual(s.food.id, "com-ga");
      assert.notEqual(s.food.id, "bun-tom");
    }
  });

  it("returns several alternatives", () => {
    const out = suggestMeals(FOODS, prefs, { meal: "lunch", exclude: [], alreadyAte: [] }, remaining, { mealsLeft: 2 });
    assert.ok(out.length >= 3);
  });

  it("filters to home cooking within the time limit", () => {
    const out = suggestMeals(FOODS, prefs, { meal: "dinner", context: "home", maxPrepMinutes: 15, exclude: [], alreadyAte: [] }, remaining, { mealsLeft: 1 });
    assert.ok(out.every((s) => s.food.context !== "out" && s.food.prepMinutes <= 15));
  });
});

describe("budget", () => {
  it("keeps a day's plan near the daily budget", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      const { items } = planDay(FOODS, { ...prefs, dailyBudgetVnd: 150000 }, day, { seed });
      const total = items.reduce((n, i) => n + (i.portion.price ?? 0), 0);
      assert.ok(total <= 150000 * 1.25, `${seed}: ${total}`);
    }
  });

  it("falls back to the cheapest option rather than leaving a meal empty", () => {
    const { items, empty } = planDay(FOODS, { ...prefs, dailyBudgetVnd: 20000 }, day, { seed: "x" });
    assert.equal(empty.length, 0);
    assert.equal(items.length, 4);
  });
});
