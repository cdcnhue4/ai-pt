import "server-only";
import { sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";

/** Max AI calls per user per day, by kind. Keeps one user from draining the shared free-tier quota. */
export const DAILY_AI_LIMITS = {
  plan: 5,
  /** Coach messages sent by the user (each may trigger a few model steps for tools). */
  chat: 40,
  /** Meal plan generations (one call covers 1 or 7 days); past the limit plans fall back to rules. */
  meal: 10,
  /** "Hôm nay ăn gì?" requests the rule parser couldn't read; past the limit it uses rules only. */
  suggest: 30,
} as const;

export type AiKind = keyof typeof DAILY_AI_LIMITS;

export class QuotaExceededError extends Error {
  constructor(readonly kind: AiKind) {
    super(`Daily AI limit reached for "${kind}"`);
    this.name = "QuotaExceededError";
  }
}

/** Counts one AI call against today's limit (UTC day), throwing QuotaExceededError once it is used up. */
export async function consumeAiQuota(userId: string, kind: AiKind) {
  const [row] = await db
    .insert(schema.aiUsage)
    .values({ userId, kind, day: sql`current_date`, count: 1 })
    .onConflictDoUpdate({
      target: [schema.aiUsage.userId, schema.aiUsage.day, schema.aiUsage.kind],
      set: { count: sql`${schema.aiUsage.count} + 1` },
    })
    .returning({ count: schema.aiUsage.count });

  if (row.count > DAILY_AI_LIMITS[kind]) throw new QuotaExceededError(kind);
}
