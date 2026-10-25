import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt, max } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { PreviousSet } from "./suggest";

const { workoutSessions, setLogs, planDays, planExercises, exercises } = schema;

/** A session the user owns, with its plan day, prescribed exercises and logged sets. Null when not theirs. */
export async function getWorkout(sessionId: string, userId: string) {
  const [session] = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.id, sessionId), eq(workoutSessions.userId, userId)))
    .limit(1);
  if (!session) return null;

  const [day] = session.planDayId
    ? await db.select().from(planDays).where(eq(planDays.id, session.planDayId)).limit(1)
    : [];

  const items = day
    ? await db
        .select({ item: planExercises, exercise: exercises })
        .from(planExercises)
        .innerJoin(exercises, eq(exercises.id, planExercises.exerciseId))
        .where(eq(planExercises.planDayId, day.id))
        .orderBy(asc(planExercises.position))
    : [];

  const logs = await db.select().from(setLogs).where(eq(setLogs.sessionId, session.id)).orderBy(asc(setLogs.setNumber));

  return { session, day: day ?? null, items, logs };
}

export type Workout = NonNullable<Awaited<ReturnType<typeof getWorkout>>>;

/**
 * Completed sets from the most recent earlier session that included each
 * exercise. Feeds the "last time" line and the weight suggestion.
 */
export async function getPreviousSets(userId: string, exerciseIds: string[], before: Date) {
  if (exerciseIds.length === 0) return new Map<string, PreviousSet[]>();

  const rows = await db
    .select({
      exerciseId: setLogs.exerciseId,
      sessionId: setLogs.sessionId,
      setNumber: setLogs.setNumber,
      reps: setLogs.reps,
      weightKg: setLogs.weightKg,
    })
    .from(setLogs)
    .innerJoin(workoutSessions, eq(workoutSessions.id, setLogs.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        inArray(setLogs.exerciseId, exerciseIds),
        eq(setLogs.completed, true),
        lt(workoutSessions.startedAt, before),
      ),
    )
    .orderBy(desc(workoutSessions.startedAt), asc(setLogs.setNumber))
    .limit(500);

  // Rows are newest session first: the first session seen per exercise is the latest.
  const latestSession = new Map<string, string>();
  const result = new Map<string, PreviousSet[]>();
  for (const row of rows) {
    if (!latestSession.has(row.exerciseId)) latestSession.set(row.exerciseId, row.sessionId);
    if (latestSession.get(row.exerciseId) !== row.sessionId) continue;
    const sets = result.get(row.exerciseId) ?? [];
    sets.push({ setNumber: row.setNumber, reps: row.reps, weightKg: row.weightKg });
    result.set(row.exerciseId, sets);
  }
  return result;
}

/** Heaviest completed weight per exercise before a point in time, for spotting new personal records. */
export async function getBestWeights(userId: string, exerciseIds: string[], before: Date) {
  if (exerciseIds.length === 0) return new Map<string, number>();

  const rows = await db
    .select({ exerciseId: setLogs.exerciseId, best: max(setLogs.weightKg) })
    .from(setLogs)
    .innerJoin(workoutSessions, eq(workoutSessions.id, setLogs.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        inArray(setLogs.exerciseId, exerciseIds),
        eq(setLogs.completed, true),
        lt(workoutSessions.startedAt, before),
      ),
    )
    .groupBy(setLogs.exerciseId);

  return new Map(rows.filter((r) => r.best != null).map((r) => [r.exerciseId, r.best!]));
}

/** Sessions the user started for any of the given plan days, newest first. */
export async function getSessionsForDays(userId: string, planDayIds: string[]) {
  if (planDayIds.length === 0) return [];
  return db
    .select({ id: workoutSessions.id, planDayId: workoutSessions.planDayId, finishedAt: workoutSessions.finishedAt })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), inArray(workoutSessions.planDayId, planDayIds)))
    .orderBy(desc(workoutSessions.startedAt));
}

/** The user's unfinished session for a plan day, if any, so starting the same day again resumes it. */
export async function findOpenSession(userId: string, planDayId: string) {
  const [open] = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.planDayId, planDayId),
        isNull(workoutSessions.finishedAt),
      ),
    )
    .limit(1);
  return open ?? null;
}
