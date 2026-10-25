// Enum values live here, free of drizzle imports, so client components can use
// them without bundling the database layer. schema.ts builds pgEnums from them.

export const SEXES = ["male", "female"] as const;
export const GOALS = ["lose_fat", "build_muscle", "strength", "endurance", "general_fitness"] as const;
export const EXPERIENCES = ["beginner", "intermediate", "advanced"] as const;
export const EQUIPMENT_SETUPS = ["gym", "home_dumbbells", "bodyweight"] as const;
export const PLAN_STATUSES = ["active", "archived"] as const;
export const CHAT_ROLES = ["user", "assistant"] as const;

export type Sex = (typeof SEXES)[number];
export type Goal = (typeof GOALS)[number];
export type Experience = (typeof EXPERIENCES)[number];
export type EquipmentSetup = (typeof EQUIPMENT_SETUPS)[number];
