"use server";

import { redirect } from "next/navigation";
import { requireUserId, type OnboardedProfile } from "@/lib/auth";
import { saveBodyWeight } from "@/lib/body-metrics";
import { db, schema } from "@/lib/db";
import { generatePlan, planErrorMessage } from "@/lib/plans/generate";
import { onboardingSchema } from "@/lib/profile";

export type OnboardingState = { error?: string } | undefined;

export async function completeOnboarding(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  const userId = await requireUserId();

  const parsed = onboardingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { disclaimer: _, ...fields } = parsed.data;
  const values = { ...fields, onboardedAt: new Date() };
  const [profile] = await db
    .insert(schema.profiles)
    .values({ id: userId, ...values })
    .onConflictDoUpdate({ target: schema.profiles.id, set: values })
    .returning();
  // First point on the progress page's body-weight chart.
  await saveBodyWeight(userId, fields.weightKg);

  try {
    await generatePlan(profile as OnboardedProfile);
  } catch (error) {
    // The profile is saved; submitting again only retries the plan.
    return { error: planErrorMessage(error) };
  }

  redirect("/plan");
}
