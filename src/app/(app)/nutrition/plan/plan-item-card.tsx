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
    <Card className={cx("space-y-3", pending && "opacity-60", item.eaten && "border-primary")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground uppercase">{item.meal}</p>
          <Link href={`/nutrition/foods/${item.foodId}`} className="text-lg font-bold hover:underline">
            {item.nameVi}
          </Link>
          <p className="text-sm text-muted-foreground">
            {servingText(item.servingLabel, item.servingQty)} · {Math.round(item.grams)} g
            {item.context === "home" && item.prepMinutes > 0 ? ` · nấu ~${item.prepMinutes} phút` : item.context === "out" ? " · mua ở quán" : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-semibold tabular-nums">{kcalText(item.kcal)}</p>
          {item.price !== null && (
            <p className="text-xs text-muted-foreground" title={item.priceNote ?? "Giá ước tính"}>
              ~{vndText(item.price)}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <MacroLine protein={item.protein} carbs={item.carbs} fat={item.fat} />
        <EstimateBadge confidence={item.confidence} />
      </div>
      {item.reason && <p className="text-sm">{item.reason}</p>}

      {item.prepSteps.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-muted-foreground">Cách làm</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            {item.prepSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </details>
      )}

      {item.eaten ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-accent px-3 py-2 text-sm text-accent-foreground">
          <span>✓ Đã ghi vào nhật ký</span>
          <button type="button" disabled={pending} onClick={() => run(() => markEatenAction(item.id, false))} className="underline underline-offset-2">
            Bỏ ghi
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {canEat && (
              <Button type="button" disabled={pending} onClick={() => run(() => markEatenAction(item.id, true))} className="h-9 px-4">
                Đã ăn
              </Button>
            )}
            <div className="flex items-center rounded-xl border border-border" role="group" aria-label="Khẩu phần">
              <button
                type="button"
                disabled={pending || item.servingQty <= 0.25}
                onClick={() => run(() => adjustPlanItemAction(item.id, item.servingQty - 0.25))}
                className="h-9 w-9 text-lg disabled:opacity-40"
                aria-label="Bớt khẩu phần"
              >
                −
              </button>
              <span className="px-1 text-sm tabular-nums">{item.servingQty.toLocaleString("vi-VN")}</span>
              <button
                type="button"
                disabled={pending || item.servingQty >= 3}
                onClick={() => run(() => adjustPlanItemAction(item.id, item.servingQty + 0.25))}
                className="h-9 w-9 text-lg disabled:opacity-40"
                aria-label="Thêm khẩu phần"
              >
                +
              </button>
            </div>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => regeneratePlanItemAction(item.id))} className="h-9 px-3">
              Đổi món khác
            </Button>
          </div>
          {item.alternatives.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="text-muted-foreground">Thay bằng:</span>
              {item.alternatives.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => replacePlanItemAction(item.id, a.id))}
                  className="rounded-full border border-border bg-card px-2.5 py-1 hover:bg-muted"
                >
                  {a.nameVi}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </Card>
  );
}
