"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { EstimateBadge, kcalText, MacroLine } from "@/components/nutrition";
import { Button, cx } from "@/components/ui";
import { MEAL_TYPES, type MealType } from "@/lib/db/enums";
import { MEAL_LABEL } from "@/lib/nutrition/food-data";
import { GRAM_UNIT, servingText } from "@/lib/nutrition/portions";
import { deleteFoodLogAction, updateFoodLogAction } from "./actions";

type Entry = {
  id: string;
  foodId: string;
  foodName: string;
  meal: MealType;
  servingLabel: string;
  servingQty: number;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  confidence: string;
  fromPlan: boolean;
};

/** One diary row: tap to edit quantity or meal, or delete. Totals refresh from the server after saving. */
export function LogEntry({ entry }: { entry: Entry }) {
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState(String(entry.servingQty).replace(".", ","));
  const [meal, setMeal] = useState<MealType>(entry.meal);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    const n = Number(qty.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) {
      setError("Nhập số lượng lớn hơn 0.");
      return;
    }
    start(async () => {
      const r = await updateFoodLogAction({ id: entry.id, meal, servingLabel: entry.servingLabel, servingQty: n });
      if (r.ok) {
        setEditing(false);
        setError(null);
      } else setError(r.error);
    });
  }

  function remove() {
    start(async () => {
      const r = await deleteFoodLogAction(entry.id);
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <li className={cx("px-4 py-3", pending && "opacity-60")}>
      <button type="button" onClick={() => setEditing((v) => !v)} className="flex w-full items-start gap-3 text-left" aria-expanded={editing}>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{entry.foodName}</span>
            <EstimateBadge confidence={entry.confidence} />
            {entry.fromPlan && (
              <span className="inline-flex items-center rounded-md bg-accent px-1.5 py-0.5 text-xs font-medium text-accent-foreground">từ thực đơn</span>
            )}
          </span>
          <span className="block text-sm text-muted-foreground">
            {servingText(entry.servingLabel, entry.servingQty)}
            {entry.servingLabel !== GRAM_UNIT && ` · ${Math.round(entry.grams)} g`}
          </span>
          <MacroLine protein={entry.protein} carbs={entry.carbs} fat={entry.fat} />
        </span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{kcalText(entry.kcal)}</span>
      </button>

      {editing && (
        <div className="mt-3 space-y-3 rounded-xl bg-muted p-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1 text-sm">
              <span className="block font-medium">Số lượng ({entry.servingLabel === GRAM_UNIT ? "gam" : entry.servingLabel.replace(/^1\s+/, "")})</span>
              <input
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                inputMode="decimal"
                className="h-10 w-24 rounded-lg border border-border bg-card px-2 text-base"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="block font-medium">Bữa</span>
              <select value={meal} onChange={(e) => setMeal(e.target.value as MealType)} className="h-10 rounded-lg border border-border bg-card px-2 text-base">
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABEL[m]}
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" onClick={save} disabled={pending} className="h-10">
              Lưu
            </Button>
            <Button type="button" variant="ghost" onClick={remove} disabled={pending} className="h-10 text-danger">
              Xoá
            </Button>
          </div>
          <Link href={`/nutrition/foods/${entry.foodId}`} className="text-sm text-muted-foreground underline underline-offset-2">
            Xem thông tin dinh dưỡng của món
          </Link>
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      )}
      {!editing && error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </li>
  );
}
