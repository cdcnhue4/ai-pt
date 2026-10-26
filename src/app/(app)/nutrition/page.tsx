import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EstimateBadge, kcalText, MacroLine, NutritionTabs, TargetBar } from "@/components/nutrition";
import { ButtonLink, Card, Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { addDays, dayKey, shortDate } from "@/lib/dates";
import { MEAL_TYPES } from "@/lib/db/enums";
import { clampDay, dayTotals, getDayLogs } from "@/lib/nutrition/diary";
import { MEAL_LABEL } from "@/lib/nutrition/food-data";
import { getMealPlan } from "@/lib/nutrition/meal-plans";
import { mealSlots } from "@/lib/nutrition/planner";
import { getNutritionSetup } from "@/lib/nutrition/setup";
import { LogEntry } from "./log-entry";
import { CopyMealButton } from "./copy-meal-button";

export const metadata: Metadata = { title: "Dinh dưỡng – AI PT" };

export default function NutritionPage({ searchParams }: PageProps<"/nutrition">) {
  return (
    <div className="space-y-6">
      <NutritionTabs active="/nutrition" />
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
function dayLabel(day: string, today: string) {
  if (day === today) return "Hôm nay";
  if (day === addDays(today, -1)) return "Hôm qua";
  const w = new Date(`${day}T00:00:00Z`).getUTCDay();
  return `${WEEKDAY[w]}, ${shortDate(day)}`;
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/nutrition">["searchParams"] }) {
  const profile = await requireOnboardedProfile();
  const setup = await getNutritionSetup(profile);
  if (!setup) return <SetupPrompt />;

  const today = dayKey(new Date());
  const day = clampDay((await searchParams).date, today);
  const [logs, plan] = await Promise.all([getDayLogs(profile.id, day), getMealPlan(profile.id, day)]);
  const totals = dayTotals(logs);
  const { targets } = setup;
  const estimated = logs.some((l) => l.confidence !== "reference");

  // Show the user's usual meals, plus any other meal they logged something in.
  const slots = new Set<string>(mealSlots(setup.nutrition.mealsPerDay));
  const meals = MEAL_TYPES.filter((m) => slots.has(m) || logs.some((l) => l.meal === m));
  const isToday = day === today;
  const q = (extra: Record<string, string>) => `?${new URLSearchParams({ date: day, ...extra })}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <Link href={`/nutrition?date=${addDays(day, -1)}`} className="rounded-lg px-3 py-2 text-lg hover:bg-muted" aria-label="Ngày trước">
          ‹
        </Link>
        <h1 className="text-xl font-bold">{dayLabel(day, today)}</h1>
        {isToday ? (
          <span className="w-10" />
        ) : (
          <Link href={`/nutrition?date=${addDays(day, 1)}`} className="rounded-lg px-3 py-2 text-lg hover:bg-muted" aria-label="Ngày sau">
            ›
          </Link>
        )}
      </div>

      <Card className="space-y-4">
        <TargetBar label="Calo" actual={totals.day.kcal} target={targets.kcal} unit="kcal" large />
        <div className="grid gap-4 sm:grid-cols-3">
          <TargetBar label="Đạm" actual={totals.day.protein} target={targets.protein} unit="g" />
          <TargetBar label="Tinh bột" actual={totals.day.carbs} target={targets.carbs} unit="g" />
          <TargetBar label="Chất béo" actual={totals.day.fat} target={targets.fat} unit="g" />
        </div>
        <p className="text-xs text-muted-foreground">
          {logs.length === 0
            ? "Chưa ghi món nào cho ngày này. Số liệu chỉ tính từ những gì bạn ghi."
            : `Tính từ ${logs.length} món bạn đã ghi${estimated ? "; có món là ước tính theo công thức phổ biến" : ""}.`}{" "}
          <Link href="/nutrition/profile#targets" className="underline underline-offset-2">
            Mục tiêu {setup.nutrition.targetMode === "custom" ? "tự đặt" : "ước tính"}
          </Link>
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ButtonLink href={`/nutrition/add${q({})}`}>+ Thêm món</ButtonLink>
        {isToday && (
          <ButtonLink href="/nutrition/suggest" variant="secondary">
            Bữa tiếp theo ăn gì?
          </ButtonLink>
        )}
        <ButtonLink href={`/nutrition/plan?date=${day}`} variant="secondary">
          {plan ? `Thực đơn (${plan.items.length} món)` : "Lập thực đơn"}
        </ButtonLink>
      </div>

      <div className="space-y-4">
        {meals.map((meal) => {
          const entries = logs.filter((l) => l.meal === meal);
          const t = totals.byMeal[meal];
          return (
            <Card key={meal} className="space-y-1 p-0">
              <div className="flex items-baseline justify-between gap-2 px-5 pt-4 pb-2">
                <h2 className="font-semibold">{MEAL_LABEL[meal]}</h2>
                <span className="text-sm text-muted-foreground tabular-nums">{entries.length > 0 ? kcalText(t.kcal) : ""}</span>
              </div>
              {entries.length > 0 ? (
                <ul className="divide-y divide-border">
                  {entries.map((e) => (
                    <LogEntry
                      key={e.id}
                      entry={{
                        id: e.id,
                        foodId: e.foodId,
                        foodName: e.foodName,
                        meal: e.meal,
                        servingLabel: e.servingLabel,
                        servingQty: e.servingQty,
                        grams: e.grams,
                        kcal: e.kcal,
                        protein: e.protein,
                        carbs: e.carbs,
                        fat: e.fat,
                        confidence: e.confidence,
                        fromPlan: e.planItemId !== null,
                      }}
                    />
                  ))}
                </ul>
              ) : (
                <p className="px-5 pb-1 text-sm text-muted-foreground">Chưa có món nào.</p>
              )}
              <div className="flex flex-wrap items-center gap-2 px-5 pt-1 pb-4">
                <Link href={`/nutrition/add${q({ meal })}`} className="rounded-lg px-2 py-1.5 text-sm font-semibold text-primary hover:bg-muted">
                  + Thêm vào {MEAL_LABEL[meal].toLowerCase()}
                </Link>
                {entries.length === 0 && <CopyMealButton fromDay={addDays(day, -1)} toDay={day} meal={meal} />}
              </div>
              {entries.length > 0 && <MacroLine {...t} className="block px-5 pb-4" />}
            </Card>
          );
        })}
      </div>

      {logs.some((l) => l.confidence !== "reference") && (
        <p className="text-xs text-muted-foreground">
          <EstimateBadge confidence="recipe_estimate" /> Món ghép (phở, cơm tấm...) được tính từ công thức phổ biến; quán thực tế có thể
          nhiều hoặc ít dầu, thịt, nước dùng hơn.
        </p>
      )}
    </div>
  );
}

function SetupPrompt() {
  return (
    <Card className="space-y-4 text-center">
      <p className="text-4xl">🍜</p>
      <h1 className="text-xl font-bold">Dinh dưỡng kiểu Việt</h1>
      <p className="text-muted-foreground">
        Trả lời vài câu về mục tiêu, ngân sách và thói quen ăn uống. AI PT sẽ ước tính calo, đạm cho bạn và gợi ý món Việt quen thuộc:
        phở, cơm tấm, bún chả, cơm nhà...
      </p>
      <ButtonLink href="/nutrition/profile">Bắt đầu</ButtonLink>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="mx-auto h-8 w-40" />
      <Skeleton className="h-48" />
      <Skeleton className="h-12" />
      <Skeleton className="h-32" />
      <Skeleton className="h-32" />
    </div>
  );
}
