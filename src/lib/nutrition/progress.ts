import { addDays, weekStart } from "@/lib/dates";
import type { Targets } from "./targets";

// Nutrition history summaries. Only days the user actually logged count; days
// with too little logged (one coffee) are treated as incomplete and left out of
// averages instead of dragging them down. Observations are rule-based sentences
// built from these numbers, and the page labels them as such.

export type DayTotal = { day: string; kcal: number; protein: number; carbs: number; fat: number; entries: number };
export type WeightPoint = { day: string; weightKg: number };
export type Adherence = { day: string; planned: number; eaten: number };

/** A logged day counts as complete once it reaches 40% of the calorie target. */
export const COMPLETE_SHARE = 0.4;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function averages(days: DayTotal[]) {
  return {
    kcal: mean(days.map((d) => d.kcal)),
    protein: mean(days.map((d) => d.protein)),
    carbs: mean(days.map((d) => d.carbs)),
    fat: mean(days.map((d) => d.fat)),
  };
}

/** Average of weigh-ins in [from, to]; null with fewer than 2 points, since one reading says little. */
function weightAverage(points: WeightPoint[], from: string, to: string) {
  const inRange = points.filter((p) => p.day >= from && p.day <= to);
  return inRange.length >= 2 ? mean(inRange.map((p) => p.weightKg)) : null;
}

function buildSummary(
  totals: DayTotal[],
  targets: Targets,
  weights: WeightPoint[],
  adherence: Adherence[],
  today: string,
) {
  const complete = totals.filter((d) => d.kcal >= targets.kcal * COMPLETE_SHARE);
  const last7 = complete.filter((d) => d.day > addDays(today, -7));
  const prev = complete.filter((d) => d.day > addDays(today, -28));

  const thisWeek = weekStart(today);
  const weeks = [3, 2, 1, 0].map((i) => {
    const start = addDays(thisWeek, -7 * i);
    const end = addDays(start, 6);
    const days = complete.filter((d) => d.day >= start && d.day <= end);
    return { start, loggedDays: days.length, avg: days.length ? averages(days) : null };
  });

  // Adherence only from days that have a plan AND some logging.
  const loggedDays = new Set(totals.map((t) => t.day));
  const adherenceDays = adherence.filter((a) => a.planned > 0 && loggedDays.has(a.day) && a.day > addDays(today, -28));
  const planned = adherenceDays.reduce((n, a) => n + a.planned, 0);
  const eaten = adherenceDays.reduce((n, a) => n + a.eaten, 0);

  const recentWeight = weightAverage(weights, addDays(today, -6), today);
  const earlierWeight = weightAverage(weights, addDays(today, -27), addDays(today, -14));

  const summary = {
    loggedDays7: last7.length,
    partialDays7: totals.filter((d) => d.day > addDays(today, -7)).length - last7.length,
    loggedDays28: prev.length,
    avg7: last7.length ? averages(last7) : null,
    avg28: prev.length ? averages(prev) : null,
    weeks,
    adherence: adherenceDays.length >= 2 ? { days: adherenceDays.length, planned, eaten, pct: planned ? eaten / planned : 0 } : null,
    weightChange: recentWeight !== null && earlierWeight !== null ? recentWeight - earlierWeight : null,
    kcalSpread: last7.length >= 3 ? spread(last7.map((d) => d.kcal)) : null,
  };
  return summary;
}

export function summarizeNutrition(totals: DayTotal[], targets: Targets, weights: WeightPoint[], adherence: Adherence[], today: string) {
  const summary = buildSummary(totals, targets, weights, adherence, today);
  return { ...summary, observations: observations(summary, targets) };
}

/** Coefficient of variation: standard deviation / mean. */
function spread(xs: number[]) {
  const m = mean(xs);
  if (m === 0) return 0;
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))) / m;
}

type Summary = ReturnType<typeof buildSummary>;

function observations(s: Summary, targets: Targets): string[] {
  const out: string[] = [];
  const n = (v: number) => Math.round(v).toLocaleString("vi-VN");

  if (s.loggedDays7 === 0) {
    out.push("Chưa có ngày nào ghi đủ bữa trong 7 ngày qua, nên chưa có nhận xét.");
    return out;
  }
  if (s.loggedDays7 < 4) {
    out.push(`Bạn mới ghi đủ ${s.loggedDays7}/7 ngày. Các nhận xét dưới đây chỉ dựa trên những ngày đó, chưa đủ để kết luận cả tuần.`);
  }

  const a = s.avg7!;
  const kcalRatio = a.kcal / targets.kcal;
  if (kcalRatio > 1.15) out.push(`Calo trung bình ~${n(a.kcal)} kcal, cao hơn mục tiêu ${n(targets.kcal)} kcal khoảng ${Math.round((kcalRatio - 1) * 100)}%.`);
  else if (kcalRatio < 0.85) out.push(`Calo trung bình ~${n(a.kcal)} kcal, thấp hơn mục tiêu ${n(targets.kcal)} kcal khoảng ${Math.round((1 - kcalRatio) * 100)}%. Có thể bạn quên ghi một số bữa.`);
  else out.push(`Calo trung bình ~${n(a.kcal)} kcal, sát mục tiêu ${n(targets.kcal)} kcal.`);

  const proteinRatio = a.protein / targets.protein;
  if (proteinRatio < 0.8) out.push(`Đạm trung bình ~${n(a.protein)} g/ngày, thiếu so với mục tiêu ${n(targets.protein)} g. Thêm trứng, ức gà, cá, đậu phụ hoặc sữa chua có thể giúp.`);
  else if (proteinRatio >= 0.95) out.push(`Đạm trung bình ~${n(a.protein)} g/ngày, đạt mục tiêu.`);
  else out.push(`Đạm trung bình ~${n(a.protein)} g/ngày, gần đạt mục tiêu ${n(targets.protein)} g.`);

  if (s.kcalSpread !== null && s.kcalSpread > 0.25) out.push("Lượng calo dao động khá nhiều giữa các ngày; ăn đều hơn giúp dễ theo dõi kết quả.");
  else if (s.kcalSpread !== null && s.loggedDays7 >= 4) out.push("Lượng calo giữa các ngày khá đều, chế độ ăn tuần này nhất quán.");

  if (s.adherence) out.push(`Bạn đã ăn theo ${Math.round(s.adherence.pct * 100)}% món trong thực đơn (${s.adherence.days} ngày có thực đơn và nhật ký).`);

  if (s.weightChange !== null) {
    const c = Math.round(s.weightChange * 10) / 10;
    out.push(
      Math.abs(c) < 0.3
        ? "Cân nặng trung bình gần như không đổi so với 2–4 tuần trước."
        : `Cân nặng trung bình tuần này ${c > 0 ? "tăng" : "giảm"} ${Math.abs(c).toLocaleString("vi-VN")} kg so với 2–4 tuần trước. Cân nặng dao động theo nước và muối, nên xem xu hướng nhiều tuần.`,
    );
  }
  return out;
}
