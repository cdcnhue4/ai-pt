"use client";

import { useState, useTransition } from "react";
import type { MealType } from "@/lib/db/enums";
import { copyMealAction } from "./actions";

/** "Same as yesterday": copies yesterday's entries for this meal. */
export function CopyMealButton({ fromDay, toDay, meal }: { fromDay: string; toDay: string; meal: MealType }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await copyMealAction(fromDay, meal, toDay);
            setMessage(r.ok ? null : r.error);
          })
        }
        className="rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted disabled:opacity-50"
      >
        {pending ? "Đang chép..." : "Giống hôm qua"}
      </button>
      {message && <span className="text-sm text-muted-foreground">{message}</span>}
    </>
  );
}
