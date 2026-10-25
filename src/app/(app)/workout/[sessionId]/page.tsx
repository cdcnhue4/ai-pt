import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Skeleton } from "@/components/ui";
import { requireUserId } from "@/lib/auth";
import { MUSCLE_LABEL } from "@/lib/exercises";
import { getPreviousSets, getWorkout } from "@/lib/workouts/queries";
import { didProgress, isBodyweight, progressHint, suggestSets } from "@/lib/workouts/suggest";
import { WorkoutSummary } from "./summary";
import { WorkoutRunner, type RunnerExercise, type SetRow } from "./workout-runner";

export const metadata: Metadata = { title: "Buổi tập – AI PT" };

export default function WorkoutPage({ params }: PageProps<"/workout/[sessionId]">) {
  return (
    <Suspense fallback={<WorkoutSkeleton />}>
      <Workout params={params} />
    </Suspense>
  );
}

async function Workout({ params }: { params: PageProps<"/workout/[sessionId]">["params"] }) {
  const userId = await requireUserId();
  const { sessionId } = await params;
  if (!z.uuid().safeParse(sessionId).success) notFound();

  const workout = await getWorkout(sessionId, userId);
  if (!workout) notFound();

  if (workout.session.finishedAt) return <WorkoutSummary workout={workout} userId={userId} />;

  const previous = await getPreviousSets(
    userId,
    workout.items.map((i) => i.exercise.id),
    workout.session.startedAt,
  );

  const exercises: RunnerExercise[] = workout.items.map(({ item, exercise }) => {
    const target = { sets: item.sets, repsMin: item.repsMin, repsMax: item.repsMax };
    const prev = previous.get(exercise.id) ?? [];
    const suggestions = suggestSets(prev, target, exercise.equipment);
    const logged = workout.logs.filter((l) => l.exerciseId === exercise.id);
    const setCount = Math.max(target.sets, ...logged.map((l) => l.setNumber));

    // Already-logged sets win (resuming); otherwise prefill from the suggestion so most sets are one tap.
    const rows: SetRow[] = Array.from({ length: setCount }, (_, i) => {
      const log = logged.find((l) => l.setNumber === i + 1);
      if (log)
        return { weight: log.weightKg?.toString() ?? "", reps: log.reps?.toString() ?? "", completed: log.completed };
      const s = suggestions?.[Math.min(i, suggestions.length - 1)];
      return { weight: s?.weightKg?.toString() ?? "", reps: String(s?.reps ?? target.repsMax), completed: false };
    });

    return {
      exerciseId: exercise.id,
      name: exercise.nameVi ?? exercise.name,
      nameEn: exercise.nameVi ? exercise.name : null,
      muscles: exercise.primaryMuscles.map((m) => MUSCLE_LABEL[m] ?? m).join(", "),
      image: exercise.images[0] ?? null,
      images: exercise.images,
      instructions: exercise.instructionsVi ?? exercise.instructions,
      bodyweight: isBodyweight(exercise.equipment),
      target,
      restSeconds: item.restSeconds,
      notes: item.notes,
      previous: prev,
      hint: prev.length > 0 && didProgress(prev, target) ? progressHint(exercise.equipment) : null,
      rows,
    };
  });

  return (
    <div className="space-y-4">
      {workout.day && (
        <div>
          <p className="text-sm text-muted-foreground">
            Tuần {workout.day.week} · Buổi {workout.day.dayIndex}
          </p>
          <h1 className="text-2xl font-bold">{workout.day.title}</h1>
        </div>
      )}
      <WorkoutRunner
        sessionId={workout.session.id}
        startedAt={workout.session.startedAt.getTime()}
        exercises={exercises}
      />
    </div>
  );
}

function WorkoutSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-16" />
      <Skeleton className="h-64" />
      <Skeleton className="h-64" />
    </div>
  );
}
