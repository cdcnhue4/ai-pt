import "server-only";
import { and, asc, countDistinct, desc, eq, isNotNull, max, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { addDays, dayKey, weekStart } from "@/lib/dates";

const { workoutSessions, setLogs, planDays, exercises, bodyMetrics } = schema;

/** Finished sessions, newest first, with completed-set count and volume (kg × reps). */
export async function getFinishedSessions(userId: string) {
  const rows = await db
    .select({
      id: workoutSessions.id,
      startedAt: workoutSessions.startedAt,
      finishedAt: workoutSessions.finishedAt,
      title: planDays.title,
      week: planDays.week,
      dayIndex: planDays.dayIndex,
      sets: sql<number>`count(${setLogs.id}) filter (where ${setLogs.completed})`.mapWith(Number),
      volume:
        sql<number>`coalesce(sum(${setLogs.weightKg} * ${setLogs.reps}) filter (where ${setLogs.completed}), 0)`.mapWith(
          Number,
        ),
    })
    .from(workoutSessions)
    .leftJoin(planDays, eq(planDays.id, workoutSessions.planDayId))
    .leftJoin(setLogs, eq(setLogs.sessionId, workoutSessions.id))
    .where(and(eq(workoutSessions.userId, userId), isNotNull(workoutSessions.finishedAt)))
    .groupBy(workoutSessions.id, planDays.id)
    .orderBy(desc(workoutSessions.startedAt))
    .limit(500);

  return rows.map((r) => ({ ...r, day: dayKey(r.startedAt) }));
}

export type FinishedSession = Awaited<ReturnType<typeof getFinishedSessions>>[number];

const WEEKS_SHOWN = 12;

/** Headline numbers and the weekly volume series, all derived from the session list. */
export function summarize(sessions: FinishedSession[], today = dayKey(new Date())) {
  const thisWeek = weekStart(today);
  const weeks = Array.from({ length: WEEKS_SHOWN }, (_, i) => addDays(thisWeek, -7 * (WEEKS_SHOWN - 1 - i)));
  const volumeByWeek = new Map<string, number>(weeks.map((w) => [w, 0]));
  const sessionsByWeek = new Map<string, number>();
  for (const s of sessions) {
    const w = weekStart(s.day);
    sessionsByWeek.set(w, (sessionsByWeek.get(w) ?? 0) + 1);
    if (volumeByWeek.has(w)) volumeByWeek.set(w, volumeByWeek.get(w)! + s.volume);
  }

  // Streak of weeks with at least one session. The current week only counts once
  // it has a session, so the streak doesn't drop to zero on a Monday.
  let streak = 0;
  let cursor = sessionsByWeek.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  while (sessionsByWeek.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -7);
  }

  const last28 = addDays(today, -27);
  const prev28 = addDays(today, -55);
  const volumeLast = sessions.filter((s) => s.day >= last28).reduce((n, s) => n + s.volume, 0);
  const volumePrev = sessions.filter((s) => s.day >= prev28 && s.day < last28).reduce((n, s) => n + s.volume, 0);

  return {
    total: sessions.length,
    thisWeek: sessionsByWeek.get(thisWeek) ?? 0,
    streak,
    volumeLast,
    volumeChange: volumePrev > 0 ? (volumeLast - volumePrev) / volumePrev : null,
    weekly: weeks.map((w) => ({ week: w, volume: Math.round(volumeByWeek.get(w)!) })),
  };
}

export async function getBodyWeights(userId: string) {
  const rows = await db
    .select({ day: bodyMetrics.measuredOn, weightKg: bodyMetrics.weightKg })
    .from(bodyMetrics)
    .where(and(eq(bodyMetrics.userId, userId), isNotNull(bodyMetrics.weightKg)))
    .orderBy(asc(bodyMetrics.measuredOn));
  return rows.map((r) => ({ day: r.day, weightKg: r.weightKg! }));
}

/** Exercises the user has completed sets for, most frequent first. */
export async function getTrainedExercises(userId: string) {
  return db
    .select({
      id: exercises.id,
      name: sql<string>`coalesce(${exercises.nameVi}, ${exercises.name})`,
      equipment: exercises.equipment,
      sessions: countDistinct(setLogs.sessionId),
    })
    .from(setLogs)
    .innerJoin(workoutSessions, eq(workoutSessions.id, setLogs.sessionId))
    .innerJoin(exercises, eq(exercises.id, setLogs.exerciseId))
    .where(and(eq(workoutSessions.userId, userId), eq(setLogs.completed, true), isNotNull(workoutSessions.finishedAt)))
    .groupBy(exercises.id)
    .orderBy(desc(countDistinct(setLogs.sessionId)), asc(exercises.id))
    .limit(40);
}

/** Best set per finished session for one exercise: heaviest weight, and most reps for bodyweight moves. */
export async function getExerciseHistory(userId: string, exerciseId: string) {
  const rows = await db
    .select({
      startedAt: workoutSessions.startedAt,
      topWeight: max(setLogs.weightKg),
      topReps: max(setLogs.reps),
    })
    .from(setLogs)
    .innerJoin(workoutSessions, eq(workoutSessions.id, setLogs.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(setLogs.exerciseId, exerciseId),
        eq(setLogs.completed, true),
        isNotNull(workoutSessions.finishedAt),
      ),
    )
    .groupBy(workoutSessions.id)
    .orderBy(asc(workoutSessions.startedAt));
  return rows.map((r) => ({ day: dayKey(r.startedAt), topWeight: r.topWeight, topReps: r.topReps }));
}
