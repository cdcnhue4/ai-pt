"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Alert, Button, Card } from "@/components/ui";
import { generatePlanAction, type PlanActionState } from "../actions";

export function GeneratePlanForm({ day, hasPlan }: { day: string; hasPlan: boolean }) {
  const [state, formAction] = useActionState<PlanActionState, FormData>(generatePlanAction, undefined);

  return (
    <Card className="space-y-3">
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="day" value={day} />
        <Buttons hasPlan={hasPlan} />
      </form>
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.notice && <Alert tone="info">{state.notice}</Alert>}
      <p className="text-xs text-muted-foreground">
        Món đã đánh dấu &ldquo;Đã ăn&rdquo; được giữ nguyên khi tạo lại. Muốn đổi một món, dùng nút đổi ngay trên món đó.
      </p>
    </Card>
  );
}

function Buttons({ hasPlan }: { hasPlan: boolean }) {
  const { pending, data } = useFormStatus();
  const which = data?.get("days");
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button type="submit" name="days" value="1" disabled={pending} className="flex-1" variant={hasPlan ? "secondary" : "primary"}>
        {pending && which === "1" ? "Đang soạn thực đơn..." : hasPlan ? "Tạo lại thực đơn ngày này" : "Tạo thực đơn ngày này"}
      </Button>
      <Button type="submit" name="days" value="7" disabled={pending} variant="secondary" className="flex-1">
        {pending && which === "7" ? "Đang soạn 7 ngày..." : "Tạo cho 7 ngày tới"}
      </Button>
    </div>
  );
}
