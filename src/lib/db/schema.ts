import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  ACTIVITY_LEVELS,
  CHAT_ROLES,
  COOKING_TIMES,
  DIET_TYPES,
  EATING_PATTERNS,
  EQUIPMENT_SETUPS,
  EXPERIENCES,
  GOALS,
  MEAL_TYPES,
  NUTRITION_GOALS,
  PLAN_STATUSES,
  SEXES,
  TARGET_MODES,
} from "./enums";

// RLS is enabled with no policies on every table: the app only talks to the DB
// from the server through DATABASE_URL, so Supabase's public REST API must not
// expose any rows.

export const sexEnum = pgEnum("sex", SEXES);
export const goalEnum = pgEnum("goal", GOALS);
export const experienceEnum = pgEnum("experience", EXPERIENCES);
export const equipmentSetupEnum = pgEnum("equipment_setup", EQUIPMENT_SETUPS);
export const planStatusEnum = pgEnum("plan_status", PLAN_STATUSES);
export const chatRoleEnum = pgEnum("chat_role", CHAT_ROLES);
export const nutritionGoalEnum = pgEnum("nutrition_goal", NUTRITION_GOALS);
export const activityLevelEnum = pgEnum("activity_level", ACTIVITY_LEVELS);
export const eatingPatternEnum = pgEnum("eating_pattern", EATING_PATTERNS);
export const cookingTimeEnum = pgEnum("cooking_time", COOKING_TIMES);
export const dietTypeEnum = pgEnum("diet_type", DIET_TYPES);
export const targetModeEnum = pgEnum("target_mode", TARGET_MODES);
export const mealTypeEnum = pgEnum("meal_type", MEAL_TYPES);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
};

/** One row per Supabase auth user; `id` equals `auth.users.id`. */
export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  displayName: text("display_name"),
  sex: sexEnum("sex"),
  birthYear: smallint("birth_year"),
  heightCm: real("height_cm"),
  weightKg: real("weight_kg"),
  goal: goalEnum("goal"),
  experience: experienceEnum("experience"),
  equipmentSetup: equipmentSetupEnum("equipment_setup"),
  daysPerWeek: smallint("days_per_week"),
  sessionMinutes: smallint("session_minutes"),
  /** Free text, e.g. "đau gối trái". Used to filter exercises and warn the user. */
  injuries: text("injuries"),
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  ...timestamps,
}).enableRLS();

/** Seeded from free-exercise-db; `id` is the dataset's slug. */
export const exercises = pgTable("exercises", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  nameVi: text("name_vi"),
  level: experienceEnum("level").notNull(),
  category: text("category").notNull(),
  equipment: text("equipment"),
  force: text("force"),
  mechanic: text("mechanic"),
  primaryMuscles: text("primary_muscles").array().notNull(),
  secondaryMuscles: text("secondary_muscles").array().notNull(),
  instructions: text("instructions").array().notNull(),
  instructionsVi: text("instructions_vi").array(),
  images: text("images").array().notNull(),
}).enableRLS();

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  goal: goalEnum("goal").notNull(),
  weeks: smallint("weeks").notNull(),
  startDate: date("start_date").notNull(),
  status: planStatusEnum("status").default("active").notNull(),
  /** Which model produced the plan, e.g. "google:gemini-2.5-flash". */
  aiModel: text("ai_model"),
  notes: text("notes"),
  ...timestamps,
}).enableRLS();

export const planDays = pgTable("plan_days", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plans.id, { onDelete: "cascade" }),
  week: smallint("week").notNull(),
  /** Order of the session inside the week, starting at 1. */
  dayIndex: smallint("day_index").notNull(),
  title: text("title").notNull(),
  focus: text("focus"),
}).enableRLS();

export const planExercises = pgTable("plan_exercises", {
  id: uuid("id").primaryKey().defaultRandom(),
  planDayId: uuid("plan_day_id")
    .notNull()
    .references(() => planDays.id, { onDelete: "cascade" }),
  exerciseId: text("exercise_id")
    .notNull()
    .references(() => exercises.id),
  position: smallint("position").notNull(),
  sets: smallint("sets").notNull(),
  repsMin: smallint("reps_min").notNull(),
  repsMax: smallint("reps_max").notNull(),
  restSeconds: smallint("rest_seconds").notNull(),
  targetWeightKg: real("target_weight_kg"),
  notes: text("notes"),
}).enableRLS();

