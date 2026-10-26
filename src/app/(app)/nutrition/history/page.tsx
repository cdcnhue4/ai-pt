import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BarChart, LineChart } from "@/components/charts";
import { kcalText, NutritionTabs } from "@/components/nutrition";
import { ButtonLink, Card, Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { addDays, dayKey, shortDate } from "@/lib/dates";
import { getDailyTotals } from "@/lib/nutrition/diary";
import { getPlanAdherence } from "@/lib/nutrition/meal-plans";
import { COMPLETE_SHARE, summarizeNutrition } from "@/lib/nutrition/progress";
import { getNutritionSetup } from "@/lib/nutrition/setup";
import { getBodyWeights } from "@/lib/progress/queries";

export const metadata: Metadata = { title: "Lịch sử dinh dưỡng – AI PT" };

export default function NutritionHistoryPage() {
  return (
    <div className="space-y-6">
      <NutritionTabs active="/nutrition/history" />
      <Suspense fallback={<Skeleton className="h-150" />}>
        <History />
      </Suspense>
    </div>
  );
}

async function History() {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  if (!setup) {
    return (
      <Card className="space-y-3 text-center">
        <p className="font-semibold">Thiết lập hồ sơ dinh dưỡng trước</p>
        <ButtonLink href="/nutrition/profile">Thiết lập</ButtonLink>
      </Card>
    );
  }

  const today = dayKey(new Date());
  const from = addDays(today, -27);
  const [totals, weights, adherence] = await Promise.all([
    getDailyTotals(profile.id, from, today),
    getBodyWeights(profile.id),
    getPlanAdherence(profile.id, from, today),
  ]);
  const s = summarizeNutrition(totals, setup.targets, weights, adherence, today);
  const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const byDay = new Map(totals.map((t) => [t.day, t]));
  const n = (v: number) => Math.round(v).toLocaleString("vi-VN");
  const recentWeights = weights.filter((w) => w.day >= addDays(today, -55));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Lịch sử dinh dưỡng</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Ngày ghi đủ (7 ngày)" value={`${s.loggedDays7}/7`} />
        <Stat label="Calo TB (7 ngày)" value={s.avg7 ? kcalText(s.avg7.kcal) : "–"} sub={`Mục tiêu ${n(setup.targets.kcal)}`} />
        <Stat label="Đạm TB (7 ngày)" value={s.avg7 ? `${n(s.avg7.protein)} g` : "–"} sub={`Mục tiêu ${setup.targets.protein} g`} />
        <Stat label="Theo thực đơn" value={s.adherence ? `${Math.round(s.adherence.pct * 100)}%` : "–"} sub={s.adherence ? `${s.adherence.days} ngày` : "Chưa đủ dữ liệu"} />
      </div>

      <Card className="space-y-2">
        <h2 className="font-semibold">Nhận xét tuần này</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {s.observations.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Nhận xét tự động từ số liệu bạn đã ghi, không phải chẩn đoán. Chỉ tính những ngày ghi được từ {Math.round(COMPLETE_SHARE * 100)}% calo mục tiêu trở lên
          {s.partialDays7 > 0 && ` (${s.partialDays7} ngày ghi chưa đủ không được tính)`}.
        </p>
      </Card>

      {totals.length > 0 ? (
        <Card className="space-y-3">
          <div>
            <h2 className="font-semibold">Calo 14 ngày qua</h2>
            <p className="text-sm text-muted-foreground">Ngày trống là ngày chưa ghi, không phải ngày không ăn.</p>
          </div>
          <BarChart
            title="Calo 14 ngày qua"
            valueHeader="Calo (kcal)"
            data={days14.map((d) => {
              const t = byDay.get(d);
              return {
                label: shortDate(d),
                value: t ? Math.round(t.kcal) : 0,
                display: t ? kcalText(t.kcal) : "chưa ghi",
                tooltip: t ? `${kcalText(t.kcal)} · đạm ${n(t.protein)} g · ${shortDate(d)}` : `${shortDate(d)}: chưa ghi`,
              };
            })}
          />
        </Card>
      ) : (
        <Card className="space-y-3 text-center">
          <p className="font-semibold">Chưa có nhật ký ăn uống</p>
          <p className="text-sm text-muted-foreground">Ghi bữa ăn vài ngày để thấy xu hướng calo và đạm.</p>
          <ButtonLink href="/nutrition/add">Ghi bữa đầu tiên</ButtonLink>
        </Card>
      )}

      <Card className="space-y-1 p-0">
        <h2 className="px-5 pt-5 pb-2 font-semibold">Theo tuần</h2>
        <ul className="divide-y divide-border text-sm">
          {s.weeks
            .slice()
            .reverse()
            .map((w) => (
              <li key={w.start} className="flex items-center gap-3 px-5 py-3">
                <span className="w-24 shrink-0 font-medium">Từ {shortDate(w.start)}</span>
                <span className="flex-1 text-muted-foreground">
                  {w.avg ? `TB ${kcalText(w.avg.kcal)} · đạm ${n(w.avg.protein)} g` : "Chưa đủ dữ liệu"}
                </span>
                <span className="shrink-0 tabular-nums">{w.loggedDays}/7 ngày</span>
              </li>
            ))}
        </ul>
      </Card>

      <Card className="space-y-3">
        <div>
          <h2 className="font-semibold">Cân nặng 8 tuần</h2>
          <p className="text-sm text-muted-foreground">
            {s.weightChange === null
              ? "Cần ít nhất 2 lần cân trong tuần này và 2 lần trong 2–4 tuần trước để so sánh xu hướng."
              : `Trung bình tuần này so với 2–4 tuần trước: ${s.weightChange > 0 ? "+" : "−"}${Math.abs(Math.round(s.weightChange * 10) / 10).toLocaleString("vi-VN")} kg.`}
          </p>
        </div>
        {recentWeights.length > 0 ? (
          <LineChart
            title="Cân nặng"
            valueHeader="Cân nặng (kg)"
            data={recentWeights.map((w) => ({
              label: shortDate(w.day),
              value: w.weightKg,
              display: `${w.weightKg.toLocaleString("vi-VN")} kg`,
              tooltip: `${w.weightKg.toLocaleString("vi-VN")} kg · ${shortDate(w.day)}`,
            }))}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Chưa có số cân.{" "}
            <Link href="/progress" className="underline underline-offset-2">
              Ghi cân nặng ở trang Tiến độ
            </Link>
          </p>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}
