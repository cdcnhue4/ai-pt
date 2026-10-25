"use server";

import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { findOpenSession } from "@/lib/workouts/queries";

const { workoutSessions, setLogs, planDays, plans } = schema;

/** Starts (or resumes) a session for one of the user's plan days and opens it. */
export async function startWorkout(planDayId: string) {
  const userId = await requireUserId();
  if (!z.uuid().safeParse(planDayId).success) redirect("/plan");

  const [day] = await db
    .select({ id: planDays.id })
    .from(planDays)
    .innerJoin(plans, eq(plans.id, planDays.planId))
    .where(and(eq(planDays.id, planDayId), eq(plans.userId, userId)))
    .limit(1);
  if (!day) redirect("/plan");

  const open = await findOpenSession(userId, day.id);
  const sessionId =
    open?.id ??
    (await db.insert(workoutSessions).values({ userId, planDayId: day.id }).returning({ id: workoutSessions.id }))[0]
      .id;

  redirect(`/workout/${sessionId}`);
}

/** The session id if it belongs to the user and is still in progress, else null. */
async function ownOpenSession(sessionId: string, userId: string) {
  if (!z.uuid().safeParse(sessionId).success) return null;
  const [session] = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(
      and(eq(workoutSessions.id, sessionId), eq(workoutSessions.userId, userId), isNull(workoutSessions.finishedAt)),
    )
    .limit(1);
  return session?.id ?? null;
}

const setInput = z.object({
  sessionId: z.string(),
  exerciseId: z.string().min(1),
  setNumber: z.number().int().min(1).max(20),
  reps: z.number().int().min(0).max(500).nullable(),
  weightKg: z.number().min(0).max(1000).nullable(),
  completed: z.boolean(),
});

export type SetInput = z.infer<typeof setInput>;

/** Saves one set. Called on every tick/untick, so it upserts rather than inserting duplicates. */
export async function logSet(input: SetInput): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const parsed = setInput.safeParse(input);
  if (!parsed.success) return { error: "Số liệu không hợp lệ." };

  const { sessionId, exerciseId, setNumber, reps, weightKg, completed } = parsed.data;
  if (!(await ownOpenSession(sessionId, userId))) return { error: "Buổi tập đã kết thúc hoặc không tồn tại." };

  await db
    .insert(setLogs)
    .values({ sessionId, exerciseId, setNumber, reps, weightKg, completed })
    .onConflictDoUpdate({
      target: [setLogs.sessionId, setLogs.exerciseId, setLogs.setNumber],
      set: { reps, weightKg, completed },
    });
  return {};
}

export async function finishWorkout(sessionId: string, perceivedEffort: number) {
  const userId = await requireUserId();
  const id = await ownOpenSession(sessionId, userId);
  if (!id) redirect("/plan");

  const effort = Math.min(10, Math.max(1, Math.round(perceivedEffort)));
  await db
    .update(workoutSessions)
    .set({ finishedAt: new Date(), perceivedEffort: effort })
    .where(eq(workoutSessions.id, id));
  // Same URL: the page re-renders as the summary.
  refresh();
}

export async function discardWorkout(sessionId: string) {
  const userId = await requireUserId();
  const id = await ownOpenSession(sessionId, userId);
  if (id) await db.delete(workoutSessions).where(eq(workoutSessions.id, id));
  redirect("/plan");
}
