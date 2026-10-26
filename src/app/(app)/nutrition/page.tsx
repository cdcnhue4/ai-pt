import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalorieSummary, EstimateBadge, kcalText, MacroLine, MacroTile, NutritionTabs } from "@/components/nutrition";
import { ButtonLink, Card, cx, Skeleton } from "@/components/ui";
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
    <div className="space-y-5">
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

const icon = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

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
    <div className="space-y-5">
      <nav aria-label="Chọn ngày" className="flex items-center justify-between rounded-xl border border-border bg-muted p-1">
        <Link
          href={`/nutrition?date=${addDays(day, -1)}`}
          className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground"
          aria-label="Ngày trước"
        >
          <svg {...icon}>
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <h1 className="flex items-center gap-2 text-base font-semibold">
          <svg {...icon} className="text-primary">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          {dayLabel(day, today)}
        </h1>
        {isToday ? (
          <span className="size-11" aria-hidden />
        ) : (
          <Link
            href={`/nutrition?date=${addDays(day, 1)}`}
            className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground"
            aria-label="Ngày sau"
          >
            <svg {...icon}>
              <path d="m9 18 6-6-6-6" />
            </svg>
          </Link>
        )}
      </nav>

      <div className="grid gap-5 md:grid-cols-5 md:items-start">
        <div className="space-y-4 md:col-span-2">
          <Card className="space-y-4 p-4 shadow-xs">
            <CalorieSummary actual={totals.day.kcal} target={targets.kcal} />
            <div className="grid grid-cols-3 gap-2 border-t border-border pt-3 md:grid-cols-1">
              <MacroTile label="Đạm" actual={totals.day.protein} target={targets.protein} />
              <MacroTile label="Tinh bột" actual={totals.day.carbs} target={targets.carbs} />
              <MacroTile label="Chất béo" actual={totals.day.fat} target={targets.fat} />
            </div>
            <p className="text-xs text-muted-foreground">
              {logs.length === 0
                ? "Chưa ghi món nào cho ngày này. Số liệu chỉ tính từ những gì bạn ghi."
                : `Tính từ ${logs.length} món bạn đã ghi${estimated ? "; có món là ước tính" : ""}.`}{" "}
              <Link href="/nutrition/profile#targets" className="font-medium text-primary hover:underline">
                Mục tiêu {setup.nutrition.targetMode === "custom" ? "tự đặt" : "ước tính"}
              </Link>
            </p>
          </Card>

          <div className="grid grid-cols-2 gap-2">
            <ButtonLink href={`/nutrition/add${q({})}`} className="col-span-2">
              <svg {...icon}>
                <path d="M12 5v14M5 12h14" />
              </svg>
              Thêm món
            </ButtonLink>
            {isToday && (
              <ButtonLink href="/nutrition/suggest" variant="secondary" className="px-3 text-xs">
                Bữa tiếp theo ăn gì?
              </ButtonLink>
            )}
            <ButtonLink href={`/nutrition/plan?date=${day}`} variant="secondary" className={cx("px-3 text-xs", !isToday && "col-span-2")}>
              {plan ? `Thực đơn (${plan.items.length} món)` : "Lập thực đơn"}
            </ButtonLink>
          </div>
        </div>

        <div className="space-y-3 md:col-span-3">
          {meals.map((meal) => {
            const entries = logs.filter((l) => l.meal === meal);
            const t = totals.byMeal[meal];
            if (entries.length === 0) {
              return (
                <section
                  key={meal}
                  aria-label={MEAL_LABEL[meal]}
                  className="space-y-2 rounded-2xl border border-dashed border-border bg-card p-4"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-semibold">{MEAL_LABEL[meal]}</h2>
                    <span className="text-xs text-muted-foreground">Chưa có món nào.</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ButtonLink href={`/nutrition/add${q({ meal })}`} variant="secondary" className="h-11 flex-1 bg-muted px-3 text-sm whitespace-nowrap">
                      <svg {...icon} className="text-primary">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                      Thêm món
                    </ButtonLink>
                    <CopyMealButton fromDay={addDays(day, -1)} toDay={day} meal={meal} />
                  </div>
                </section>
              );
            }
            return (
              <Card key={meal} className="p-0 shadow-xs">
                <div className="flex items-baseline justify-between gap-2 border-b border-border px-4 py-3">
                  <h2 className="font-semibold">{MEAL_LABEL[meal]}</h2>
                  <span className="text-sm font-medium text-muted-foreground tabular-nums">{kcalText(t.kcal)}</span>
                </div>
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
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2">
                  <Link
                    href={`/nutrition/add${q({ meal })}`}
                    className="inline-flex h-11 items-center rounded-lg px-1 text-sm font-semibold text-primary hover:underline"
                  >
                    + Thêm vào {MEAL_LABEL[meal].toLowerCase()}
                  </Link>
                  {entries.length > 1 && <MacroLine {...t} />}
                </div>
              </Card>
            );
          })}

          {estimated && (
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <EstimateBadge confidence="recipe_estimate" />
              Món ghép (phở, cơm tấm...) được tính từ công thức phổ biến; quán thực tế có thể nhiều hoặc ít dầu, thịt, nước dùng hơn.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function SetupPrompt() {
  return (
    <Card className="mx-auto max-w-md space-y-4 border-primary/30 bg-accent/40 p-6 text-center">
      <span className="mx-auto inline-flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <svg {...icon} width={24} height={24}>
          <path d="M4 11h16a8 8 0 0 1-16 0zM8 7c0-2 2-2 2-4M12 7c0-2 2-2 2-4" />
        </svg>
      </span>
      <h1 className="text-xl font-bold">Dinh dưỡng kiểu Việt</h1>
      <p className="text-sm text-muted-foreground">
        Theo dõi năng lượng của món quen thuộc như phở, cơm tấm, bún chả, cơm nhà mà không cần cân đo kiểu phương Tây. Trả lời vài câu về mục
        tiêu, ngân sách và thói quen ăn uống để bắt đầu.
      </p>
      <ButtonLink href="/nutrition/profile">Bắt đầu</ButtonLink>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-13" />
      <div className="grid gap-5 md:grid-cols-5">
        <div className="space-y-4 md:col-span-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-24" />
        </div>
        <div className="space-y-3 md:col-span-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-24" />
        </div>
      </div>
    </div>
  );
}
