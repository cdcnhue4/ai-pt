"use client";

import { useActionState, useTransition } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Button, Input, Label } from "@/components/ui";
import type { Targets } from "@/lib/nutrition/targets";
import { saveTargets, resetTargetsAction, type FormState } from "../actions";

/** Lets the user override the calculated targets, or go back to them. */
export function TargetsForm({ current, calculated, isCustom }: { current: Targets; calculated: Targets; isCustom: boolean }) {
  const [state, formAction] = useActionState<FormState, FormData>(saveTargets, undefined);
  const [resetting, startReset] = useTransition();

  const fields: { name: keyof Targets; label: string }[] = [
    { name: "kcal", label: "Calo (kcal)" },
    { name: "protein", label: "Đạm (g)" },
    { name: "carbs", label: "Tinh bột (g)" },
    { name: "fat", label: "Chất béo (g)" },
  ];

  return (
    <details className="rounded-xl border border-border p-3 text-sm" open={isCustom || undefined}>
      <summary className="cursor-pointer font-medium">Tự đặt mục tiêu</summary>
      <form action={formAction} className="mt-3 space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {fields.map((f) => (
            <div key={f.name} className="space-y-1">
              <Label htmlFor={`t-${f.name}`}>{f.label}</Label>
              <Input id={`t-${f.name}`} name={f.name} inputMode="numeric" defaultValue={current[f.name]} required />
              <p className="text-xs text-muted-foreground">Ước tính: {calculated[f.name].toLocaleString("vi-VN")}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Đạm × 4 + tinh bột × 4 + chất béo × 9 nên gần bằng số calo.</p>
        {state?.error && <Alert>{state.error}</Alert>}
        {state?.saved && <Alert tone="info">Đã lưu mục tiêu của bạn.</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <SubmitButton pendingText="Đang lưu...">Lưu mục tiêu</SubmitButton>
          {isCustom && (
            <Button type="button" variant="secondary" disabled={resetting} onClick={() => startReset(() => resetTargetsAction())}>
              {resetting ? "Đang đặt lại..." : "Dùng lại mức ước tính"}
            </Button>
          )}
        </div>
      </form>
    </details>
  );
}
