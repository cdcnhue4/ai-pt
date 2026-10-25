"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Alert } from "@/components/ui";
import { regeneratePlan, type RegenerateState } from "./actions";

export function RegenerateButton({ label, variant }: { label: string; variant?: "primary" | "secondary" }) {
  const [state, formAction] = useActionState<RegenerateState>(regeneratePlan, undefined);

  return (
    <form action={formAction} className="space-y-3">
      {state?.error && <Alert>{state.error}</Alert>}
      <SubmitButton variant={variant} pendingText="AI đang soạn lịch... (10–30 giây)" className="w-full sm:w-auto">
        {label}
      </SubmitButton>
    </form>
  );
}
