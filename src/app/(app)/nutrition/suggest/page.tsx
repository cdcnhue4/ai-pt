import type { Metadata } from "next";
import { Suspense } from "react";
import { NutritionTabs } from "@/components/nutrition";
import { ButtonLink, Card, Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { getNutritionProfile } from "@/lib/nutrition/setup";
import { SuggestClient } from "./suggest-client";

export const metadata: Metadata = { title: "Hôm nay ăn gì? – AI PT" };

export default function SuggestPage() {
  return (
    <div className="space-y-6">
      <NutritionTabs active="/nutrition/suggest" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Suggest />
      </Suspense>
    </div>
  );
}

async function Suggest() {
  const profile = await requireOnboardedProfile();
  const nutrition = await getNutritionProfile(profile.id);
  if (!nutrition) {
    return (
      <Card className="space-y-3 text-center">
        <p className="font-semibold">Thiết lập hồ sơ dinh dưỡng trước</p>
        <p className="text-sm text-muted-foreground">Gợi ý cần biết mục tiêu, dị ứng và khẩu vị của bạn.</p>
        <ButtonLink href="/nutrition/profile">Thiết lập</ButtonLink>
      </Card>
    );
  }
  return <SuggestClient />;
}
