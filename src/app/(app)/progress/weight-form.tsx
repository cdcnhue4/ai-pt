"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Input } from "@/components/ui";
import { logBodyWeight, type WeightState } from "./actions";

export function WeightForm({ latest }: { latest: number | null }) {
  const [state, formAction] = useActionState<WeightState, FormData>(logBodyWeight, undefined);

  return (
    <form action={formAction} className="space-y-2">
      <div className="flex gap-2">
        <label htmlFor="weightKg" className="sr-only">
          Cân nặng hôm nay (kg)
        </label>
        <Input
          id="weightKg"
          name="weightKg"
          inputMode="decimal"
          placeholder={latest ? `Hôm nay (lần trước ${latest.toLocaleString("vi-VN")} kg)` : "Cân nặng hôm nay (kg)"}
          required
          className="flex-1"
        />
        <SubmitButton pendingText="Đang lưu...">Lưu</SubmitButton>
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.saved && <p className="text-sm text-muted-foreground">Đã lưu cân nặng hôm nay.</p>}
    </form>
  );
}
