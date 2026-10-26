import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarizeNutrition, type DayTotal } from "./progress";

const targets = { kcal: 2000, protein: 120, carbs: 230, fat: 60 };
const today = "2026-10-26";
const day = (d: string, kcal: number, protein: number): DayTotal => ({ day: d, kcal, protein, carbs: 200, fat: 60, entries: 4 });

describe("summarizeNutrition", () => {
  it("averages only complete logged days and never invents missing ones", () => {
    const s = summarizeNutrition([day("2026-10-25", 2000, 100), day("2026-10-24", 300, 10), day("2026-10-23", 2200, 140)], targets, [], [], today);
    assert.equal(s.loggedDays7, 2);
    assert.equal(s.partialDays7, 1);
    assert.equal(s.avg7!.kcal, 2100);
    assert.equal(s.avg7!.protein, 120);
  });

  it("says so when there isn't enough data", () => {
    const empty = summarizeNutrition([], targets, [], [], today);
    assert.equal(empty.avg7, null);
    assert.match(empty.observations[0], /Chưa có ngày nào/);
    const few = summarizeNutrition([day("2026-10-25", 2000, 120)], targets, [], [], today);
    assert.match(few.observations[0], /1\/7 ngày/);
  });

  it("flags low protein", () => {
    const days = ["2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24"].map((d) => day(d, 2000, 70));
    const s = summarizeNutrition(days, targets, [], [], today);
    assert.ok(s.observations.some((o: string) => o.includes("thiếu so với mục tiêu")));
  });

  it("needs two weigh-ins per window before reporting a weight trend", () => {
    const one = summarizeNutrition([day("2026-10-25", 2000, 120)], targets, [{ day: "2026-10-25", weightKg: 70 }, { day: "2026-10-05", weightKg: 72 }], [], today);
    assert.equal(one.weightChange, null);
    const two = summarizeNutrition(
      [day("2026-10-25", 2000, 120)],
      targets,
      [
        { day: "2026-10-25", weightKg: 70 },
        { day: "2026-10-23", weightKg: 70.4 },
        { day: "2026-10-05", weightKg: 71.6 },
        { day: "2026-10-08", weightKg: 71.4 },
      ],
      [],
      today,
    );
    assert.ok(two.weightChange! < -1);
  });

  it("reports plan adherence only for days with a plan and a log", () => {
    const totals = [day("2026-10-25", 2000, 120), day("2026-10-24", 2000, 120)];
    const s = summarizeNutrition(
      totals,
      targets,
      [],
      [
        { day: "2026-10-25", planned: 4, eaten: 3 },
        { day: "2026-10-24", planned: 4, eaten: 1 },
        { day: "2026-10-22", planned: 4, eaten: 0 }, // no log that day: ignored
      ],
      today,
    );
    assert.deepEqual(s.adherence, { days: 2, planned: 8, eaten: 4, pct: 0.5 });
    const single = summarizeNutrition(totals, targets, [], [{ day: "2026-10-25", planned: 4, eaten: 3 }], today);
    assert.equal(single.adherence, null);
  });
});
