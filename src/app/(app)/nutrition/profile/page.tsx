import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NutritionTabs } from "@/components/nutrition";
import { Alert, Card, Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { defaultActivity, defaultNutritionGoal } from "@/lib/nutrition/profile";
import { getNutritionSetup } from "@/lib/nutrition/setup";
import { SEX_LABEL } from "@/lib/profile";
import { NutritionProfileForm } from "./nutrition-profile-form";
import { TargetsForm } from "./targets-form";

export const metadata: Metadata = { title: "Cài đặt dinh dưỡng – AI PT" };

export default function NutritionProfilePage() {
  return (
    <div className="space-y-6">
      <NutritionTabs active="/nutrition/profile" />
      <Suspense fallback={<Skeleton className="h-150" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  const n = setup?.nutrition;
  const age = new Date().getFullYear() - profile.birthYear;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{setup ? "Hồ sơ dinh dưỡng" : "Thiết lập dinh dưỡng"}</h1>
        <p className="text-sm text-muted-foreground">
          Dùng thông tin sẵn có: {SEX_LABEL[profile.sex]}, {age} tuổi, {profile.heightCm} cm, {profile.weightKg.toLocaleString("vi-VN")} kg.{" "}
          <Link href="/onboarding" className="underline underline-offset-2">
            Sửa
          </Link>
        </p>
      </div>

      <NutritionProfileForm
        isNew={!setup}
        defaults={{
          goal: n?.goal ?? defaultNutritionGoal(profile.goal),
          activityLevel: n?.activityLevel ?? defaultActivity(profile.daysPerWeek),
          dailyBudgetVnd: n?.dailyBudgetVnd ?? null,
          eatingPattern: n?.eatingPattern ?? "mixed",
          mealsPerDay: n?.mealsPerDay ?? 3,
          cookingTime: n?.cookingTime ?? "quick",
          dietType: n?.dietType ?? "none",
          allergies: n?.allergies ?? [],
          allergyNotes: n?.allergyNotes ?? "",
          restrictions: n?.restrictions ?? [],
          likes: n?.likes ?? [],
          dislikes: n?.dislikes ?? [],
          healthFlags: n?.healthFlags ?? [],
        }}
      />

      {setup && (
        <Card id="targets" className="scroll-mt-20 space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Mục tiêu mỗi ngày</h2>
            <p className="text-sm text-muted-foreground">
              {n!.targetMode === "custom" ? "Bạn đang dùng mục tiêu tự đặt." : "Ước tính tự động, cập nhật khi hồ sơ hoặc cân nặng thay đổi."}
            </p>
          </div>
          {setup.calculated.warnings.map((w) => (
            <Alert key={w}>{w}</Alert>
          ))}
          {setup.calculationChanged && (
            <Alert tone="info">
              Hồ sơ của bạn đã thay đổi: ước tính mới là {setup.calculated.kcal.toLocaleString("vi-VN")} kcal. Bạn có thể dùng lại mức ước tính bên dưới.
            </Alert>
          )}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Calo", `${setup.targets.kcal.toLocaleString("vi-VN")} kcal`],
              ["Đạm", `${setup.targets.protein} g`],
              ["Tinh bột", `${setup.targets.carbs} g`],
              ["Chất béo", `${setup.targets.fat} g`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-muted p-3">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <details className="rounded-xl border border-border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Cách tính</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              {setup.calculated.explanation.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </details>
          <TargetsForm
            current={setup.targets}
            calculated={{ kcal: setup.calculated.kcal, protein: setup.calculated.protein, carbs: setup.calculated.carbs, fat: setup.calculated.fat }}
            isCustom={n!.targetMode === "custom"}
          />
        </Card>
      )}
    </div>
  );
}