export const workoutSessions = pgTable(
  "workout_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    planDayId: uuid("plan_day_id").references(() => planDays.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** RPE 1-10 for the whole session. */
    perceivedEffort: smallint("perceived_effort"),
    notes: text("notes"),
  },
  (t) => [index("workout_sessions_user_started_idx").on(t.userId, t.startedAt)],
).enableRLS();

export const setLogs = pgTable(
  "set_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => workoutSessions.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id),
    setNumber: smallint("set_number").notNull(),
    reps: smallint("reps"),
    weightKg: real("weight_kg"),
    completed: boolean("completed").default(false).notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    // One row per set: saving a set again updates it instead of duplicating it.
    uniqueIndex("set_logs_session_exercise_set_idx").on(t.sessionId, t.exerciseId, t.setNumber),
    index("set_logs_exercise_idx").on(t.exerciseId),
  ],
).enableRLS();

export const bodyMetrics = pgTable(
  "body_metrics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    measuredOn: date("measured_on").notNull(),
    weightKg: real("weight_kg"),
    bodyFatPct: real("body_fat_pct"),
    waistCm: real("waist_cm"),
    notes: text("notes"),
    createdAt: timestamps.createdAt,
  },
  // One measurement per day: logging again the same day corrects it.
  (t) => [uniqueIndex("body_metrics_user_day_idx").on(t.userId, t.measuredOn)],
).enableRLS();

export const chatThreads = pgTable("chat_threads", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  title: text("title"),
  ...timestamps,
}).enableRLS();

export const chatMessages = pgTable("chat_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  threadId: uuid("thread_id")
    .notNull()
    .references(() => chatThreads.id, { onDelete: "cascade" }),
  role: chatRoleEnum("role").notNull(),
  /** AI SDK UIMessage parts, stored as-is so the chat UI can replay them. */
  parts: jsonb("parts").notNull(),
  createdAt: timestamps.createdAt,
}).enableRLS();

/** Per-user daily counter that keeps free-tier AI quota from being drained by one user. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    kind: text("kind").notNull(),
    count: integer("count").default(0).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day, t.kind] })],
).enableRLS();

// ---------------------------------------------------------------------------
// Nutrition
// ---------------------------------------------------------------------------

/**
 * Nutrition settings, one row per user. Height, weight, age and sex stay in
 * `profiles`; this only holds what the workout profile doesn't already have.
 */
export const nutritionProfiles = pgTable("nutrition_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  goal: nutritionGoalEnum("goal").notNull(),
  activityLevel: activityLevelEnum("activity_level").notNull(),
  /** Daily food budget in VND; null when the user doesn't want budget limits. */
  dailyBudgetVnd: integer("daily_budget_vnd"),
  eatingPattern: eatingPatternEnum("eating_pattern").notNull(),
  mealsPerDay: smallint("meals_per_day").notNull(),
  cookingTime: cookingTimeEnum("cooking_time").notNull(),
  dietType: dietTypeEnum("diet_type").default("none").notNull(),
  /** Allergen codes from lib/nutrition/food-data.ts. Hard exclusions, never treated as preferences. */
  allergies: text("allergies").array().default([]).notNull(),
  /** Free-text allergies outside the list; matched against food names and ingredients as an extra exclusion. */
  allergyNotes: text("allergy_notes"),
  /** e.g. "no_pork", "no_beef" (religious or personal), also hard exclusions. */
  restrictions: text("restrictions").array().default([]).notNull(),
  /** Soft preferences: dishes or ingredients the user likes / would rather avoid. */
  likes: text("likes").array().default([]).notNull(),
  dislikes: text("dislikes").array().default([]).notNull(),
  /** Circumstances that disable calorie deficits/surpluses and call for professional advice. */
  healthFlags: text("health_flags").array().default([]).notNull(),
  targetMode: targetModeEnum("target_mode").default("auto").notNull(),
  /** User-edited targets, used only when targetMode is "custom". */
  targetKcal: smallint("target_kcal"),
  targetProtein: smallint("target_protein"),
  targetCarbs: smallint("target_carbs"),
  targetFat: smallint("target_fat"),
  /** The calculated kcal at the moment the user customised, to notice when the profile has since changed. */
  customBasisKcal: smallint("custom_basis_kcal"),
  ...timestamps,
}).enableRLS();

/**
 * Food database: ingredients (reference values) and composite dishes (computed
 * from recipes). Seeded from data/foods/*.json by scripts/seed-foods.ts. Nutrients
 * are per 100 g; servings map household units to grams.
 */
