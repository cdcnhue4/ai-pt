import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nutritionProfileSchema, targetsSchema } from "./profile";
import { calculateTargets, mifflinStJeor, referenceWeight, type TargetInput } from "./targets";

const man: TargetInput = {
  sex: "male",
  age: 25,
  heightCm: 175,
  weightKg: 70,
  activityLevel: "moderate",
  goal: "maintain",
  healthFlags: [],
};

describe("mifflinStJeor", () => {
  it("matches the published equation", () => {
    // 10×70 + 6.25×175 − 5×25 + 5 = 1673.75
    assert.equal(mifflinStJeor(man), 1673.75);
    // 10×55 + 6.25×160 − 5×30 − 161 = 1239
    assert.equal(mifflinStJeor({ sex: "female", age: 30, heightCm: 160, weightKg: 55 }), 1239);
  });
});

describe("calculateTargets", () => {
  it("maintenance = BMR × activity factor, rounded to 10 kcal", () => {
    const t = calculateTargets(man);
    assert.equal(t.tdee, Math.round(1673.75 * 1.55));
    assert.equal(t.kcal, 2590);
    assert.equal(t.adjustment, 0);
    assert.equal(t.restricted, false);
  });

  it("macros add up to the calories within rounding", () => {
    for (const goal of ["gain_muscle", "lose_fat", "maintain", "general_health"] as const) {
      const t = calculateTargets({ ...man, goal });
      const fromMacros = t.protein * 4 + t.carbs * 4 + t.fat * 9;
      assert.ok(Math.abs(fromMacros - t.kcal) <= 15, `${goal}: ${fromMacros} vs ${t.kcal}`);
    }
  });

  it("caps the fat-loss deficit at 500 kcal", () => {
    const t = calculateTargets({ ...man, weightKg: 100, activityLevel: "very_active", goal: "lose_fat" });
    assert.equal(t.adjustment, -500);
  });

  it("never goes below the resting estimate or the sex floor when cutting", () => {
    const small = calculateTargets({
      sex: "female",
      age: 40,
      heightCm: 150,
      weightKg: 45,
      activityLevel: "sedentary",
      goal: "lose_fat",
      healthFlags: [],
    });
    assert.ok(small.kcal >= 1200, `got ${small.kcal}`);
    assert.ok(small.kcal >= small.bmr - 10, `got ${small.kcal}, bmr ${small.bmr}`);
  });

  it("adds at most 300 kcal for muscle gain", () => {
    const t = calculateTargets({ ...man, activityLevel: "very_active", weightKg: 90, goal: "gain_muscle" });
    assert.equal(t.adjustment, 300);
  });

  it("uses BMI-25 reference weight for protein when overweight", () => {
    assert.equal(Math.round(referenceWeight(170, 100)), Math.round(25 * 1.7 * 1.7));
    const t = calculateTargets({ ...man, heightCm: 170, weightKg: 100, goal: "lose_fat" });
    assert.ok(t.protein <= Math.round(1.8 * 25 * 1.7 * 1.7) + 1, `protein ${t.protein}`);
  });

  it("disables deficits for minors and shows a warning", () => {
    const t = calculateTargets({ ...man, age: 16, goal: "lose_fat" });
    assert.equal(t.adjustment, 0);
    assert.equal(t.restricted, true);
    assert.ok(t.warnings.some((w) => w.includes("18 tuổi")));
  });

  it("disables deficits and surpluses with any health flag", () => {
    for (const flag of ["pregnant", "eating_disorder", "diabetes"] as const) {
      const cut = calculateTargets({ ...man, goal: "lose_fat", healthFlags: [flag] });
      const bulk = calculateTargets({ ...man, goal: "gain_muscle", healthFlags: [flag] });
      assert.equal(cut.adjustment, 0, flag);
      assert.equal(bulk.adjustment, 0, flag);
      assert.ok(cut.warnings.length > 0);
    }
  });

  it("caps protein at 0.8 g/kg with kidney disease", () => {
    const t = calculateTargets({ ...man, goal: "gain_muscle", healthFlags: ["kidney"] });
    assert.equal(t.protein, Math.round(0.8 * 70));
  });

  it("explains its assumptions", () => {
    const t = calculateTargets({ ...man, goal: "lose_fat" });
    assert.ok(t.explanation.some((e) => e.includes("Mifflin")));
    assert.ok(t.explanation.some((e) => e.includes("ước tính")));
  });
});

describe("nutritionProfileSchema", () => {
  const valid = {
    goal: "lose_fat",
    activityLevel: "moderate",
    dailyBudgetVnd: "150.000",
    eatingPattern: "mixed",
    mealsPerDay: "3",
    cookingTime: "quick",
    dietType: "none",
    allergies: ["shellfish"],
    allergyNotes: "",
    restrictions: [],
    likes: "phở, cơm tấm",
    dislikes: "hành; mướp đắng",
    healthFlags: [],
  };

  it("parses form values", () => {
    const p = nutritionProfileSchema.parse(valid);
    assert.equal(p.dailyBudgetVnd, 150000);
    assert.equal(p.mealsPerDay, 3);
    assert.deepEqual(p.likes, ["phở", "cơm tấm"]);
    assert.deepEqual(p.dislikes, ["hành", "mướp đắng"]);
    assert.equal(p.allergyNotes, null);
  });

  it("allows an empty budget", () => {
    assert.equal(nutritionProfileSchema.parse({ ...valid, dailyBudgetVnd: "" }).dailyBudgetVnd, null);
  });

  it("rejects unrealistic budgets, unknown allergens and meal counts", () => {
    assert.equal(nutritionProfileSchema.safeParse({ ...valid, dailyBudgetVnd: "5000" }).success, false);
    assert.equal(nutritionProfileSchema.safeParse({ ...valid, allergies: ["cat"] }).success, false);
    assert.equal(nutritionProfileSchema.safeParse({ ...valid, mealsPerDay: "9" }).success, false);
  });

  it("keeps allergies separate from dislikes", () => {
    const p = nutritionProfileSchema.parse({ ...valid, dislikes: "tôm" });
    assert.deepEqual(p.allergies, ["shellfish"]);
    assert.deepEqual(p.dislikes, ["tôm"]);
  });
});

describe("targetsSchema", () => {
  it("accepts consistent targets and rejects ones that don't add up", () => {
    assert.equal(targetsSchema.safeParse({ kcal: 2000, protein: 150, carbs: 200, fat: 67 }).success, true);
    assert.equal(targetsSchema.safeParse({ kcal: 2000, protein: 300, carbs: 600, fat: 150 }).success, false);
    assert.equal(targetsSchema.safeParse({ kcal: 600, protein: 50, carbs: 50, fat: 20 }).success, false);
  });
});
