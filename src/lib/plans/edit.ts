import "server-only";
import { and, arrayContains, asc, eq, inArray, isNull, or } from "drizzle-orm";
import type { OnboardedProfile } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { EQUIPMENT_BY_SETUP } from "@/lib/exercises";
import { prescriptionForWeek } from "./progression";

// Plan edits the AI coach can make through tools. Every function is scoped to
// the user's own active plan and re-validates its input, because tool
// arguments come from a model and must be treated as untrusted.

const { plans, planDays, planExercises, exercises } = schema;

export type EditResult = { ok: true; summary: string } | { ok: false; error: string };

function equipmentFilter(profile: OnboardedProfile) {
  const allowed = EQUIPMENT_BY_SETUP[profile.equipmentSetup];
  if (allowed === "all") return undefined;
  return or(
    inArray(
      exercises.equipment,
      allowed.filter((e): e is string => e !== null),
    ),
    isNull(exercises.equipment),
  );
}

/** Exercises for a muscle that the user can do with their equipment; easier and compound moves first. */
export async function findExercises(profile: OnboardedProfile, muscle: string, limit = 15) {
  const rows = await db
    .select({
      id: exercises.id,
      name: exercises.name,
      nameVi: exercises.nameVi,
      equipment: exercises.equipment,
      level: exercises.level,
      mechanic: exercises.mechanic,
    })
    .from(exercises)
    .where(
      and(
        arrayContains(exercises.primaryMuscles, [muscle]),
        inArray(exercises.category, ["strength", "plyometrics"]),
        equipmentFilter(profile),
      ),
    )
    .orderBy(asc(exercises.id));

  const levelRank = { beginner: 0, intermediate: 1, advanced: 2 };
  return rows
    .sort(
      (a, b) =>
        Number(b.mechanic === "compound") - Number(a.mechanic === "compound") ||
        levelRank[a.level] - levelRank[b.level],
    )
    .slice(0, limit)
    .map((r) => ({ id: r.id, name: r.nameVi ?? r.name, equipment: r.equipment ?? "body only", level: r.level }));
}

async function activePlanId(userId: string) {
  const [plan] = await db
    .select({ id: plans.id })
    .from(plans)
    .where(and(eq(plans.userId, userId), eq(plans.status, "active")))
    .limit(1);
  return plan?.id ?? null;
}

/** Rows for one exercise on one weekday slot (dayIndex) across every week of the active plan. */
async function slotRows(planId: string, dayIndex: number, exerciseId: string) {
  return db
    .select({
      id: planExercises.id,
      week: planDays.week,
      position: planExercises.position,
      sets: planExercises.sets,
      repsMin: planExercises.repsMin,
      repsMax: planExercises.repsMax,
      restSeconds: planExercises.restSeconds,
    })
    .from(planExercises)
    .innerJoin(planDays, eq(planDays.id, planExercises.planDayId))
    .where(and(eq(planDays.planId, planId), eq(planDays.dayIndex, dayIndex), eq(planExercises.exerciseId, exerciseId)))
    .orderBy(asc(planDays.week));
}

async function exerciseName(id: string) {
  const [row] = await db
    .select({ name: exercises.name, nameVi: exercises.nameVi, equipment: exercises.equipment })
    .from(exercises)
    .where(eq(exercises.id, id))
    .limit(1);
  return row ? { name: row.nameVi ?? row.name, equipment: row.equipment } : null;
}

/** Replaces an exercise in one session slot for all weeks, keeping sets, reps and progression. */
export async function swapExercise(
  profile: OnboardedProfile,
  input: { dayIndex: number; currentExerciseId: string; newExerciseId: string },
): Promise<EditResult> {
  const planId = await activePlanId(profile.id);
  if (!planId) return { ok: false, error: "Người dùng chưa có lịch tập." };
  if (input.currentExerciseId === input.newExerciseId) return { ok: false, error: "Hai bài giống nhau." };

  const rows = await slotRows(planId, input.dayIndex, input.currentExerciseId);
  if (rows.length === 0) {
    return { ok: false, error: `Buổi ${input.dayIndex} không có bài ${input.currentExerciseId}.` };
  }

  const [replacement] = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(and(eq(exercises.id, input.newExerciseId), equipmentFilter(profile)))
    .limit(1);
  if (!replacement) {
    return { ok: false, error: `Bài ${input.newExerciseId} không tồn tại hoặc không hợp với dụng cụ của người dùng.` };
  }

  const [from, to] = await Promise.all([exerciseName(input.currentExerciseId), exerciseName(input.newExerciseId)]);
  await db
    .update(planExercises)
    .set({ exerciseId: input.newExerciseId })
    .where(
      inArray(
        planExercises.id,
        rows.map((r) => r.id),
      ),
    );
  return { ok: true, summary: `Buổi ${input.dayIndex}: ${from?.name} → ${to?.name}` };
}

/**
 * Changes the prescription of one exercise slot. The model sees (and edits)
 * the numbers of the week the user is in, which already include progression;
 * they are converted back to a week-1 baseline and every week is recomputed
 * from it, so progression and the deload week stay intact.
 */
export async function adjustExercise(
  profile: OnboardedProfile,
  input: {
    dayIndex: number;
    exerciseId: string;
    /** The week whose numbers sets/repsMin/repsMax refer to. */
    week: number;
    sets?: number;
    repsMin?: number;
    repsMax?: number;
    restSeconds?: number;
  },
): Promise<EditResult> {
  const planId = await activePlanId(profile.id);
  if (!planId) return { ok: false, error: "Người dùng chưa có lịch tập." };

  const rows = await slotRows(planId, input.dayIndex, input.exerciseId);
  const week1 = rows.find((r) => r.week === 1) ?? rows[0];
  if (!week1) return { ok: false, error: `Buổi ${input.dayIndex} không có bài ${input.exerciseId}.` };
  const shown = rows.find((r) => r.week === input.week) ?? week1;

  // What progression added on top of the baseline in the week the model was looking at.
  const added = {
    sets: shown.sets - week1.sets,
    repsMin: shown.repsMin - week1.repsMin,
    repsMax: shown.repsMax - week1.repsMax,
  };
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const base = {
    sets: input.sets === undefined ? week1.sets : clamp(input.sets - added.sets, 1, 6),
    repsMin: input.repsMin === undefined ? week1.repsMin : clamp(input.repsMin - added.repsMin, 1, 30),
    repsMax: input.repsMax === undefined ? week1.repsMax : clamp(input.repsMax - added.repsMax, 1, 30),
  };
  if (base.repsMin > base.repsMax) [base.repsMin, base.repsMax] = [base.repsMax, base.repsMin];
  const restSeconds = input.restSeconds ?? week1.restSeconds;

  await db.transaction(async (tx) => {
    for (const row of rows) {
      await tx
        .update(planExercises)
        .set({ ...prescriptionForWeek(base, row.week, row.position), restSeconds })
        .where(eq(planExercises.id, row.id));
    }
  });

  // Report the numbers for the week the user is in, matching what the plan page shows them.
  const now = prescriptionForWeek(base, shown.week, shown.position);
  const name = (await exerciseName(input.exerciseId))?.name ?? input.exerciseId;
  const reps = now.repsMin === now.repsMax ? `${now.repsMin}` : `${now.repsMin}–${now.repsMax}`;
  return {
    ok: true,
    summary: `Buổi ${input.dayIndex}, ${name}: ${now.sets} set × ${reps} rep (tuần ${shown.week}), nghỉ ${restSeconds}s`,
  };
}
