// Turns the AI's one-week template into a 4-week block with rule-based
// progressive overload, so a whole plan costs a single AI call:
//   week 1  template as designed
//   week 2  +1 rep at both ends of the range
//   week 3  +1 rep, and +1 set on the first two (compound) exercises of each day
//   week 4  deload: one set fewer, template reps, for recovery before the next block

export const PLAN_WEEKS = 4;
export const DELOAD_WEEK = 4;

type Prescription = { sets: number; repsMin: number; repsMax: number };

const MAX_REPS = 30;
const MAX_SETS = 6;

export function prescriptionForWeek(base: Prescription, week: number, position: number): Prescription {
  const bump = (reps: number, by: number) => Math.min(MAX_REPS, reps + by);

  switch (week) {
    case 2:
      return { sets: base.sets, repsMin: bump(base.repsMin, 1), repsMax: bump(base.repsMax, 1) };
    case 3:
      return {
        sets: position < 2 ? Math.min(MAX_SETS, base.sets + 1) : base.sets,
        repsMin: bump(base.repsMin, 1),
        repsMax: bump(base.repsMax, 1),
      };
    case DELOAD_WEEK:
      return { sets: Math.max(1, base.sets - 1), repsMin: base.repsMin, repsMax: base.repsMax };
    default:
      return base;
  }
}
