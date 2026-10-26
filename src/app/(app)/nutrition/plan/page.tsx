import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { kcalText, NutritionTabs, vndText } from "@/components/nutrition";
import { ButtonLink, Card, cx, Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { addDays, dayKey, shortDate } from "@/lib/dates";
import { MEAL_LABEL } from "@/lib/nutrition/food-data";
import { getFoodsByIds } from "@/lib/nutrition/foods";
import { getMealPlan, getPlannedDays } from "@/lib/nutrition/meal-plans";
import { macrosFor, sumMacros } from "@/lib/nutrition/portions";
import { getNutritionSetup } from "@/lib/nutrition/setup";
import { GeneratePlanForm } from "./generate-plan-form";
import { PlanItemCard } from "./plan-item-card";

export const metadata: Metadata = { title: "Thực đơn – AI PT" };

export default function MealPlanPage({ searchParams }: PageProps<"/nutrition/plan">) {
  return (
    <div className="space-y-6">
      <NutritionTabs active="/nutrition/plan" />
      <Suspense fallback={<Skeleton className="h-150" />}>
        <MealPlan searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

async function MealPlan({ searchParams }: { searchParams: PageProps<"/nutrition/plan">["searchParams"] }) {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  if (!setup) {
    return (
      <Card className="space-y-3 text-center">
        <p className="font-semibold">Thiết lập hồ sơ dinh dưỡng trước</p>
        <p className="text-sm text-muted-foreground">Thực đơn cần mục tiêu, ngân sách và khẩu vị của bạn.</p>
        <ButtonLink href="/nutrition/profile">Thiết lập</ButtonLink>
      </Card>
    );
  }

  const today = dayKey(new Date());
  const requested = (await searchParams).date;
  const day = typeof requested === "string" && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested >= addDays(today, -7) && requested <= addDays(today, 14) ? requested : today;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const [plan, planned] = await Promise.all([getMealPlan(profile.id, day), getPlannedDays(profile.id, today, addDays(today, 6))]);

  const altIds = [...new Set(plan?.items.flatMap((i) => i.alternatives) ?? [])];
  const altFoods = new Map((await getFoodsByIds(altIds)).map((f) => [f.id, { id: f.id, nameVi: f.nameVi }]));
  const totals = sumMacros(plan?.items.map((i) => macrosFor(i.food, i.grams)) ?? []);
  const cost = plan?.items.reduce<number | null>((n, i) => (n === null || i.food.priceVnd === null ? null : n + i.food.priceVnd * i.servingQty), 0) ?? null;
  const budget = setup.nutrition.dailyBudgetVnd;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Thực đơn</h1>

      <nav className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]" aria-label="Chọn ngày">
        <ul className="flex min-w-max gap-2">
          {week.map((d) => {
            const w = new Date(`${d}T00:00:00Z`).getUTCDay();
            return (
              <li key={d}>
                <Link
                  href={`/nutrition/plan?date=${d}`}
                  aria-current={d === day ? "page" : undefined}
                  className={cx(
                    "flex w-14 flex-col items-center rounded-xl py-2 text-sm transition",
                    d === day ? "bg-primary font-semibold text-primary-foreground" : "bg-muted hover:bg-border/60",
                  )}
                >
                  <span className="font-medium">{d === today ? "Nay" : WEEKDAY[w]}</span>
                  <span className={cx("text-xs", d !== day && "text-muted-foreground")}>{shortDate(d)}</span>
                  <span className={cx("mt-1 size-1.5 rounded-full", planned.includes(d) ? (d === day ? "bg-primary-foreground" : "bg-primary") : "bg-transparent")} aria-hidden />
                  <span className="sr-only">{planned.includes(d) ? "đã có thực đơn" : "chưa có thực đơn"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {plan && plan.items.length > 0 ? (
        <>
          <Card className="space-y-3 p-4 shadow-xs">
            <dl className="grid gap-3 sm:grid-cols-3">
              <PlanStat label="Calo theo thực đơn" actual={totals.kcal} target={setup.targets.kcal} unit="kcal" />
              <PlanStat label="Đạm theo thực đơn" actual={totals.protein} target={setup.targets.protein} unit="g" />
              <div className="rounded-xl bg-muted/60 p-3">
                <dt className="text-xs text-muted-foreground">Chi phí ước tính</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{cost !== null ? `~${vndText(Math.round(cost / 1000) * 1000)}` : "Chưa rõ"}</dd>
                <dd className={cx("text-xs", budget && cost !== null && cost > budget * 1.05 ? "font-semibold text-warning" : "text-muted-foreground")}>
                  {budget ? `Ngân sách ${vndText(budget)}` : "Chưa đặt ngân sách"}
                </dd>
              </div>
            </dl>
            {plan.notes && (
              <p className="flex items-start gap-2 border-t border-border pt-3 text-sm text-primary">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-0.5 shrink-0">
                  <path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z" />
                </svg>
                <span>{plan.notes}</span>
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {plan.source === "rules" ? "Chọn theo quy tắc từ cơ sở dữ liệu món ăn." : "AI chọn món từ cơ sở dữ liệu; calo, đạm, giá do ứng dụng tính."} Số liệu là ước tính.
            </p>
          </Card>

          <div className="space-y-4">
            {plan.items.map((item) => (
              <PlanItemCard
                key={item.id}
                canEat={day <= today}
                item={{
                  id: item.id,
                  meal: MEAL_LABEL[item.meal],
                  foodId: item.food.id,
                  nameVi: item.food.nameVi,
                  servingLabel: item.servingLabel,
                  servingQty: item.servingQty,
                  grams: item.grams,
                  ...macrosFor(item.food, item.grams),
                  price: item.food.priceVnd === null ? null : Math.round((item.food.priceVnd * item.servingQty) / 1000) * 1000,
                  priceNote: item.food.priceNote,
                  prepMinutes: item.food.prepMinutes,
                  context: item.food.context,
                  prepSteps: item.food.prepSteps ?? [],
                  confidence: item.food.confidence,
                  reason: item.reason,
                  eaten: item.eatenLogId !== null,
                  alternatives: item.alternatives.map((id) => altFoods.get(id)).filter((f): f is { id: string; nameVi: string } => Boolean(f)),
                }}
              />
            ))}
          </div>
          <p className="text-center text-sm text-muted-foreground">
            Tổng {kcalText(totals.kcal)} · Đạm {Math.round(totals.protein)}g · Tinh bột {Math.round(totals.carbs)}g · Béo {Math.round(totals.fat)}g
          </p>
        </>
      ) : (
        <Card className="space-y-2 text-center">
          <p className="font-semibold">Chưa có thực đơn cho {day === today ? "hôm nay" : shortDate(day)}</p>
          <p className="text-sm text-muted-foreground">
            Thực đơn dùng món Việt trong cơ sở dữ liệu, theo mục tiêu {setup.targets.kcal.toLocaleString("vi-VN")} kcal, {setup.targets.protein} g đạm
            {budget ? `, ngân sách ${vndText(budget)}` : ""} và khẩu vị của bạn.
          </p>
        </Card>
      )}

      <GeneratePlanForm day={day} hasPlan={Boolean(plan && plan.items.length > 0)} />
    </div>
  );
}

const n = (v: number) => Math.round(v).toLocaleString("vi-VN");

/** One plan total with its gap to the target in words, amber when more than 10% over. */
function PlanStat({ label, actual, target, unit }: { label: string; actual: number; target: number; unit: string }) {
  const diff = actual - target;
  const farOver = actual > target * 1.1;
  return (
    <div className="rounded-xl bg-muted/60 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">
        {n(actual)} / {n(target)} {unit}
      </dd>
      <dd className={cx("text-xs tabular-nums", farOver ? "font-semibold text-warning" : "text-muted-foreground")}>
        {Math.round(diff) === 0 ? "Vừa đủ mục tiêu" : diff > 0 ? `Vượt ${n(diff)} ${unit}` : `Còn ${n(-diff)} ${unit}`}
      </dd>
    </div>
  );
}
