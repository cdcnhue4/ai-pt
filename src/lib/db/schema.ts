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
import { CHAT_ROLES, EQUIPMENT_SETUPS, EXPERIENCES, GOALS, PLAN_STATUSES, SEXES } from "./enums";

// RLS is enabled with no policies on every table: the app only talks to the DB
// from the server through DATABASE_URL, so Supabase's public REST API must not
// expose any rows.

export const sexEnum = pgEnum("sex", SEXES);
export const goalEnum = pgEnum("goal", GOALS);
export const experienceEnum = pgEnum("experience", EXPERIENCES);
export const equipmentSetupEnum = pgEnum("equipment_setup", EQUIPMENT_SETUPS);
export const planStatusEnum = pgEnum("plan_status", PLAN_STATUSES);
export const chatRoleEnum = pgEnum("chat_role", CHAT_ROLES);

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
