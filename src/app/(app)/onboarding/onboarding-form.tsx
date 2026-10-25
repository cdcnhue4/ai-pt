"use client";

import {
  startTransition,
  useActionState,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Alert, Button, Input, Label, Textarea, cx } from "@/components/ui";
import type { EquipmentSetup, Experience, Goal, Sex } from "@/lib/db/enums";
import {
  DAYS_PER_WEEK,
  EQUIPMENT_OPTIONS,
  EXPERIENCE_OPTIONS,
  GOAL_OPTIONS,
  SESSION_MINUTES,
  SEX_LABEL,
} from "@/lib/profile";
import { completeOnboarding, type OnboardingState } from "./actions";

type Defaults = {
  displayName: string;
  sex?: Sex;
  birthYear?: number;
  heightCm?: number;
  weightKg?: number;
  goal?: Goal;
  experience?: Experience;
  equipmentSetup?: EquipmentSetup;
  daysPerWeek: number;
  sessionMinutes: number;
  injuries: string;
};

const STEPS = ["Về bạn", "Mục tiêu", "Lịch tập", "Sức khỏe"];

export function OnboardingForm({ defaults, isUpdate }: { defaults: Defaults; isUpdate: boolean }) {
  const [step, setStep] = useState(0);
  const [state, formAction, pending] = useActionState<OnboardingState, FormData>(completeOnboarding, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const isLast = step === STEPS.length - 1;

  /** Shows the browser's message on the first invalid field of the current step. */
  function stepIsValid() {
    const fieldset = formRef.current?.querySelector<HTMLFieldSetElement>(`fieldset[data-step="${step}"]`);
    if (!fieldset) return true;
    for (const el of fieldset.elements) {
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        if (!el.checkValidity()) {
          el.reportValidity();
          return false;
        }
      }
    }
    return true;
  }

  // Submitted by hand rather than via <form action>, because React resets a
  // form after its action runs and an AI failure would wipe every answer.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stepIsValid()) return;
    if (!isLast) {
      setStep(step + 1);
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <div className="space-y-6">
      {pending && <GeneratingNotice />}

      <form ref={formRef} onSubmit={onSubmit} noValidate className={cx("space-y-6", pending && "hidden")}>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Bước {step + 1}/{STEPS.length}
            {isUpdate && " · Cập nhật thông tin sẽ tạo lịch tập mới"}
          </p>
          <div className="flex gap-1.5">
            {STEPS.map((title, i) => (
              <div key={title} className={cx("h-1.5 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />
            ))}
          </div>
          <h1 className="text-2xl font-bold">{STEPS[step]}</h1>
        </div>

        <Step index={0} current={step}>
          <Field label="Tên gọi (không bắt buộc)" htmlFor="displayName">
            <Input id="displayName" name="displayName" maxLength={50} defaultValue={defaults.displayName} />
          </Field>
          <Group label="Giới tính">
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(SEX_LABEL).map(([value, label]) => (
                <Choice key={value} name="sex" value={value} label={label} defaultChecked={defaults.sex === value} />
              ))}
            </div>
          </Group>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Năm sinh" htmlFor="birthYear">
              <Input
                id="birthYear"
                name="birthYear"
                type="number"
                inputMode="numeric"
                min={new Date().getFullYear() - 90}
                max={new Date().getFullYear() - 13}
                placeholder="1998"
                required
                defaultValue={defaults.birthYear}
              />
            </Field>
            <Field label="Cao (cm)" htmlFor="heightCm">
              <Input
                id="heightCm"
                name="heightCm"
                type="number"
                inputMode="numeric"
                min={120}
                max={230}
                placeholder="170"
                required
                defaultValue={defaults.heightCm}
              />
            </Field>
            <Field label="Nặng (kg)" htmlFor="weightKg">
              <Input
                id="weightKg"
                name="weightKg"
                type="number"
                inputMode="decimal"
                step="0.1"
                min={30}
                max={250}
                placeholder="65"
                required
                defaultValue={defaults.weightKg}
              />
            </Field>
          </div>
        </Step>

        <Step index={1} current={step}>
          <Group label="Mục tiêu chính của bạn">
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(GOAL_OPTIONS).map(([value, { label, hint }]) => (
                <Choice
                  key={value}
                  name="goal"
                  value={value}
                  label={label}
                  hint={hint}
                  defaultChecked={defaults.goal === value}
                />
              ))}
            </div>
          </Group>
          <Group label="Kinh nghiệm tập luyện">
            <div className="grid gap-2">
              {Object.entries(EXPERIENCE_OPTIONS).map(([value, { label, hint }]) => (
                <Choice
                  key={value}
                  name="experience"
                  value={value}
                  label={label}
                  hint={hint}
                  defaultChecked={defaults.experience === value}
                />
              ))}
            </div>
          </Group>
        </Step>

        <Step index={2} current={step}>
          <Group label="Bạn tập ở đâu?">
            <div className="grid gap-2">
              {Object.entries(EQUIPMENT_OPTIONS).map(([value, { label, hint }]) => (
                <Choice
                  key={value}
                  name="equipmentSetup"
                  value={value}
                  label={label}
                  hint={hint}
                  defaultChecked={defaults.equipmentSetup === value}
                />
              ))}
            </div>
          </Group>
          <Group label="Số buổi mỗi tuần">
            <div className="grid grid-cols-5 gap-2">
              {DAYS_PER_WEEK.map((n) => (
                <Choice
                  key={n}
                  name="daysPerWeek"
                  value={String(n)}
                  label={String(n)}
                  compact
                  defaultChecked={defaults.daysPerWeek === n}
                />
              ))}
            </div>
          </Group>
          <Group label="Thời lượng mỗi buổi (phút)">
            <div className="grid grid-cols-5 gap-2">
              {SESSION_MINUTES.map((n) => (
                <Choice
                  key={n}
                  name="sessionMinutes"
                  value={String(n)}
                  label={String(n)}
                  compact
                  defaultChecked={defaults.sessionMinutes === n}
                />
              ))}
            </div>
          </Group>
        </Step>

        <Step index={3} current={step}>
          <Field label="Chấn thương hoặc vấn đề sức khỏe (không bắt buộc)" htmlFor="injuries">
            <Textarea
              id="injuries"
              name="injuries"
              maxLength={500}
              placeholder="Ví dụ: đau gối trái khi squat sâu, từng bị thoát vị đĩa đệm..."
              defaultValue={defaults.injuries}
            />
          </Field>
          <label className="flex gap-3 rounded-xl bg-muted p-4 text-sm">
            <input type="checkbox" name="disclaimer" required className="mt-0.5 size-4 accent-[var(--primary)]" />
            <span>
              Tôi hiểu lịch tập do AI gợi ý <strong>không thay thế tư vấn y tế</strong>. Nếu có bệnh tim mạch, huyết áp,
              đang mang thai hoặc chấn thương nặng, tôi sẽ hỏi ý kiến bác sĩ trước khi tập.
            </span>
          </label>
          {state?.error && <Alert>{state.error}</Alert>}
        </Step>

        <div className="flex gap-3">
          {step > 0 && (
            <Button type="button" variant="secondary" onClick={() => setStep(step - 1)}>
              Quay lại
            </Button>
          )}
          <Button type="submit" className="flex-1">
            {isLast ? (state?.error ? "Thử lại" : "Tạo lịch tập") : "Tiếp tục"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Step({ index, current, children }: { index: number; current: number; children: ReactNode }) {
  // Hidden steps stay mounted so their inputs are still part of the FormData.
  return (
    <fieldset data-step={index} hidden={index !== current} className="space-y-5">
      {children}
    </fieldset>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label} className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      {children}
    </div>
  );
}

function Choice({
  name,
  value,
  label,
  hint,
  compact,
  defaultChecked,
}: {
  name: string;
  value: string;
  label: string;
  hint?: string;
  compact?: boolean;
  defaultChecked?: boolean;
}) {
  return (
    <label
      className={cx(
        "flex cursor-pointer flex-col rounded-xl border border-border bg-card transition hover:border-primary/60",
        "has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-focus-visible:ring-2 has-focus-visible:ring-primary/40",
        compact ? "items-center py-2.5 font-semibold" : "p-3",
      )}
    >
      <input type="radio" name={name} value={value} required defaultChecked={defaultChecked} className="sr-only" />
      <span className={compact ? undefined : "font-semibold"}>{label}</span>
      {hint && <span className="text-xs opacity-75">{hint}</span>}
    </label>
  );
}

function GeneratingNotice() {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card px-6 py-14 text-center">
      <div className="size-10 animate-spin rounded-full border-4 border-muted border-t-primary" />
      <div className="space-y-1">
        <p className="text-lg font-semibold">AI đang soạn lịch tập cho bạn...</p>
        <p className="text-sm text-muted-foreground">Thường mất 10–30 giây. Đừng đóng trang nhé.</p>
      </div>
    </div>
  );
}
