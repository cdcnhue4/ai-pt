import "./load-env";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { OnboardedProfile } from "../src/lib/auth";
import { db, schema } from "../src/lib/db";
import { generatePlan } from "../src/lib/plans/generate";
import { getActivePlan } from "../src/lib/plans/queries";

// Generates a plan for a throwaway profile, prints week 1, then deletes it.
// Use it to check prompt changes without clicking through onboarding:
//   npm run plan:try
//   npm run plan:try -- bodyweight beginner lose_fat 3 45

const [equipmentSetup = "gym", experience = "beginner", goal = "build_muscle", days = "4", minutes = "60"] =
  process.argv.slice(2);

async function main() {
  const [profile] = await db
    .insert(schema.profiles)
    .values({
      id: randomUUID(),
      sex: "male",
      birthYear: 1998,
      heightCm: 170,
      weightKg: 68,
      goal: goal as OnboardedProfile["goal"],
      experience: experience as OnboardedProfile["experience"],
      equipmentSetup: equipmentSetup as OnboardedProfile["equipmentSetup"],
      daysPerWeek: Number(days),
      sessionMinutes: Number(minutes),
      injuries: null,
      onboardedAt: new Date(),
    })
    .returning();

  try {
    const started = Date.now();
    await generatePlan(profile as OnboardedProfile);
    const plan = (await getActivePlan(profile.id))!;

    console.log(`\n${plan.title}  [${plan.aiModel}, ${((Date.now() - started) / 1000).toFixed(1)}s]`);
    console.log(plan.notes, "\n");
    for (const day of plan.days.filter((d) => d.week === 1)) {
      console.log(`Buổi ${day.dayIndex}: ${day.title} (${day.focus})`);
      for (const ex of day.exercises) {
        console.log(
          `  - ${ex.exercise.name}: ${ex.sets} x ${ex.repsMin}-${ex.repsMax}, nghỉ ${ex.restSeconds}s  ${ex.notes ?? ""}`,
        );
      }
    }
    const perWeek = [1, 2, 3, 4].map((w) => {
      const first = plan.days.find((d) => d.week === w)!.exercises[0];
      return `T${w}: ${first.sets}x${first.repsMin}-${first.repsMax}`;
    });
    console.log(`\nTiến độ bài đầu tiên: ${perWeek.join("  ")}`);
  } finally {
    await db.delete(schema.profiles).where(eq(schema.profiles.id, profile.id));
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
