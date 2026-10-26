"use client";

import { useActionState, type ReactNode } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, cx, Input, Label, Textarea } from "@/components/ui";
import { ALLERGEN_LABEL, ALLERGENS } from "@/lib/nutrition/food-data";
import {
  ACTIVITY_OPTIONS,
  COOKING_TIME_OPTIONS,
  DIET_OPTIONS,
  EATING_PATTERN_OPTIONS,
  HEALTH_FLAG_LABEL,
  HEALTH_FLAGS,
  MEALS_PER_DAY,
  NUTRITION_GOAL_OPTIONS,
  RESTRICTION_LABEL,
  RESTRICTIONS,
} from "@/lib/nutrition/profile";
import { saveNutritionProfile, type FormState } from "../actions";

type Defaults = {
  goal: string;
  activityLevel: string;
  dailyBudgetVnd: number | null;
  eatingPattern: string;
  mealsPerDay: number;
  cookingTime: string;
  dietType: string;
  allergies: string[];
  allergyNotes: string;
  restrictions: string[];
  likes: string[];
  dislikes: string[];
  healthFlags: string[];
};

export function NutritionProfileForm({ isNew, defaults }: { isNew: boolean; defaults: Defaults }) {
  const [state, formAction] = useActionState<FormState, FormData>(saveNutritionProfile, undefined);

  return (
    <form action={formAction} className="space-y-6">
      {isNew && <input type="hidden" name="next" value="dashboard" />}

      <Card className="space-y-5">
        <h2 className="text-lg font-semibold">Mục tiêu và vận động</h2>
        <Group label="Mục tiêu dinh dưỡng">
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(NUTRITION_GOAL_OPTIONS).map(([value, o]) => (
              <Choice key={value} name="goal" value={value} label={o.label} hint={o.hint} defaultChecked={defaults.goal === value} />
            ))}
          </div>
        </Group>
        <Group label="Mức độ vận động hằng ngày (tính cả buổi tập)">
          <div className="grid gap-2">
            {Object.entries(ACTIVITY_OPTIONS).map(([value, o]) => (
              <Choice key={value} name="activityLevel" value={value} label={o.label} hint={o.hint} defaultChecked={defaults.activityLevel === value} />
            ))}
          </div>
        </Group>
      </Card>

      <Card className="space-y-5">
        <h2 className="text-lg font-semibold">Thói quen ăn uống</h2>
        <Group label="Bạn thường ăn">
          <div className="grid gap-2 sm:grid-cols-3">
            {Object.entries(EATING_PATTERN_OPTIONS).map(([value, o]) => (
              <Choice key={value} name="eatingPattern" value={value} label={o.label} hint={o.hint} defaultChecked={defaults.eatingPattern === value} />
            ))}
          </div>
        </Group>
        <Group label="Số bữa mỗi ngày (tính cả bữa phụ)">
          <div className="grid grid-cols-4 gap-2">
            {MEALS_PER_DAY.map((n) => (
              <Choice key={n} name="mealsPerDay" value={String(n)} label={String(n)} compact defaultChecked={defaults.mealsPerDay === n} />
            ))}
          </div>
        </Group>
        <Group label="Thời gian nấu nướng mỗi bữa">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(COOKING_TIME_OPTIONS).map(([value, o]) => (
              <Choice key={value} name="cookingTime" value={value} label={o.label} compact defaultChecked={defaults.cookingTime === value} />
            ))}
          </div>
        </Group>
        <div className="space-y-1.5">
          <Label htmlFor="dailyBudgetVnd">Ngân sách ăn uống mỗi ngày (đồng, không bắt buộc)</Label>
          <Input
            id="dailyBudgetVnd"
            name="dailyBudgetVnd"
            inputMode="numeric"
            placeholder="Ví dụ: 150.000"
            defaultValue={defaults.dailyBudgetVnd ? defaults.dailyBudgetVnd.toLocaleString("vi-VN") : ""}
          />
          <p className="text-xs text-muted-foreground">Giá món chỉ là ước tính tham khảo; dùng để tránh gợi ý món quá đắt.</p>
        </div>
      </Card>

      <Card className="space-y-5">
        <h2 className="text-lg font-semibold">Dị ứng và chế độ ăn</h2>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Dị ứng thực phẩm</legend>
          <p className="text-xs text-muted-foreground">Món có thành phần này sẽ không bao giờ được gợi ý.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {ALLERGENS.map((a) => (
              <Check key={a} name="allergies" value={a} label={ALLERGEN_LABEL[a]} defaultChecked={defaults.allergies.includes(a)} />
            ))}
          </div>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="allergyNotes">Dị ứng khác (không bắt buộc)</Label>
          <Input id="allergyNotes" name="allergyNotes" placeholder="Ví dụ: kiwi, nấm" defaultValue={defaults.allergyNotes} maxLength={200} />
        </div>
        <Alert tone="info">
          Thành phần món ăn dựa trên công thức phổ biến. Quán ăn có thể dùng nguyên liệu khác (nước mắm, tôm khô, đậu phộng...). Nếu dị ứng nặng,
          luôn hỏi người bán trước khi ăn.
        </Alert>

        <Group label="Chế độ ăn">
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(DIET_OPTIONS).map(([value, o]) => (
              <Choice key={value} name="dietType" value={value} label={o.label} hint={o.hint || undefined} defaultChecked={defaults.dietType === value} />
            ))}
          </div>
        </Group>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Kiêng</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {RESTRICTIONS.map((r) => (
              <Check key={r} name="restrictions" value={r} label={RESTRICTION_LABEL[r]} defaultChecked={defaults.restrictions.includes(r)} />
            ))}
          </div>
        </fieldset>
      </Card>

      <Card className="space-y-5">
        <h2 className="text-lg font-semibold">Khẩu vị</h2>
        <div className="space-y-1.5">
          <Label htmlFor="likes">Món hoặc nguyên liệu bạn thích</Label>
          <Textarea id="likes" name="likes" placeholder="Ví dụ: phở, cơm tấm, cá, trứng" defaultValue={defaults.likes.join(", ")} className="min-h-16" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dislikes">Món hoặc nguyên liệu bạn không thích</Label>
          <Textarea id="dislikes" name="dislikes" placeholder="Ví dụ: mướp đắng, nội tạng, hành" defaultValue={defaults.dislikes.join(", ")} className="min-h-16" />
          <p className="text-xs text-muted-foreground">Ngăn cách bằng dấu phẩy. Món không thích sẽ hạn chế gợi ý; dị ứng hãy đánh dấu ở trên.</p>
        </div>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Lưu ý sức khỏe</h2>
        <p className="text-sm text-muted-foreground">
          Nếu có một trong các trường hợp dưới đây, ứng dụng chỉ đưa ra mức calo duy trì để tham khảo và khuyên bạn hỏi bác sĩ hoặc chuyên gia dinh
          dưỡng.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {HEALTH_FLAGS.map((f) => (
            <Check key={f} name="healthFlags" value={f} label={HEALTH_FLAG_LABEL[f]} defaultChecked={defaults.healthFlags.includes(f)} />
          ))}
        </div>
      </Card>

      {state?.error && <Alert>{state.error}</Alert>}
      {state?.saved && <Alert tone="info">Đã lưu hồ sơ dinh dưỡng. Mục tiêu đã được cập nhật.</Alert>}
      <SubmitButton pendingText="Đang lưu..." className="w-full">
        {isNew ? "Lưu và xem mục tiêu của tôi" : "Lưu thay đổi"}
      </SubmitButton>
    </form>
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

const choiceClass =
  "flex cursor-pointer rounded-xl border border-border bg-card transition hover:border-primary/60 has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-focus-visible:ring-2 has-focus-visible:ring-primary/40";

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
    <label className={cx(choiceClass, "flex-col", compact ? "items-center py-2.5 text-sm font-semibold" : "p-3")}>
      <input type="radio" name={name} value={value} required defaultChecked={defaultChecked} className="sr-only" />
      <span className={compact ? undefined : "font-semibold"}>{label}</span>
      {hint && <span className="text-xs opacity-75">{hint}</span>}
    </label>
  );
}

function Check({ name, value, label, defaultChecked }: { name: string; value: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className={cx(choiceClass, "items-center gap-3 p-3 text-sm")}>
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-4 accent-[var(--primary)]" />
      <span>{label}</span>
    </label>
  );
}
