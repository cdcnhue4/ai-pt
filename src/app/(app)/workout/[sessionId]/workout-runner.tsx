"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ExerciseGuide } from "@/components/exercise-guide";
import { Alert, Button, cx } from "@/components/ui";
import { exerciseImageUrl } from "@/lib/exercises";
import { formatSet, type PreviousSet } from "@/lib/workouts/suggest";
import { discardWorkout, finishWorkout, logSet } from "../actions";
import { RestTimer, type Rest } from "./rest-timer";

export type RunnerExercise = {
  exerciseId: string;
  name: string;
  nameEn: string | null;
  muscles: string;
  image: string | null;
  images: string[];
  instructions: string[];
  bodyweight: boolean;
  target: { sets: number; repsMin: number; repsMax: number };
  restSeconds: number;
  notes: string | null;
  previous: PreviousSet[];
  hint: string | null;
  rows: SetRow[];
};

/** Inputs are kept as strings so a half-typed "42." isn't mangled into a number. */
export type SetRow = { weight: string; reps: string; completed: boolean };

const EFFORT_OPTIONS = [
  { value: 3, label: "Nhẹ nhàng" },
  { value: 5, label: "Vừa sức" },
  { value: 7, label: "Nặng" },
  { value: 9, label: "Kiệt sức" },
];

