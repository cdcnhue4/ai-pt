import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildFoodRows } from "./dish";
import { foodSeedFile } from "./food-data";
import { isAllowed } from "./restrictions";

// Checks the curated files in data/foods the same way the seed script does,
// so a broken edit fails `npm test` before it reaches the database.

const DIR = "data/foods";
const seeds = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .flatMap((f) => foodSeedFile.parse(JSON.parse(readFileSync(join(DIR, f), "utf8"))));
const rows = buildFoodRows(seeds);

describe("data/foods", () => {
  it("validates and builds without errors", () => {
    assert.ok(rows.length > 50, `only ${rows.length} foods`);
  });

  it("every ingredient cites a source and every dish has assumptions", () => {
    for (const s of seeds) {
      if (s.kind === "ingredient") assert.ok(s.source.ref, s.id);
      else assert.ok(s.assumptions, `${s.id} has no assumptions`);
    }
  });

  it("dishes are labelled as estimates, never as reference values", () => {
    for (const r of rows.filter((r) => r.kind === "dish")) assert.notEqual(r.confidence, "reference", r.id);
  });

  it("portion sizes give plausible calories", () => {
    for (const r of rows) {
      const kcal = (r.kcal * r.servings[0].grams) / 100;
      assert.ok(kcal >= 0 && kcal < 1500, `${r.id}: ${Math.round(kcal)} kcal per ${r.servings[0].label}`);
      // Energy should roughly match 4/4/9 from the macros. Skipped for vegetables and other
      // low-energy foods, where USDA's food-specific Atwater factors and fiber dominate.
      const fromMacros = r.protein * 4 + r.carbs * 4 + r.fat * 9;
      if (r.kcal >= 60) assert.ok(Math.abs(fromMacros - r.kcal) / r.kcal < 0.25, `${r.id}: ${r.kcal} kcal vs ${Math.round(fromMacros)} from macros`);
    }
  });

  it("dishes made with fish sauce carry the fish allergen and aren't vegetarian", () => {
    const rules = { allergies: [], allergyNotes: null, dietType: "vegetarian" as const, restrictions: [], dislikes: [] };
    for (const r of rows.filter((r) => r.ingredientIds.includes("fish-sauce"))) {
      assert.ok(r.allergens.includes("fish"), r.id);
      assert.equal(isAllowed(r, rules), false, r.id);
    }
  });

  it("serving labels start with a single unit so quantities read naturally", () => {
    for (const r of rows) for (const s of r.servings) assert.match(s.label, /^1 \S/, `${r.id}: "${s.label}"`);
  });
});
