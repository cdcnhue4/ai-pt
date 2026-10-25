import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { getProfile, requireUserId } from "@/lib/auth";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Thông tin của bạn – AI PT" };

// Server Action on this page waits for the AI to write the plan.
export const maxDuration = 120;

export default function OnboardingPage() {
  return (
    <div className="mx-auto max-w-lg">
      <Suspense fallback={<Skeleton className="h-[480px]" />}>
        <Onboarding />
      </Suspense>
    </div>
  );
}

async function Onboarding() {
  const userId = await requireUserId();
  const profile = await getProfile(userId);

  // Returning users edit their saved answers; new users start blank.
  return (
    <OnboardingForm
      isUpdate={Boolean(profile?.onboardedAt)}
      defaults={{
        displayName: profile?.displayName ?? "",
        sex: profile?.sex ?? undefined,
        birthYear: profile?.birthYear ?? undefined,
        heightCm: profile?.heightCm ?? undefined,
        weightKg: profile?.weightKg ?? undefined,
        goal: profile?.goal ?? undefined,
        experience: profile?.experience ?? undefined,
        equipmentSetup: profile?.equipmentSetup ?? undefined,
        daysPerWeek: profile?.daysPerWeek ?? 3,
        sessionMinutes: profile?.sessionMinutes ?? 60,
        injuries: profile?.injuries ?? "",
      }}
    />
  );
}
