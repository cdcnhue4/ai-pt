"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

export type Rest = { endsAt: number; seconds: number };

/**
 * Bottom bar counting down the rest between sets. Buzzes and beeps once when
 * time is up, then closes itself a few seconds later.
 */
export function RestTimer({
  rest,
  onAdjust,
  onDone,
  beep,
}: {
  rest: Rest;
  onAdjust: (deltaSeconds: number) => void;
  onDone: () => void;
  beep: () => void;
}) {
  // Starts at the moment rest began; the interval moves it forward.
  const [now, setNow] = useState(rest.endsAt - rest.seconds * 1000);
  const alerted = useRef(false);

  useEffect(() => {
    alerted.current = false;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    const tick = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= rest.endsAt && !alerted.current) {
        alerted.current = true;
        navigator.vibrate?.([300, 150, 300]);
        beep();
        closeTimer = setTimeout(onDone, 4000);
      }
    }, 250);
    return () => {
      clearInterval(tick);
      clearTimeout(closeTimer);
    };
  }, [rest.endsAt, beep, onDone]);

  const remaining = Math.max(0, Math.ceil((rest.endsAt - now) / 1000));
  const done = remaining === 0;
  const progress = Math.min(1, 1 - remaining / rest.seconds);

  return (
    <div
      role="timer"
      aria-live="polite"
      className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card/95 backdrop-blur sm:bottom-0 sm:pb-[env(safe-area-inset-bottom)]"
    >
      <div className="h-1 bg-muted">
        <div className="h-full bg-primary transition-[width] duration-200" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
        <div className="flex-1">
          <p className="text-xs text-muted-foreground">{done ? "Hết giờ nghỉ" : "Nghỉ giữa set"}</p>
          <p className={`text-3xl font-bold tabular-nums ${done ? "text-primary" : ""}`}>
            {done ? "Tập tiếp!" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`}
          </p>
        </div>
        {!done && (
          <>
            <TimerButton onClick={() => onAdjust(-15)}>−15s</TimerButton>
            <TimerButton onClick={() => onAdjust(15)}>+15s</TimerButton>
          </>
        )}
        <TimerButton onClick={onDone} primary>
          {done ? "Đóng" : "Bỏ qua"}
        </TimerButton>
      </div>
    </div>
  );
}

function TimerButton({ primary, ...props }: ComponentProps<"button"> & { primary?: boolean }) {
  return (
    <button
      type="button"
      className={`h-12 min-w-14 rounded-xl px-3 text-sm font-semibold ${
        primary ? "bg-primary text-primary-foreground" : "border border-border bg-background"
      }`}
      {...props}
    />
  );
}
