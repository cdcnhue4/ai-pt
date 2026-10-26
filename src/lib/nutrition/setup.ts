import "server-only";
import { desc, eq } from "drizzle-orm";
import { cache } from "react";
import type { OnboardedProfile } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import type { HealthFlag } from "./profile";
import type { PlannerPrefs } from "./planner";
import { calculateTargets, type TargetResult, type Targets } from "./targets";

// The signed-in user's nutrition settings and the targets in effect. Targets in
// "auto" mode are recomputed from the current profile on every read, so editing
// height, weight, age or goal updates them; "custom" targets are what the user
// typed, with a note when the calculation has since moved.

export type NutritionProfile = typeof schema.nutritionProfiles.$inferSelect;

export const getNutritionProfile = cache(async (userId: string) => {
  const [row] = await db
    .select()
    .from(schema.nutritionProfiles)
    .where(eq(schema.nutritionProfiles.userId, userId))
    .limit(1);
  return row ?? null;
});

/** Latest logged body weight, falling back to the profile's. */
const latestWeight = cache(async (profile: OnboardedProfile) => {
  const [row] = await db
    .select({ weightKg: schema.bodyMetrics.weightKg })
    .from(schema.bodyMetrics)
    .where(eq(schema.bodyMetrics.userId, profile.id))
    .orderBy(desc(schema.bodyMetrics.measuredOn))
    .limit(1);
  return row?.weightKg ?? profile.weightKg;
});

export type NutritionSetup = {
  nutrition: NutritionProfile;
  /** What the calculator says for the current profile. */
  calculated: TargetResult;
  /** Targets in effect: calculated, or the user's custom numbers. */
  targets: Targets;
  /** Custom targets were set when the calculation gave a noticeably different number. */
  calculationChanged: boolean;
};

export async function getNutritionSetup(profile: OnboardedProfile): Promise<NutritionSetup | null> {
  const nutrition = await getNutritionProfile(profile.id);
  if (!nutrition) return null;

  const calculated = calculateTargets({
    sex: profile.sex,
    age: new Date().getFullYear() - profile.birthYear,
    heightCm: profile.heightCm,
    weightKg: await latestWeight(profile),
    activityLevel: nutrition.activityLevel,
    goal: nutrition.goal,
    healthFlags: nutrition.healthFlags as HealthFlag[],
  });

  const custom =
    nutrition.targetMode === "custom" &&
    nutrition.targetKcal !== null &&
    nutrition.targetProtein !== null &&
    nutrition.targetCarbs !== null &&
    nutrition.targetFat !== null;

  const targets: Targets = custom
    ? { kcal: nutrition.targetKcal!, protein: nutrition.targetProtein!, carbs: nutrition.targetCarbs!, fat: nutrition.targetFat! }
    : { kcal: calculated.kcal, protein: calculated.protein, carbs: calculated.carbs, fat: calculated.fat };

  const calculationChanged =
    custom && nutrition.customBasisKcal !== null && Math.abs(nutrition.customBasisKcal - calculated.kcal) >= 100;

  return { nutrition, calculated, targets, calculationChanged };
}

export function plannerPrefs(n: NutritionProfile): PlannerPrefs {
  return {
    goal: n.goal,
    mealsPerDay: n.mealsPerDay,
    dailyBudgetVnd: n.dailyBudgetVnd,
    eatingPattern: n.eatingPattern,
    cookingTime: n.cookingTime,
    likes: n.likes,
    allergies: n.allergies,
    allergyNotes: n.allergyNotes,
    dietType: n.dietType,
    restrictions: n.restrictions,
    dislikes: n.dislikes,
  };
}
