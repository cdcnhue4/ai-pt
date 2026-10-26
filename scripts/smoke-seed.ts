import "./load-env";
import { asc, eq } from "drizzle-orm";
import { addDays, dayKey } from "../src/lib/dates";
import { db, schema } from "../src/lib/db";
import { addFoodLog } from "../src/lib/nutrition/diary";
import { savePlan, type Template } from "../src/lib/plans/generate";
import { signInSmokeUser } from "./smoke-auth";

// Creates (first run) or resets the smoke-test account to a known state that
// exercises every page: an onboarded profile, a fixed 3-day plan (no AI call),
// three finished week-1 sessions, a finished week-2 session with heavier
// weights (personal records, progression hints), one session in progress, and
// four body-weight entries, a nutrition profile and a few food-diary entries
// (needs `npm run db:seed-foods` first). Safe to re-run; it only touches the test user.

const { profiles, planDays, planExercises, workoutSessions, setLogs, bodyMetrics } = schema;

const ex = (exerciseId: string, sets: number, repsMin: number, repsMax: number, restSeconds: number) => ({
  exerciseId,
  sets,
  repsMin,
  repsMax,
  restSeconds,
  notes: "",
});

const TEMPLATE: Template = {
  title: "[Test] Toàn thân 3 buổi",
  notes: "Dữ liệu mẫu cho kiểm thử tự động.",
  days: [
    {
      title: "Toàn thân A",
      focus: "Đùi trước, Ngực, Lưng",
      exercises: [
        ex("Barbell_Squat", 3, 8, 10, 120),
        ex("Barbell_Bench_Press_-_Medium_Grip", 3, 8, 10, 90),
        ex("Bent_Over_Barbell_Row", 3, 8, 10, 90),
        ex("Plank", 3, 30, 30, 60),
      ],
    },
    {
      title: "Toàn thân B",
      focus: "Đùi sau, Vai, Xô",
      exercises: [
        ex("Romanian_Deadlift", 3, 8, 10, 120),
        ex("Dumbbell_Shoulder_Press", 3, 8, 12, 90),
        ex("Pullups", 3, 5, 8, 90),
        ex("Lying_Leg_Curls", 3, 10, 12, 60),
      ],
    },
    {
      title: "Toàn thân C",
      focus: "Chân, Ngực, Tay",
      exercises: [
        ex("Dumbbell_Lunges", 3, 10, 12, 90),
        ex("Pushups", 3, 10, 15, 60),
        ex("Seated_Cable_Rows", 3, 10, 12, 60),
        ex("Barbell_Curl", 3, 10, 12, 60),
      ],
    },
  ],
};

/** Week-1 working weights; null for bodyweight moves. */
const BASE_KG: Record<string, number | null> = {
  Barbell_Squat: 60,
  "Barbell_Bench_Press_-_Medium_Grip": 50,
  Bent_Over_Barbell_Row: 45,
  Plank: null,
  Romanian_Deadlift: 60,
  Dumbbell_Shoulder_Press: 14,
  Pullups: null,
  Lying_Leg_Curls: 30,
  Dumbbell_Lunges: 12,
  Pushups: null,
  Seated_Cable_Rows: 40,
  Barbell_Curl: 25,
};

/** 18:00 Vietnam time on the given day, as a Date. */
const eveningOf = (day: string) => new Date(`${day}T11:00:00Z`);

async function logSession(
  userId: string,
  planDayId: string,
  day: string,
  { finished, bumpKg = 0, setsDone }: { finished: boolean; bumpKg?: number; setsDone?: number },
) {
  const startedAt = eveningOf(day);
  const [session] = await db
    .insert(workoutSessions)
    .values({
      userId,
      planDayId,
      startedAt,
      finishedAt: finished ? new Date(startedAt.getTime() + 55 * 60_000) : null,
      perceivedEffort: finished ? 7 : null,
    })
    .returning({ id: workoutSessions.id });

  const items = await db
    .select()
    .from(planExercises)
    .where(eq(planExercises.planDayId, planDayId))
    .orderBy(asc(planExercises.position));

  // Every planned set at the top of the rep range, so the next session suggests progress.
  const rows = items.flatMap((item) =>
    Array.from({ length: item.sets }, (_, i) => {
      const base = BASE_KG[item.exerciseId];
      return {
        sessionId: session.id,
        exerciseId: item.exerciseId,
        setNumber: i + 1,
        reps: item.repsMax,
        weightKg: base == null ? null : base + bumpKg,
        completed: true,
      };
    }),
  );
  await db.insert(setLogs).values(setsDone === undefined ? rows : rows.slice(0, setsDone));
  return session.id;
}

