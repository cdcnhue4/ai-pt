import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ExerciseGuide } from "@/components/exercise-guide";
import { SubmitButton } from "@/components/submit-button";
import { ButtonLink, Card, Skeleton, cx } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { exerciseImageUrl, MUSCLE_LABEL } from "@/lib/exercises";
import { DELOAD_WEEK } from "@/lib/plans/progression";
import { getActivePlan, type PlanDay } from "@/lib/plans/queries";
import { getSessionsForDays } from "@/lib/workouts/queries";
import { startWorkout } from "../workout/actions";
import { RegenerateButton } from "./regenerate-button";

export const metadata: Metadata = { title: "Lịch tập – AI PT" };

// Regenerating the plan from this page waits for the AI.
export const maxDuration = 120;

export default function PlanPage({ searchParams }: PageProps<"/plan">) {
  return (
    <Suspense fallback={<PlanSkeleton />}>
      <Plan searchParams={searchParams} />
    </Suspense>
  );
}

async function Plan({ searchParams }: { searchParams: PageProps<"/plan">["searchParams"] }) {
  const profile = await requireOnboardedProfile();
  const plan = await getActivePlan(profile.id);

  if (!plan) {
    return (
      <Card className="space-y-4 text-center">
        <h1 className="text-xl font-bold">Bạn chưa có lịch tập</h1>
        <p className="text-muted-foreground">Bấm nút bên dưới để AI soạn lịch 4 tuần theo thông tin của bạn.</p>
        <RegenerateButton label="Tạo lịch tập" />
      </Card>
    );
  }

  const sessions = await getSessionsForDays(
    profile.id,
    plan.days.map((d) => d.id),
  );
  const doneDayIds = new Set(sessions.filter((s) => s.finishedAt).map((s) => s.planDayId));
  const openSession = sessions.find((s) => !s.finishedAt);
  const openDay = openSession && plan.days.find((d) => d.id === openSession.planDayId);
  // Days run in order (week, then session); the next one is the first not yet done.
  const nextDay = plan.days.find((d) => !doneDayIds.has(d.id));

  const requested = Number((await searchParams).week);
  const week =
    Number.isInteger(requested) && requested >= 1 && requested <= plan.weeks ? requested : (nextDay?.week ?? 1);
  const days = plan.days.filter((d) => d.week === week);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          Bắt đầu {new Date(plan.startDate).toLocaleDateString("vi-VN")} · {plan.weeks} tuần · Đã tập {doneDayIds.size}/
          {plan.days.length} buổi
        </p>
        <h1 className="text-2xl font-bold">{plan.title}</h1>
        {plan.notes && <p className="text-muted-foreground">{plan.notes}</p>}
      </div>

      {openSession && openDay ? (
        <Card className="flex items-center gap-4 border-primary">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">Bạn đang tập dở</p>
            <p className="font-semibold">
              Tuần {openDay.week} · Buổi {openDay.dayIndex}: {openDay.title}
            </p>
          </div>
          <ButtonLink href={`/workout/${openSession.id}`}>Tập tiếp</ButtonLink>
        </Card>
      ) : nextDay ? (
        <Card className="space-y-3 border-primary">
          <div>
            <p className="text-sm text-muted-foreground">
              Buổi tiếp theo · Tuần {nextDay.week} · Buổi {nextDay.dayIndex}
            </p>
            <p className="text-lg font-bold">{nextDay.title}</p>
            <p className="text-sm text-muted-foreground">
              {nextDay.exercises.length} bài · {nextDay.exercises.reduce((n, e) => n + e.sets, 0)} set
            </p>
          </div>
          <form action={startWorkout.bind(null, nextDay.id)}>
            <SubmitButton pendingText="Đang mở..." className="h-12 w-full text-base">
              Bắt đầu tập
            </SubmitButton>
          </form>
        </Card>
      ) : (
        <Card className="space-y-2 border-primary bg-accent text-accent-foreground">
          <p className="text-lg font-bold">🎉 Bạn đã hoàn thành cả chu kỳ {plan.weeks} tuần!</p>
          <p className="text-sm">Tạo lịch mới ở cuối trang để bắt đầu chu kỳ tiếp theo.</p>
        </Card>
      )}

      <nav className="grid grid-cols-4 gap-2" aria-label="Chọn tuần">
        {Array.from({ length: plan.weeks }, (_, i) => i + 1).map((w) => (
          <Link
            key={w}
            href={`/plan?week=${w}`}
            aria-current={w === week ? "page" : undefined}
            className={cx(
              "rounded-xl border px-2 py-2 text-center text-sm font-semibold transition",
              w === week ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted",
            )}
          >
            Tuần {w}
            {w === DELOAD_WEEK && <span className="block text-xs font-normal opacity-80">Giảm tải</span>}
          </Link>
        ))}
      </nav>

      {week === DELOAD_WEEK && (
        <p className="rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground">
          Tuần giảm tải: bớt 1 set mỗi bài để cơ thể hồi phục trước chu kỳ mới. Giữ mức tạ, đừng cố tăng.
        </p>
      )}

      <div className="space-y-4">
        {days.map((day) => (
          <DayCard key={day.id} day={day} done={doneDayIds.has(day.id)} />
        ))}
      </div>

      <Card className="space-y-3">
        <h2 className="font-semibold">Muốn đổi lịch?</h2>
        <p className="text-sm text-muted-foreground">
          Tạo lại sẽ thay lịch hiện tại bằng lịch mới. Nếu mục tiêu hoặc điều kiện tập đã thay đổi, hãy cập nhật thông
          tin trước.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <RegenerateButton label="Tạo lại lịch" variant="secondary" />
          <ButtonLink href="/onboarding" variant="ghost">
            Cập nhật thông tin
          </ButtonLink>
        </div>
      </Card>
    </div>
  );
}

