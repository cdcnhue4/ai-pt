"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { EstimateBadge, kcalText, MacroLine, vndText } from "@/components/nutrition";
import { Button, Card, cx } from "@/components/ui";
import { servingText } from "@/lib/nutrition/portions";
import { adjustPlanItemAction, markEatenAction, regeneratePlanItemAction, replacePlanItemAction } from "../actions";

type Item = {
  id: string;
  meal: string;
  foodId: string;
  nameVi: string;
  servingLabel: string;
  servingQty: number;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  price: number | null;
  priceNote: string | null;
  prepMinutes: number;
  context: string;
  prepSteps: string[];
  confidence: string;
  reason: string | null;
  eaten: boolean;
  alternatives: { id: string; nameVi: string }[];
};

export function PlanItemCard({ item, canEat }: { item: Item; canEat: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    start(async () => {
      const r = await action();
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <Card className={cx("space-y-3 p-4 shadow-xs", pending && "opacity-60")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={cx("text-sm font-bold", item.eaten && "text-muted-foreground")}>{item.meal}</h2>
        {item.eaten ? (
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground">✓ Đã ghi vào nhật ký</span>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => markEatenAction(item.id, false))}
              className="h-11 px-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-danger"
            >
              Bỏ ghi
            </button>
          </div>
        ) : (
          item.price !== null && (
            <span className="text-sm font-semibold tabular-nums" title={item.priceNote ?? "Giá ước tính"}>
              ~{vndText(item.price)}
            </span>
          )
        )}
      </div>

      <div className="space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/nutrition/foods/${item.foodId}`} className="text-base font-bold hover:text-primary">
            {item.nameVi}
          </Link>
          <EstimateBadge confidence={item.confidence} />
        </div>
        <p className="text-sm text-muted-foreground">
          {servingText(item.servingLabel, item.servingQty)} · {Math.round(item.grams)} g
          {item.context === "home" && item.prepMinutes > 0 ? ` · nấu ~${item.prepMinutes} phút` : item.context === "out" ? " · mua ở quán" : ""}
          {item.eaten && item.price !== null && ` · ~${vndText(item.price)}`}
        </p>
        <p className="text-sm font-medium tabular-nums">
          {kcalText(item.kcal)} <MacroLine protein={item.protein} carbs={item.carbs} fat={item.fat} className="font-normal" />
        </p>
      </div>
      {item.reason && <p className="text-sm text-muted-foreground">{item.reason}</p>}

      {item.prepSteps.length > 0 && (
        <details className="border-t border-border pt-2 text-sm">
          <summary className="flex h-11 cursor-pointer items-center font-medium hover:text-primary">Cách làm</summary>
          <ol className="list-decimal space-y-1 border-l-2 border-primary/40 pl-6 text-muted-foreground">
            {item.prepSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </details>
      )}

      {!item.eaten && (
        <>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {canEat && (
              <Button type="button" disabled={pending} onClick={() => run(() => markEatenAction(item.id, true))} className="px-4">
                Đã ăn
              </Button>
            )}
            <div className="flex h-11 items-center rounded-xl border border-border bg-muted" role="group" aria-label="Khẩu phần">
              <button
                type="button"
                disabled={pending || item.servingQty <= 0.25}
                onClick={() => run(() => adjustPlanItemAction(item.id, item.servingQty - 0.25))}
                className="h-full w-11 text-lg font-bold text-muted-foreground hover:text-foreground disabled:opacity-40"
                aria-label="Bớt khẩu phần"
              >
                −
              </button>
              <span className="min-w-8 text-center text-sm font-bold tabular-nums">{item.servingQty.toLocaleString("vi-VN")}</span>
              <button
                type="button"
                disabled={pending || item.servingQty >= 3}
                onClick={() => run(() => adjustPlanItemAction(item.id, item.servingQty + 0.25))}
                className="h-full w-11 text-lg font-bold text-muted-foreground hover:text-foreground disabled:opacity-40"
                aria-label="Thêm khẩu phần"
              >
                +
              </button>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => run(() => regeneratePlanItemAction(item.id))}
              className="ml-auto px-3 text-muted-foreground"
            >
              Đổi món khác
            </Button>
          </div>
          {item.alternatives.length > 0 && (
            <div className="space-y-1.5 text-sm">
              <p className="text-xs text-muted-foreground">Thay bằng:</p>
              <div className="flex flex-wrap gap-1.5">
                {item.alternatives.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => replacePlanItemAction(item.id, a.id))}
                    className="min-h-11 rounded-full border border-border bg-muted px-3 py-1 hover:border-primary"
                  >
                    {a.nameVi}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </Card>
  );
}
