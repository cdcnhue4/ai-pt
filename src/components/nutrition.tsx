import Link from "next/link";
import { cx } from "./ui";

// Small display pieces shared by the nutrition pages (server and client).

export const kcalText = (v: number) => `${Math.round(v).toLocaleString("vi-VN")} kcal`;
export const gramText = (v: number) => `${Math.round(v).toLocaleString("vi-VN")} g`;
export const vndText = (v: number) => `${v.toLocaleString("vi-VN")}đ`;

const fmtNum = (v: number) => Math.round(v).toLocaleString("vi-VN");

/** Progress toward a target; caps at 100% and turns amber when more than 10% over. */
function Bar({ label, actual, target, className }: { label: string; actual: number; target: number; className?: string }) {
  const pct = target > 0 ? Math.min(100, (actual / target) * 100) : 0;
  const over = actual > target * 1.1;
  return (
    <div
      className={cx("overflow-hidden rounded-full bg-muted", className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(target)}
      aria-valuenow={Math.round(actual)}
    >
      <div className={cx("h-full rounded-full", over ? "bg-warning" : "bg-primary")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** The day's headline: calories eaten vs target, with what's left as a pill. */
export function CalorieSummary({ actual, target, label = "Năng lượng hôm nay" }: { actual: number; target: number; label?: string }) {
  const left = Math.round(target - actual);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
          <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
            <span className="text-3xl font-bold tracking-tight">{fmtNum(actual)}</span>
            <span className="text-sm whitespace-nowrap text-muted-foreground">/ {fmtNum(target)} kcal</span>
          </p>
        </div>
        <span
          className={cx(
            "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums",
            left >= 0 ? "bg-accent text-accent-foreground" : "bg-warning-soft text-warning",
          )}
        >
          {left >= 0 ? `Còn ${fmtNum(left)} kcal` : `Vượt ${fmtNum(-left)} kcal`}
        </span>
      </div>
      <Bar label="Calo" actual={actual} target={target} className="h-2.5" />
    </div>
  );
}

/** One macro as a compact tile: value / target, a small bar, and "Còn" or "Vượt" in words. */
export function MacroTile({ label, actual, target }: { label: string; actual: number; target: number }) {
  const left = Math.round(target - actual);
  const over = actual > target * 1.1;
  return (
    <div className="min-w-0 rounded-xl border border-border bg-muted/50 p-2.5">
      <p className="truncate text-xs font-medium">{label}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1 tabular-nums">
        <span className="text-base font-bold">{fmtNum(actual)}</span>
        <span className="text-xs whitespace-nowrap text-muted-foreground">/ {fmtNum(target)} g</span>
      </p>
      <Bar label={label} actual={actual} target={target} className="mt-1.5 h-1.5" />
      <p className={cx("mt-1.5 text-xs tabular-nums", over ? "font-semibold text-warning" : "text-muted-foreground")}>
        {left >= 0 ? `Còn ${fmtNum(left)} g` : `Vượt ${fmtNum(-left)} g`}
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
      className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground"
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