function DayCard({ day, done }: { day: PlanDay; done: boolean }) {
  return (
    <Card className="space-y-4 p-0">
      <div className="flex items-start gap-3 border-b border-border px-5 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wide text-primary uppercase">
            Buổi {day.dayIndex}
            {done && (
              <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-accent-foreground normal-case">
                ✓ Đã tập
              </span>
            )}
          </p>
          <h2 className="text-lg font-bold">{day.title}</h2>
          {day.focus && <p className="text-sm text-muted-foreground">{day.focus}</p>}
        </div>
        <form action={startWorkout.bind(null, day.id)}>
          <SubmitButton variant="secondary" pendingText="..." className="h-10 px-4">
            {done ? "Tập lại" : "Bắt đầu"}
          </SubmitButton>
        </form>
      </div>

      <ol className="divide-y divide-border">
        {day.exercises.map((item, i) => (
          <li key={item.id} className="px-5 py-4">
            <div className="flex gap-4">
              {item.exercise.images[0] && (
                // Images come straight from the dataset's GitHub; next/image optimisation would burn the free quota.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={exerciseImageUrl(item.exercise.images[0])}
                  alt=""
                  loading="lazy"
                  className="size-20 shrink-0 rounded-xl bg-muted object-cover"
                />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div>
                  <p className="font-semibold">
                    <span className="mr-1.5 text-muted-foreground">{i + 1}.</span>
                    {item.exercise.nameVi ?? item.exercise.name}
                  </p>
                  {/* The English name is what people search for on YouTube. */}
                  {item.exercise.nameVi && <p className="text-xs text-muted-foreground">{item.exercise.name}</p>}
                </div>
                <p className="text-sm text-muted-foreground">
                  {item.exercise.primaryMuscles.map((m) => MUSCLE_LABEL[m] ?? m).join(", ")}
                </p>
                <p className="text-sm font-medium">
                  {item.sets} set × {item.repsMin === item.repsMax ? item.repsMin : `${item.repsMin}–${item.repsMax}`}{" "}
                  reps · nghỉ {item.restSeconds}s
                </p>
                {item.notes && <p className="text-sm text-muted-foreground italic">{item.notes}</p>}
              </div>
            </div>

            <ExerciseGuide
              images={item.exercise.images}
              instructions={item.exercise.instructionsVi ?? item.exercise.instructions}
            />
          </li>
        ))}
      </ol>
    </Card>
  );
}

function PlanSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-20" />
      <Skeleton className="h-12" />
      <Skeleton className="h-96" />
    </div>
  );
}