async function main() {
  const { userId } = await signInSmokeUser({ createIfMissing: true });

  // Reset wipes the account, so refuse unless it is already the test account (or brand new):
  // pointing SMOKE_TEST_* at a real account would otherwise delete that person's data.
  const [existing] = await db.select({ displayName: profiles.displayName }).from(profiles).where(eq(profiles.id, userId));
  if (existing && existing.displayName !== "Smoke Test" && process.env.SMOKE_SEED_FORCE !== "1") {
    throw new Error(
      `SMOKE_TEST_EMAIL belongs to a real account ("${existing.displayName ?? "no name"}"). ` +
        "Use a separate throwaway email; resetting would delete this account's data.",
    );
  }

  // Reset: every app table hangs off profiles with ON DELETE CASCADE.
  await db.delete(profiles).where(eq(profiles.id, userId));
  await db.insert(profiles).values({
    id: userId,
    displayName: "Smoke Test",
    sex: "male",
    birthYear: 1995,
    heightCm: 172,
    weightKg: 70.1,
    goal: "build_muscle",
    experience: "intermediate",
    equipmentSetup: "gym",
    daysPerWeek: 3,
    sessionMinutes: 60,
    onboardedAt: new Date(),
  });

  const planId = await savePlan({ id: userId, goal: "build_muscle" }, TEMPLATE, "fixture");
  const days = await db
    .select({ id: planDays.id, week: planDays.week, dayIndex: planDays.dayIndex })
    .from(planDays)
    .where(eq(planDays.planId, planId))
    .orderBy(asc(planDays.week), asc(planDays.dayIndex));
  const dayId = (week: number, dayIndex: number) => days.find((d) => d.week === week && d.dayIndex === dayIndex)!.id;

  const today = dayKey(new Date());
  await logSession(userId, dayId(1, 1), addDays(today, -12), { finished: true });
  await logSession(userId, dayId(1, 2), addDays(today, -10), { finished: true });
  await logSession(userId, dayId(1, 3), addDays(today, -8), { finished: true });
  await logSession(userId, dayId(2, 1), addDays(today, -5), { finished: true, bumpKg: 2.5 });
  await logSession(userId, dayId(2, 2), today, { finished: false, setsDone: 2 });

  await db
    .insert(bodyMetrics)
    .values(
      [71.2, 70.8, 70.5, 70.1].map((weightKg, i) => ({ userId, measuredOn: addDays(today, -7 * (3 - i)), weightKg })),
    );

  await db.insert(schema.nutritionProfiles).values({
    userId,
    goal: "gain_muscle",
    activityLevel: "moderate",
    dailyBudgetVnd: 200000,
    eatingPattern: "mixed",
    mealsPerDay: 4,
    cookingTime: "medium",
    allergies: ["shellfish"],
    dislikes: ["mướp đắng"],
  });
  for (const [day, meal, foodId] of [
    [today, "breakfast", "pho-bo"],
    [today, "lunch", "com-tam-suon"],
    [addDays(today, -1), "breakfast", "banh-mi-trung"],
  ] as const) {
    const r = await addFoodLog(userId, { day, meal, foodId, servingLabel: "1 tô", servingQty: 1 });
    // Not every dish is served by the bowl; fall back to its own default serving.
    if (!r.ok) {
      const [food] = await db.select({ servings: schema.foods.servings }).from(schema.foods).where(eq(schema.foods.id, foodId));
      if (!food) throw new Error(`Food "${foodId}" missing: run npm run db:seed-foods first`);
      await addFoodLog(userId, { day, meal, foodId, servingLabel: food.servings[0].label, servingQty: 1 });
    }
  }

  console.log(
    `Smoke-test user ${userId.slice(0, 8)} reset: plan, 4 finished + 1 open session, 4 weights, nutrition profile, 3 food logs.`,
  );
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