export const foods = pgTable(
  "foods",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    nameVi: text("name_vi").notNull(),
    aliases: text("aliases").array().default([]).notNull(),
    category: text("category").notNull(),
    description: text("description"),
    kcal: real("kcal").notNull(),
    protein: real("protein").notNull(),
    carbs: real("carbs").notNull(),
    fat: real("fat").notNull(),
    fiber: real("fiber"),
    sugar: real("sugar"),
    sodiumMg: real("sodium_mg"),
    /** [{ label: "1 tô", grams: 550 }, ...]; the first is the default serving. */
    servings: jsonb("servings").$type<{ label: string; grams: number }[]>().notNull(),
    /** Dishes only: as-eaten recipe the nutrients were computed from. */
    recipe: jsonb("recipe").$type<{ ingredient: string; grams: number }[]>(),
    ingredientIds: text("ingredient_ids").array().default([]).notNull(),
    allergens: text("allergens").array().default([]).notNull(),
    /** Animal product types it contains ("pork", "fish", "plant"...), for diet filtering. */
    animals: text("animals").array().default([]).notNull(),
    mealTypes: text("meal_types").array().default([]).notNull(),
    context: text("context").default("both").notNull(),
    prepMinutes: smallint("prep_minutes").default(0).notNull(),
    /** Estimated VND for the default serving. */
    priceVnd: integer("price_vnd"),
    priceNote: text("price_note"),
    prepSteps: text("prep_steps").array(),
    assumptions: text("assumptions"),
    sourceName: text("source_name").notNull(),
    sourceRef: text("source_ref"),
    sourceUrl: text("source_url"),
    /** "reference" | "recipe_estimate" | "rough_estimate". */
    confidence: text("confidence").notNull(),
    /** Lowercased, diacritic-free name + aliases + ingredient names, for search. */
    searchText: text("search_text").notNull(),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [index("foods_category_idx").on(t.category)],
).enableRLS();

/** A saved meal plan for one calendar day (Vietnam time). Regenerating replaces its items. */
export const mealPlans = pgTable(
  "meal_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    planDate: date("plan_date").notNull(),
    /** "ai" or "rules" (fallback when no model answered). */
    source: text("source").notNull(),
    aiModel: text("ai_model"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [uniqueIndex("meal_plans_user_date_idx").on(t.userId, t.planDate)],
).enableRLS();

export const mealPlanItems = pgTable(
  "meal_plan_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mealPlanId: uuid("meal_plan_id")
      .notNull()
      .references(() => mealPlans.id, { onDelete: "cascade" }),
    meal: mealTypeEnum("meal").notNull(),
    position: smallint("position").notNull(),
    foodId: text("food_id")
      .notNull()
      .references(() => foods.id),
    grams: real("grams").notNull(),
    servingLabel: text("serving_label").notNull(),
    servingQty: real("serving_qty").notNull(),
    reason: text("reason"),
    /** Other food ids that fit this slot, offered as one-tap replacements. */
    alternatives: text("alternatives").array().default([]).notNull(),
  },
  (t) => [index("meal_plan_items_plan_idx").on(t.mealPlanId)],
).enableRLS();

/** What the user actually ate. Nutrients are snapshotted at log time so history doesn't shift if a food is corrected. */
export const foodLogs = pgTable(
  "food_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    loggedOn: date("logged_on").notNull(),
    meal: mealTypeEnum("meal").notNull(),
    foodId: text("food_id")
      .notNull()
      .references(() => foods.id),
    foodName: text("food_name").notNull(),
    grams: real("grams").notNull(),
    servingLabel: text("serving_label").notNull(),
    servingQty: real("serving_qty").notNull(),
    kcal: real("kcal").notNull(),
    protein: real("protein").notNull(),
    carbs: real("carbs").notNull(),
    fat: real("fat").notNull(),
    /** Copied from the food; anything but "reference" is shown as an estimate. */
    confidence: text("confidence").notNull(),
    /** Set when logged from a meal plan; unique so a planned meal can't be counted twice. */
    planItemId: uuid("plan_item_id").references(() => mealPlanItems.id, { onDelete: "set null" }),
    /** Idempotency key from the client form, so a double-submitted add creates one row. */
    clientId: uuid("client_id"),
    ...timestamps,
  },
  (t) => [
    index("food_logs_user_day_idx").on(t.userId, t.loggedOn),
    uniqueIndex("food_logs_plan_item_idx").on(t.planItemId),
    uniqueIndex("food_logs_user_client_idx").on(t.userId, t.clientId),
  ],
).enableRLS();
