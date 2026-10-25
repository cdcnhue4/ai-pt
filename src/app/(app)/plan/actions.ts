"use server";

import { refresh } from "next/cache";
import { requireOnboardedProfile } from "@/lib/auth";
import { generatePlan, planErrorMessage } from "@/lib/plans/generate";

export type RegenerateState = { error?: string } | undefined;

export async function regeneratePlan(): Promise<RegenerateState> {
  const profile = await requireOnboardedProfile();
  try {
    await generatePlan(profile);
  } catch (error) {
    return { error: planErrorMessage(error) };
  }
  refresh();
}
