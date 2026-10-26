import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { ALLERGEN_LABEL, type Allergen } from "@/lib/nutrition/food-data";
import { DIET_OPTIONS, NUTRITION_GOAL_OPTIONS } from "@/lib/nutrition/profile";
import { getNutritionSetup } from "@/lib/nutrition/setup";
import { EQUIPMENT_OPTIONS, EXPERIENCE_OPTIONS, GOAL_OPTIONS, SEX_LABEL } from "@/lib/profile";
import { signOut } from "../../(auth)/actions";

export const metadata: Metadata = { title: "Hồ sơ – AI PT" };

export default function ProfilePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  const age = new Date().getFullYear() - profile.birthYear;
  const n = setup?.nutrition;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{profile.displayName ? `Chào ${profile.displayName}` : "Hồ sơ"}</h1>

      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Thông tin tập luyện</h2>
          <Link href="/onboarding" className="text-sm font-semibold text-primary">
            Sửa
          </Link>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <Row k="Cơ thể" v={`${SEX_LABEL[profile.sex]}, ${age} tuổi, ${profile.heightCm} cm, ${profile.weightKg.toLocaleString("vi-VN")} kg`} />
          <Row k="Mục tiêu" v={GOAL_OPTIONS[profile.goal].label} />
          <Row k="Kinh nghiệm" v={EXPERIENCE_OPTIONS[profile.experience].label} />
          <Row k="Nơi tập" v={EQUIPMENT_OPTIONS[profile.equipmentSetup].label} />
          <Row k="Lịch" v={`${profile.daysPerWeek} buổi/tuần, ${profile.sessionMinutes} phút`} />
          {profile.injuries && <Row k="Lưu ý" v={profile.injuries} />}
        </dl>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Dinh dưỡng</h2>
          <Link href="/nutrition/profile" className="text-sm font-semibold text-primary">
            {n ? "Sửa" : "Thiết lập"}
          </Link>
        </div>
        {setup && n ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Row k="Mục tiêu" v={NUTRITION_GOAL_OPTIONS[n.goal].label} />
            <Row k="Mỗi ngày" v={`${setup.targets.kcal.toLocaleString("vi-VN")} kcal, ${setup.targets.protein} g đạm`} />
            <Row k="Chế độ ăn" v={DIET_OPTIONS[n.dietType].label} />
            <Row k="Dị ứng" v={n.allergies.length ? n.allergies.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a).join(", ") : "Không"} />
            {n.dailyBudgetVnd && <Row k="Ngân sách" v={`${n.dailyBudgetVnd.toLocaleString("vi-VN")}đ/ngày`} />}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Chưa thiết lập. Thiết lập để nhận mục tiêu calo, đạm và gợi ý món Việt.</p>
        )}
      </Card>

      <Card className="flex items-center justify-between gap-2">
        <span className="font-medium">Giao diện sáng / tối</span>
        <ThemeToggle />
      </Card>

      <form action={signOut}>
        <button className="w-full rounded-xl border border-border bg-card py-3 font-semibold text-danger hover:bg-muted">Đăng xuất</button>
      </form>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{k}</dt>
      <dd>{v}</dd>
    </>
  );
}
