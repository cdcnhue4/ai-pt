import "./load-env";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db, schema } from "../src/lib/db";

// Loads data/exercises.json (free-exercise-db, public domain) into the
// exercises table. Safe to re-run: existing rows are updated, and Vietnamese
// translations already in the DB are kept.

type RawExercise = {
  id: string;
  name: string;
  force: string | null;
  level: "beginner" | "intermediate" | "expert";
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
};

const raw: RawExercise[] = JSON.parse(readFileSync("data/exercises.json", "utf8"));

const rows = raw.map((e) => ({
  id: e.id,
  name: e.name,
  level: e.level === "expert" ? ("advanced" as const) : e.level,
  category: e.category,
  equipment: e.equipment,
  force: e.force,
  mechanic: e.mechanic,
  primaryMuscles: e.primaryMuscles,
  secondaryMuscles: e.secondaryMuscles,
  instructions: e.instructions,
  images: e.images,
}));

async function main() {
  const BATCH = 200;
  for (let i = 0; i < rows.length; i += BATCH) {
    await db
      .insert(schema.exercises)
      .values(rows.slice(i, i + BATCH))
      .onConflictDoUpdate({
        target: schema.exercises.id,
        set: {
          name: sql`excluded.name`,
          level: sql`excluded.level`,
          category: sql`excluded.category`,
          equipment: sql`excluded.equipment`,
          force: sql`excluded.force`,
          mechanic: sql`excluded.mechanic`,
          primaryMuscles: sql`excluded.primary_muscles`,
          secondaryMuscles: sql`excluded.secondary_muscles`,
          instructions: sql`excluded.instructions`,
          images: sql`excluded.images`,
        },
      });
    console.log(`Seeded ${Math.min(i + BATCH, rows.length)}/${rows.length}`);
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