export function WorkoutRunner({
  sessionId,
  startedAt,
  exercises: initial,
}: {
  sessionId: string;
  startedAt: number;
  exercises: RunnerExercise[];
}) {
  const [exercises, setExercises] = useState(initial);
  const [rest, setRest] = useState<Rest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [pending, startTransition] = useTransition();
  const audio = useRef<AudioContext | null>(null);

  useKeepScreenOn();

  const totalSets = exercises.reduce((n, e) => n + e.rows.length, 0);
  const doneSets = exercises.reduce((n, e) => n + e.rows.filter((r) => r.completed).length, 0);
  // The first exercise with an unticked set is highlighted as "now".
  const currentIndex = exercises.findIndex((e) => e.rows.some((r) => !r.completed));

  function save(exercise: RunnerExercise, setIndex: number, row: SetRow) {
    startTransition(async () => {
      const result = await logSet({
        sessionId,
        exerciseId: exercise.exerciseId,
        setNumber: setIndex + 1,
        reps: row.reps === "" ? null : Math.round(Number(row.reps)),
        weightKg: exercise.bodyweight || row.weight === "" ? null : Number(row.weight),
        completed: row.completed,
      });
      setError(result.error ?? null);
    });
  }

  function updateRow(exIndex: number, setIndex: number, patch: Partial<SetRow>) {
    const exercise = exercises[exIndex];
    const row = { ...exercise.rows[setIndex], ...patch };
    setExercises((all) =>
      all.map((e, i) => (i === exIndex ? { ...e, rows: e.rows.map((r, j) => (j === setIndex ? row : r)) } : e)),
    );
    return { exercise, row };
  }

  function toggleSet(exIndex: number, setIndex: number) {
    const exercise = exercises[exIndex];
    const current = exercise.rows[setIndex];

    if (!current.completed) {
      // A ticked set needs reps, and a weight unless it's a bodyweight move.
      const missing = !(Number(current.reps) > 0)
        ? "reps"
        : !exercise.bodyweight && current.weight === ""
          ? "weight"
          : null;
      if (missing) {
        document.getElementById(`${missing}-${exIndex}-${setIndex}`)?.focus();
        return;
      }
    }

    const { row } = updateRow(exIndex, setIndex, { completed: !current.completed });
    save(exercise, setIndex, row);
    unlockAudio(audio);

    const isLastSet = exIndex === exercises.length - 1 && setIndex === exercise.rows.length - 1;
    if (row.completed && !isLastSet) {
      setRest({ endsAt: Date.now() + exercise.restSeconds * 1000, seconds: exercise.restSeconds });
    }
  }

  /** Edits to a set already ticked are saved when the field loses focus. */
  function onFieldBlur(exIndex: number, setIndex: number) {
    const exercise = exercises[exIndex];
    const row = exercise.rows[setIndex];
    if (row.completed) save(exercise, setIndex, row);
  }

  function addSet(exIndex: number) {
    setExercises((all) =>
      all.map((e, i) => {
        if (i !== exIndex || e.rows.length >= 20) return e;
        const last = e.rows.at(-1);
        return { ...e, rows: [...e.rows, { weight: last?.weight ?? "", reps: last?.reps ?? "", completed: false }] };
      }),
    );
  }

  const closeRest = useCallback(() => setRest(null), []);
  const beep = useCallback(() => playBeep(audio.current), []);

  return (
    <div className={cx("space-y-4", rest && "pb-28")}>
      <WorkoutHeader startedAt={startedAt} doneSets={doneSets} totalSets={totalSets} />

      {error && <Alert>{error}</Alert>}

      {exercises.map((exercise, exIndex) => (
        <section
          key={exercise.exerciseId}
          className={cx(
            "rounded-2xl border bg-card",
            exIndex === currentIndex ? "border-primary shadow-sm" : "border-border",
          )}
        >
          <div className="flex gap-3 p-4">
            {exercise.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={exerciseImageUrl(exercise.image)}
                alt=""
                className="size-16 shrink-0 rounded-xl bg-muted object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <h2 className="leading-snug font-semibold">
                <span className="mr-1 text-muted-foreground">{exIndex + 1}.</span>
                {exercise.name}
              </h2>
              {exercise.nameEn && <p className="text-xs text-muted-foreground">{exercise.nameEn}</p>}
              <p className="mt-1 text-sm">
                Mục tiêu: {exercise.target.sets} set ×{" "}
                {exercise.target.repsMin === exercise.target.repsMax
                  ? exercise.target.repsMin
                  : `${exercise.target.repsMin}–${exercise.target.repsMax}`}{" "}
                rep · nghỉ {exercise.restSeconds}s
              </p>
              {exercise.previous.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Lần trước: {exercise.previous.map(formatSet).join(", ")}
                </p>
              )}
            </div>
          </div>

          {exercise.hint && (
            <p className="mx-4 mb-3 rounded-xl bg-accent px-3 py-2 text-sm text-accent-foreground">
              💪 {exercise.hint}
            </p>
          )}
          {exercise.notes && <p className="mx-4 mb-3 text-sm text-muted-foreground italic">{exercise.notes}</p>}

          <div className="px-4 pb-2">
            <div
              className={cx(
                "grid items-center gap-2 pb-1 text-xs font-medium text-muted-foreground",
                exercise.bodyweight ? "grid-cols-[2.5rem_1fr_3.5rem]" : "grid-cols-[2.5rem_1fr_1fr_3.5rem]",
              )}
            >
              <span>Set</span>
              {!exercise.bodyweight && <span>Kg</span>}
              <span>Rep</span>
              <span className="text-center">Xong</span>
            </div>

            {exercise.rows.map((row, setIndex) => (
              <div
                key={setIndex}
                className={cx(
                  "grid items-center gap-2 border-t border-border py-2",
                  exercise.bodyweight ? "grid-cols-[2.5rem_1fr_3.5rem]" : "grid-cols-[2.5rem_1fr_1fr_3.5rem]",
                  row.completed && "opacity-70",
                )}
              >
                <span className="text-center font-semibold text-muted-foreground">{setIndex + 1}</span>
                {!exercise.bodyweight && (
                  <NumberField
                    id={`weight-${exIndex}-${setIndex}`}
                    label={`Kg set ${setIndex + 1}`}
                    value={row.weight}
                    decimal
                    onChange={(weight) => updateRow(exIndex, setIndex, { weight })}
                    onBlur={() => onFieldBlur(exIndex, setIndex)}
                  />
                )}
                <NumberField
                  id={`reps-${exIndex}-${setIndex}`}
                  label={`Rep set ${setIndex + 1}`}
                  value={row.reps}
                  onChange={(reps) => updateRow(exIndex, setIndex, { reps })}
                  onBlur={() => onFieldBlur(exIndex, setIndex)}
                />
                <button
                  type="button"
                  onClick={() => toggleSet(exIndex, setIndex)}
                  aria-pressed={row.completed}
                  aria-label={row.completed ? `Bỏ đánh dấu set ${setIndex + 1}` : `Hoàn thành set ${setIndex + 1}`}
                  className={cx(
                    "flex h-12 items-center justify-center rounded-xl text-xl font-bold transition active:scale-95",
                    row.completed
                      ? "bg-primary text-primary-foreground"
                      : "border-2 border-border text-muted-foreground",
                  )}
                >
                  ✓
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() => addSet(exIndex)}
              className="w-full py-2 text-sm font-medium text-primary"
            >
              + Thêm set
            </button>
          </div>

          <div className="border-t border-border px-4 pb-4">
            <ExerciseGuide images={exercise.images} instructions={exercise.instructions} />
          </div>
        </section>
      ))}

      <FinishPanel
        open={finishing}
        doneSets={doneSets}
        pending={pending}
        onOpen={() => setFinishing(true)}
        onCancel={() => setFinishing(false)}
        onFinish={(effort) => startTransition(() => finishWorkout(sessionId, effort))}
        onDiscard={() => {
          if (confirm("Huỷ buổi tập này? Các set đã ghi sẽ bị xoá.")) startTransition(() => discardWorkout(sessionId));
        }}
      />

      {rest && (
        <RestTimer
          key={rest.endsAt - rest.seconds * 1000}
          rest={rest}
          beep={beep}
          onDone={closeRest}
          onAdjust={(delta) =>
            setRest((r) =>
              r
                ? { endsAt: Math.max(Date.now(), r.endsAt + delta * 1000), seconds: Math.max(1, r.seconds + delta) }
                : r,
            )
          }
        />
      )}
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  decimal,
  onChange,
  onBlur,
}: {
  id: string;
  label: string;
  value: string;
  decimal?: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  return (
    <input
      id={id}
      aria-label={label}
      type="text"
      inputMode={decimal ? "decimal" : "numeric"}
      value={value}
      // Accept "42,5" from Vietnamese keyboards and store it as "42.5".
      onChange={(e) => {
        const next = e.target.value.replace(",", ".");
        if (/^\d{0,4}(\.\d{0,2})?$/.test(next) && (decimal || !next.includes("."))) onChange(next);
      }}
      onBlur={onBlur}
      onFocus={(e) => e.target.select()}
      className="h-12 w-full rounded-xl border border-border bg-background text-center text-lg font-semibold tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
    />
  );
}

function WorkoutHeader({ startedAt, doneSets, totalSets }: { startedAt: number; doneSets: number; totalSets: number }) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 1000);
    tick();
    return () => clearInterval(id);
  }, []);

  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="sticky top-14 z-10 -mx-4 border-b border-border bg-background/95 px-4 py-3 backdrop-blur">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold tabular-nums">⏱ {clock}</span>
        <span className="text-muted-foreground">
          {doneSets}/{totalSets} set
        </span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}

