import "./load-env";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableColumns, notInArray, sql } from "drizzle-orm";
import { db, schema } from "../src/lib/db";
import { buildFoodRows } from "../src/lib/nutrition/dish";
import { foodSeedFile, type FoodSeed } from "../src/lib/nutrition/food-data";

// Loads every data/foods/*.json file (see data/foods/README.md), validates it,
// computes dish nutrients from recipes, and upserts the foods table. Safe to
// re-run. Foods removed from the files are reported but not deleted, because
// food logs and meal plans may still reference them.

const DIR = "data/foods";

const seeds: FoodSeed[] = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .flatMap((file) => {
    const parsed = foodSeedFile.safeParse(JSON.parse(readFileSync(join(DIR, file), "utf8")));
    if (!parsed.success) {
      console.error(`${file} is invalid:`, parsed.error.issues.slice(0, 10));
      process.exit(1);
    }
    return parsed.data;
  });

const rows = buildFoodRows(seeds);

async function main() {
  // Every column except the primary key is refreshed from the files.
  const { id: _, ...columns } = getTableColumns(schema.foods);
  const set = Object.fromEntries(Object.entries(columns).map(([key, c]) => [key, sql.raw(`excluded."${c.name}"`)]));

  const BATCH = 100;
  for (let i = 0; i < rows.length; i += BATCH) {
    await db
      .insert(schema.foods)
      .values(rows.slice(i, i + BATCH))
      .onConflictDoUpdate({ target: schema.foods.id, set });
  }

  const stale = await db
    .select({ id: schema.foods.id })
    .from(schema.foods)
    .where(
      notInArray(
        schema.foods.id,
        rows.map((r) => r.id),
      ),
    );
  const dishes = rows.filter((r) => r.kind === "dish").length;
  console.log(`Seeded ${rows.length} foods (${rows.length - dishes} ingredients, ${dishes} dishes).`);
  if (stale.length > 0) console.log(`Not in data files any more (kept): ${stale.map((s) => s.id).join(", ")}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
