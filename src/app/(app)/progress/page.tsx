import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BarChart, LineChart } from "@/components/charts";
import { compact } from "@/lib/format";
import { ButtonLink, Card, Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { shortDate } from "@/lib/dates";
import {
  getBodyWeights,
  getExerciseHistory,
  getFinishedSessions,
  getTrainedExercises,
  summarize,
} from "@/lib/progress/queries";
import { isBodyweight } from "@/lib/workouts/suggest";
import { ExercisePicker } from "./exercise-picker";
import { WeightForm } from "./weight-form";

export const metadata: Metadata = { title: "Tiến độ – AI PT" };

export default function ProgressPage({ searchParams }: PageProps<"/progress">) {
  return (
    <Suspense fallback={<ProgressSkeleton />}>
      <Progress searchParams={searchParams} />
    </Suspense>
  );
}

const kg = (v: number) => `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} kg`;

async function Progress({ searchParams }: { searchParams: PageProps<"/progress">["searchParams"] }) {
  const profile = await requireOnboardedProfile();
  const [sessions, weights, trained] = await Promise.all([
    getFinishedSessions(profile.id),
    getBodyWeights(profile.id),
    getTrainedExercises(profile.id),
  ]);
  const stats = summarize(sessions);

  const requested = (await searchParams).exercise;
  const exercise = trained.find((e) => e.id === requested) ?? trained[0];
  const history = exercise ? await getExerciseHistory(profile.id, exercise.id) : [];
  const byReps = exercise ? isBodyweight(exercise.equipment) || history.every((h) => !h.topWeight) : false;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Tiến độ</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Tuần này" value={`${stats.thisWeek}/${profile.daysPerWeek} buổi`} />
        <Stat label="Chuỗi tuần liên tiếp" value={`${stats.streak} tuần`} />
        <Stat label="Tổng số buổi" value={String(stats.total)} />
        <Stat
          label="Khối lượng 4 tuần"
          value={`${compact(stats.volumeLast)} kg`}
          delta={
            stats.volumeChange === null
              ? undefined
              : `${stats.volumeChange >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(stats.volumeChange * 100))}% so với 4 tuần trước`
          }
        />
      </div>

      {stats.total === 0 && (
        <Card className="space-y-3 text-center">
          <p className="font-semibold">Chưa có buổi tập nào</p>
          <p className="text-sm text-muted-foreground">Hoàn thành buổi tập đầu tiên để bắt đầu thấy biểu đồ tiến độ.</p>
          <ButtonLink href="/plan">Đến lịch tập</ButtonLink>
        </Card>
      )}

      {stats.total > 0 && (
        <Card className="space-y-3">
          <div>
            <h2 className="font-semibold">Khối lượng tạ mỗi tuần</h2>
            <p className="text-sm text-muted-foreground">Tổng kg × rep của các set đã hoàn thành, 12 tuần gần nhất</p>
          </div>
          <BarChart
            title="Khối lượng tạ mỗi tuần"
            valueHeader="Khối lượng (kg)"
            data={stats.weekly.map((w) => ({
              label: shortDate(w.week),
              value: w.volume,
              display: kg(w.volume),
              tooltip: `${kg(w.volume)} · tuần từ ${shortDate(w.week)}`,
            }))}
          />
        </Card>
      )}

      <Card className="space-y-3">
        <div>
          <h2 className="font-semibold">Cân nặng</h2>
          {weights.length > 1 && (
            <p className="text-sm text-muted-foreground">
              {weightChange(weights[0].weightKg, weights.at(-1)!.weightKg)} kể từ {shortDate(weights[0].day)}
            </p>
          )}
        </div>
        <WeightForm latest={weights.at(-1)?.weightKg ?? null} />
        {weights.length > 0 && (
          <LineChart
            title="Cân nặng"
            valueHeader="Cân nặng (kg)"
            data={weights.map((w) => ({
              label: shortDate(w.day),
              value: w.weightKg,
              display: kg(w.weightKg),
              tooltip: `${kg(w.weightKg)} · ${shortDate(w.day)}`,
            }))}
          />
        )}
      </Card>

      {exercise && (
        <Card className="space-y-3">
          <div>
            <h2 className="font-semibold">Tiến bộ theo bài tập</h2>
            <p className="text-sm text-muted-foreground">
              {byReps ? "Số rep cao nhất mỗi buổi" : "Mức tạ nặng nhất mỗi buổi"}
            </p>
          </div>
          <ExercisePicker options={trained} selected={exercise.id} />
          <LineChart
            key={exercise.id}
            title={`Tiến bộ: ${exercise.name}`}
            valueHeader={byReps ? "Rep" : "Kg"}
            data={history.map((h) => {
              const value = (byReps ? h.topReps : h.topWeight) ?? 0;
              const display = byReps ? `${value} rep` : kg(value);
              return { label: shortDate(h.day), value, display, tooltip: `${display} · ${shortDate(h.day)}` };
            })}
          />
        </Card>
      )}

      {sessions.length > 0 && (
        <Card className="space-y-1 p-0">
          <h2 className="px-5 pt-5 pb-2 font-semibold">Lịch sử buổi tập</h2>
          <ul className="divide-y divide-border">
            {sessions.slice(0, 20).map((s) => (
              <li key={s.id}>
                <Link href={`/workout/${s.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted">
                  <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{shortDate(s.day)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.title ?? "Buổi tập"}</span>
                    <span className="text-sm text-muted-foreground">
                      {s.sets} set · {kg(Math.round(s.volume))}
                      {s.finishedAt &&
                        ` · ${Math.max(1, Math.round((s.finishedAt.getTime() - s.startedAt.getTime()) / 60000))} phút`}
                    </span>
                  </span>
                  <span aria-hidden className="text-muted-foreground">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function weightChange(first: number, last: number) {
  const diff = Math.round((last - first) * 10) / 10;
  if (diff === 0) return "Không đổi";
  return `${diff > 0 ? "+" : "−"}${Math.abs(diff).toLocaleString("vi-VN")} kg`;
}

function Stat({ label, value, delta }: { label: string; value: string; delta?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
      {delta && <p className="mt-0.5 text-xs text-muted-foreground">{delta}</p>}
    </div>
  );
}

function ProgressSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-32" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
      <Skeleton className="h-72" />
      <Skeleton className="h-72" />
    </div>
  );
}
