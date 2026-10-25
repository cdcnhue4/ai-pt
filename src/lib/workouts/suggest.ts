// Rule-based "what should I lift today" from the last session's sets. Runs on
// every workout, so it must stay free: no AI involved.
//
// If every planned set last time reached the top of the rep range, add weight
// (or a rep, for bodyweight moves) and restart at the bottom of the range.
// Otherwise repeat last time's numbers and aim to beat them.

export type PreviousSet = { setNumber: number; reps: number | null; weightKg: number | null };
export type Target = { sets: number; repsMin: number; repsMax: number };
export type Suggestion = { weightKg: number | null; reps: number; progressed: boolean };

const BODYWEIGHT = new Set<string | null>([null, "body only"]);

export function isBodyweight(equipment: string | null) {
  return BODYWEIGHT.has(equipment);
}

/** Smallest practical jump per equipment type, in kg. */
function weightStep(equipment: string | null) {
  if (equipment === "dumbbell") return 2;
  if (equipment === "kettlebells") return 4;
  return 2.5;
}

export function didProgress(previous: PreviousSet[], target: Target) {
  return previous.length >= target.sets && previous.every((s) => (s.reps ?? 0) >= target.repsMax);
}

/** Suggested weight and reps for each set of today's exercise, or null when there is no history. */
export function suggestSets(previous: PreviousSet[], target: Target, equipment: string | null): Suggestion[] | null {
  if (previous.length === 0) return null;

  const progressed = didProgress(previous, target);
  const bodyweight = isBodyweight(equipment);
  const step = weightStep(equipment);

  return Array.from({ length: target.sets }, (_, i) => {
    // Fewer sets last time: reuse the last one we have.
    const last = previous[Math.min(i, previous.length - 1)];
    if (!progressed) return { weightKg: last.weightKg, reps: last.reps ?? target.repsMin, progressed };
    if (bodyweight || last.weightKg == null)
      return { weightKg: null, reps: (last.reps ?? target.repsMax) + 1, progressed };
    return { weightKg: last.weightKg + step, reps: target.repsMin, progressed };
  });
}

export function progressHint(equipment: string | null) {
  return isBodyweight(equipment)
    ? "Lần trước bạn làm đủ rep mọi set, hôm nay thử thêm 1 rep mỗi set."
    : `Lần trước bạn làm đủ rep mọi set, hôm nay thử tăng ${weightStep(equipment).toLocaleString("vi-VN")}kg.`;
}

/** "40kg × 10" or "12 rep" for bodyweight sets. */
export function formatSet(set: { reps: number | null; weightKg: number | null }) {
  return set.weightKg ? `${set.weightKg.toLocaleString("vi-VN")}kg × ${set.reps ?? 0}` : `${set.reps ?? 0} rep`;
}
