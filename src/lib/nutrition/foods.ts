import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/lib/db";
import type { PlannerFood } from "./planner";
import { normalizeVi } from "./text";

// Read access to the food database. The table is small (hundreds of rows) and
// shared by everyone, so the planner loads it whole once per request.

const { foods } = schema;

export type Food = typeof foods.$inferSelect;

export const getAllFoods = cache(async (): Promise<Food[]> => db.select().from(foods).orderBy(asc(foods.nameVi)));

export function toPlannerFood(f: Food): PlannerFood {
  return {
    id: f.id,
    kind: f.kind,
    nameVi: f.nameVi,
    aliases: f.aliases,
    searchText: f.searchText,
    allergens: f.allergens,
    animals: f.animals,
    category: f.category,
    kcal: f.kcal,
    protein: f.protein,
    carbs: f.carbs,
    fat: f.fat,
    servings: f.servings,
    mealTypes: f.mealTypes,
    context: f.context,
    prepMinutes: f.prepMinutes,
    priceVnd: f.priceVnd,
    confidence: f.confidence,
  };
}

export const getPlannerFoods = cache(async () => (await getAllFoods()).map(toPlannerFood));

export async function getFood(id: string) {
  const [row] = await db.select().from(foods).where(eq(foods.id, id)).limit(1);
  return row ?? null;
}

export async function getFoodsByIds(ids: string[]) {
  if (ids.length === 0) return [];
  return db.select().from(foods).where(inArray(foods.id, ids));
}

/**
 * Foods whose name, alias or ingredient matches every word of the query,
 * ignoring accents. Name matches rank before ingredient-only matches.
 */
export async function searchFoods(query: string, limit = 20) {
  const words = normalizeVi(query).split(" ").filter(Boolean).slice(0, 5);
  if (words.length === 0) return [];
  const phrase = words.join(" ");
  const rows = await db
    .select()
    .from(foods)
    .where(and(...words.map((w) => sql`(' ' || ${foods.searchText} || ' ') like ${`% ${w}%`}`)))
    .limit(80);

  const nameScore = (f: Food) => {
    const name = normalizeVi([f.nameVi, ...f.aliases].join(" "));
    if (name.startsWith(phrase)) return 0;
    if (name.includes(phrase)) return 1;
    if (words.every((w) => name.includes(w))) return 2;
    return 3;
  };
  return rows
    .sort((a, b) => nameScore(a) - nameScore(b) || Number(a.kind === "ingredient") - Number(b.kind === "ingredient") || a.nameVi.localeCompare(b.nameVi, "vi"))
    .slice(0, limit);
}
