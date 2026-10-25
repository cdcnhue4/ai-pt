import "server-only";
import { desc, eq } from "drizzle-orm";
import { dayKey } from "@/lib/dates";
import { db, schema } from "@/lib/db";

const { bodyMetrics, profiles } = schema;

/**
 * Records today's body weight (Vietnam calendar day; logging again the same day
 * corrects it) and mirrors the latest measurement into the profile, which the
 * plan prompt reads. Callers must pass the signed-in user's id.
 */
export async function saveBodyWeight(userId: string, weightKg: number) {
  const measuredOn = dayKey(new Date());
  await db
    .insert(bodyMetrics)
    .values({ userId, measuredOn, weightKg })
    .onConflictDoUpdate({ target: [bodyMetrics.userId, bodyMetrics.measuredOn], set: { weightKg } });

  const [latest] = await db
    .select({ weightKg: bodyMetrics.weightKg })
    .from(bodyMetrics)
    .where(eq(bodyMetrics.userId, userId))
    .orderBy(desc(bodyMetrics.measuredOn))
    .limit(1);
  if (latest?.weightKg) await db.update(profiles).set({ weightKg: latest.weightKg }).where(eq(profiles.id, userId));
}
