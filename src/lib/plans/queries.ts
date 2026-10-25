import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";

type DayRow = typeof schema.planDays.$inferSelect;
type ItemRow = typeof schema.planExercises.$inferSelect;
type ExerciseRow = typeof schema.exercises.$inferSelect;

/** The user's active plan with every day and exercise, or null when they have none yet. */
export async function getActivePlan(userId: string) {
  const [plan] = await db
    .select()
    .from(schema.plans)
    .where(and(eq(schema.plans.userId, userId), eq(schema.plans.status, "active")))
    .orderBy(desc(schema.plans.createdAt))
    .limit(1);
  if (!plan) return null;

  const rows = await db
    .select({ day: schema.planDays, item: schema.planExercises, exercise: schema.exercises })
    .from(schema.planDays)
    .innerJoin(schema.planExercises, eq(schema.planExercises.planDayId, schema.planDays.id))
    .innerJoin(schema.exercises, eq(schema.exercises.id, schema.planExercises.exerciseId))
    .where(eq(schema.planDays.planId, plan.id))
    .orderBy(asc(schema.planDays.week), asc(schema.planDays.dayIndex), asc(schema.planExercises.position));

  const days = new Map<string, DayRow & { exercises: (ItemRow & { exercise: ExerciseRow })[] }>();
  for (const { day, item, exercise } of rows) {
    if (!days.has(day.id)) days.set(day.id, { ...day, exercises: [] });
    days.get(day.id)!.exercises.push({ ...item, exercise });
  }

  return { ...plan, days: [...days.values()] };
}

export type ActivePlan = NonNullable<Awaited<ReturnType<typeof getActivePlan>>>;
export type PlanDay = ActivePlan["days"][number];
