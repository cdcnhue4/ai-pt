import { ButtonLink, Card } from "@/components/ui";
import { getBestWeights, type Workout } from "@/lib/workouts/queries";
import { formatSet } from "@/lib/workouts/suggest";

const EFFORT_LABEL: Record<number, string> = { 3: "Nhẹ nhàng", 5: "Vừa sức", 7: "Nặng", 9: "Kiệt sức" };

/** Read-only recap of a finished session: time, volume, personal records and every set done. */
export async function WorkoutSummary({ workout, userId }: { workout: Workout; userId: string }) {
  const { session, day, items, logs } = workout;
  const done = logs.filter((l) => l.completed);
  const exerciseIds = [...new Set(done.map((l) => l.exerciseId))];
  const bestBefore = await getBestWeights(userId, exerciseIds, session.startedAt);

  const minutes = Math.max(1, Math.round((session.finishedAt!.getTime() - session.startedAt.getTime()) / 60000));
  const volume = done.reduce((sum, l) => sum + (l.weightKg ?? 0) * (l.reps ?? 0), 0);

  const nameOf = new Map(items.map(({ exercise }) => [exercise.id, exercise.nameVi ?? exercise.name]));
  const byExercise = exerciseIds.map((id) => {
    const sets = done.filter((l) => l.exerciseId === id);
    const top = Math.max(...sets.map((s) => s.weightKg ?? 0));
    const previousBest = bestBefore.get(id);
    // Only a record if there is history to beat; the first time is just a baseline.
    const record = previousBest != null && top > previousBest ? { top, previousBest } : null;
    return { id, name: nameOf.get(id) ?? id, sets, record };
  });
  const records = byExercise.filter((e) => e.record);

  return (
    <div className="space-y-6">
      <div className="space-y-1 text-center">
        <p className="text-5xl">🎉</p>
        <h1 className="text-2xl font-bold">Hoàn thành buổi tập!</h1>
        {day && (
          <p className="text-muted-foreground">
            Tuần {day.week} · Buổi {day.dayIndex} · {day.title}
          </p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Stat label="Thời gian" value={`${minutes} phút`} />
        <Stat label="Số set" value={String(done.length)} />
        <Stat label="Tổng khối lượng" value={`${Math.round(volume).toLocaleString("vi-VN")} kg`} />
      </div>

      {session.perceivedEffort && EFFORT_LABEL[session.perceivedEffort] && (
        <p className="text-center text-sm text-muted-foreground">Cảm nhận: {EFFORT_LABEL[session.perceivedEffort]}</p>
      )}

      {records.length > 0 && (
        <Card className="space-y-2 border-primary bg-accent text-accent-foreground">
          <h2 className="font-semibold">🏆 Kỷ lục mới</h2>
          <ul className="space-y-1 text-sm">
            {records.map((e) => (
              <li key={e.id}>
                {e.name}: <strong>{e.record!.top.toLocaleString("vi-VN")}kg</strong> (trước đây{" "}
                {e.record!.previousBest.toLocaleString("vi-VN")}kg)
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="divide-y divide-border p-0">
        {byExercise.map((e) => (
          <div key={e.id} className="px-5 py-3">
            <p className="font-medium">{e.name}</p>
            <p className="text-sm text-muted-foreground">{e.sets.map(formatSet).join(" · ")}</p>
          </div>
        ))}
      </Card>

      <ButtonLink href="/plan" className="w-full">
        Về lịch tập
      </ButtonLink>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3 text-center">
      <p className="text-lg font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
