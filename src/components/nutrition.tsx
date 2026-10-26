import Link from "next/link";
import { cx } from "./ui";

// Small display pieces shared by the nutrition pages (server and client).

export const kcalText = (v: number) => `${Math.round(v).toLocaleString("vi-VN")} kcal`;
export const gramText = (v: number) => `${Math.round(v).toLocaleString("vi-VN")} g`;
export const vndText = (v: number) => `${v.toLocaleString("vi-VN")}đ`;

/** Actual vs target with what's left; the bar caps at 100% and turns amber when over by >10%. */
export function TargetBar({
  label,
  actual,
  target,
  unit,
  large,
}: {
  label: string;
  actual: number;
  target: number;
  unit: "kcal" | "g";
  large?: boolean;
}) {
  const pct = target > 0 ? Math.min(100, (actual / target) * 100) : 0;
  const over = actual > target * 1.1;
  const left = Math.round(target - actual);
  const fmt = (v: number) => Math.round(v).toLocaleString("vi-VN");
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className={cx("font-medium", large ? "text-base" : "text-sm")}>{label}</span>
        <span className={cx("tabular-nums", large ? "text-base font-semibold" : "text-sm")}>
          {fmt(actual)} / {fmt(target)} {unit}
        </span>
      </div>
      <div
        className={cx("overflow-hidden rounded-full bg-muted", large ? "h-3" : "h-2")}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.round(target)}
        aria-valuenow={Math.round(actual)}
      >
        <div className={cx("h-full rounded-full", over ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        {left >= 0 ? `Còn ${fmt(left)} ${unit}` : `Vượt ${fmt(-left)} ${unit}`}
      </p>
    </div>
  );
}

/** P · C · F line for an entry. */
export function MacroLine({ protein, carbs, fat, className }: { protein: number; carbs: number; fat: number; className?: string }) {
  return (
    <span className={cx("text-xs text-muted-foreground tabular-nums", className)}>
      Đạm {Math.round(protein)}g · Tinh bột {Math.round(carbs)}g · Béo {Math.round(fat)}g
    </span>
  );
}

/** Marks values that are not straight reference data. */
export function EstimateBadge({ confidence }: { confidence: string }) {
  if (confidence === "reference") return null;
  return (
    <span
      title={confidence === "rough_estimate" ? "Ước tính sơ bộ: nguyên liệu hoặc công thức chỉ gần đúng" : "Ước tính theo công thức: thực tế thay đổi theo quán, dầu mỡ, khẩu phần"}
      className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
    >
      {confidence === "rough_estimate" ? "ước tính sơ bộ" : "ước tính"}
    </span>
  );
}

const TABS = [
  { href: "/nutrition", label: "Hôm nay" },
  { href: "/nutrition/plan", label: "Thực đơn" },
  { href: "/nutrition/suggest", label: "Ăn gì?" },
  { href: "/nutrition/history", label: "Lịch sử" },
  { href: "/nutrition/profile", label: "Cài đặt" },
] as const;

/** Section tabs; `active` is the tab's href. Server-rendered per page, so no client JS. */
export function NutritionTabs({ active }: { active: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Dinh dưỡng" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul className="flex min-w-max gap-1 rounded-xl bg-muted p-1 text-sm">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.href === active ? "page" : undefined}
              className={cx(
                "block rounded-lg px-3 py-1.5 font-medium transition",
                t.href === active ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
