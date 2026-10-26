// Enum values live here, free of drizzle imports, so client components can use
// them without bundling the database layer. schema.ts builds pgEnums from them.

export const SEXES = ["male", "female"] as const;
export const GOALS = ["lose_fat", "build_muscle", "strength", "endurance", "general_fitness"] as const;
export const EXPERIENCES = ["beginner", "intermediate", "advanced"] as const;
export const EQUIPMENT_SETUPS = ["gym", "home_dumbbells", "bodyweight"] as const;
export const PLAN_STATUSES = ["active", "archived"] as const;
export const CHAT_ROLES = ["user", "assistant"] as const;

// Nutrition
export const NUTRITION_GOALS = ["gain_muscle", "lose_fat", "maintain", "general_health"] as const;
export const ACTIVITY_LEVELS = ["sedentary", "light", "moderate", "active", "very_active"] as const;
export const EATING_PATTERNS = ["home", "out", "mixed"] as const;
/** How much time the user has to cook on a normal day. */
export const COOKING_TIMES = ["none", "quick", "medium", "long"] as const;
export const DIET_TYPES = ["none", "vegetarian", "vegan", "pescatarian"] as const;
export const TARGET_MODES = ["auto", "custom"] as const;
export const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"] as const;

export type Sex = (typeof SEXES)[number];
export type Goal = (typeof GOALS)[number];
export type Experience = (typeof EXPERIENCES)[number];
export type EquipmentSetup = (typeof EQUIPMENT_SETUPS)[number];
export type NutritionGoal = (typeof NUTRITION_GOALS)[number];
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];
export type EatingPattern = (typeof EATING_PATTERNS)[number];
export type CookingTime = (typeof COOKING_TIMES)[number];
export type DietType = (typeof DIET_TYPES)[number];
export type TargetMode = (typeof TARGET_MODES)[number];
export type MealType = (typeof MEAL_TYPES)[number];
