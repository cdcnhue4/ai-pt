import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { db, schema } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";

// Data Access Layer for the signed-in user. Every page and Server Action that
// touches user data goes through these helpers instead of trusting the client.

/** The signed-in user's id, or null. Verifies the JWT rather than trusting the cookie. Deduped per request. */
export const getUserId = cache(async () => {
  // Sessions are checked against the current time, so this can never be
  // prerendered (Cache Components would otherwise flag Supabase's Date.now()).
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims.sub ?? null;
});

export async function requireUserId() {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  return userId;
}

export const getProfile = cache(async (userId: string) => {
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.id, userId)).limit(1);
  return profile ?? null;
});

export type Profile = typeof schema.profiles.$inferSelect;
export type OnboardedProfile = Profile & {
  [
    K in
      | "sex"
      | "birthYear"
      | "heightCm"
      | "weightKg"
      | "goal"
      | "experience"
      | "equipmentSetup"
      | "daysPerWeek"
      | "sessionMinutes"
  ]: NonNullable<Profile[K]>;
};

/** Signed-in user whose onboarding is complete; otherwise redirects to the step they're missing. */
export async function requireOnboardedProfile(): Promise<OnboardedProfile> {
  const userId = await requireUserId();
  const profile = await getProfile(userId);
  if (!profile?.onboardedAt) redirect("/onboarding");
  return profile as OnboardedProfile;
}