function FinishPanel({
  open,
  doneSets,
  pending,
  onOpen,
  onCancel,
  onFinish,
  onDiscard,
}: {
  open: boolean;
  doneSets: number;
  pending: boolean;
  onOpen: () => void;
  onCancel: () => void;
  onFinish: (effort: number) => void;
  onDiscard: () => void;
}) {
  if (!open) {
    return (
      <div className="space-y-2 pt-2">
        <Button className="h-14 w-full text-base" onClick={onOpen}>
          Kết thúc buổi tập
        </Button>
        <button type="button" onClick={onDiscard} className="w-full py-2 text-sm text-muted-foreground">
          Huỷ buổi tập
        </button>
      </div>
    );
  }

  if (doneSets === 0) {
    return (
      <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <p className="font-semibold">Bạn chưa hoàn thành set nào.</p>
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onCancel}>
            Tập tiếp
          </Button>
          <Button variant="ghost" className="flex-1" onClick={onDiscard} disabled={pending}>
            Huỷ buổi tập
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <p className="font-semibold">Buổi tập hôm nay thế nào?</p>
      <div className="grid grid-cols-2 gap-2">
        {EFFORT_OPTIONS.map((o) => (
          <Button
            key={o.value}
            variant="secondary"
            className="h-14"
            disabled={pending}
            onClick={() => onFinish(o.value)}
          >
            {o.label}
          </Button>
        ))}
      </div>
      <button type="button" onClick={onCancel} disabled={pending} className="w-full py-2 text-sm text-muted-foreground">
        {pending ? "Đang lưu..." : "Quay lại tập tiếp"}
      </button>
    </div>
  );
}

/** Keeps the phone screen awake during the workout where the browser supports it. */
function useKeepScreenOn() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        lock = await navigator.wakeLock.request("screen");
      } catch {
        // Denied (e.g. battery saver); the workout still works.
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      lock?.release().catch(() => {});
    };
  }, []);
}

/** Browsers only allow sound after a user gesture, so the context is created on the first tick. */
function unlockAudio(ref: { current: AudioContext | null }) {
  if (!ref.current && typeof AudioContext !== "undefined") ref.current = new AudioContext();
  ref.current?.resume().catch(() => {});
}

function playBeep(ctx: AudioContext | null) {
  if (!ctx) return;
  for (const offset of [0, 0.25]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, ctx.currentTime + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + offset);
    osc.stop(ctx.currentTime + offset + 0.2);
  }
}
