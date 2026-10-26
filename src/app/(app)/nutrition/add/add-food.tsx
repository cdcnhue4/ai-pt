"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { EstimateBadge, kcalText, MacroLine } from "@/components/nutrition";
import { Alert, Button, Card, cx, Input } from "@/components/ui";
import { MEAL_TYPES, type MealType } from "@/lib/db/enums";
import { FOOD_CATEGORY_LABEL, MEAL_LABEL, type FoodCategory } from "@/lib/nutrition/food-data";
import { GRAM_UNIT, gramsFor, macrosFor, servingText } from "@/lib/nutrition/portions";
import { violations, type DietRules } from "@/lib/nutrition/restrictions";
import { addFoodLogAction, searchFoodsAction, type FoodHit } from "../actions";

const dec = (v: number) => v.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

type Frequent = { foodId: string; foodName: string; servingLabel: string; servingQty: number; kcal: number; times: number };

export function AddFood({
  day,
  initialMeal,
  initialQuery,
  frequent,
  rules,
}: {
  day: string;
  initialMeal: MealType;
  initialQuery: string;
  frequent: Frequent[];
  rules: DietRules;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<FoodHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [selected, setSelected] = useState<FoodHit | null>(null);
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [message, setMessage] = useState<string | null>(null);
  const [quickPending, startQuick] = useTransition();
  const latest = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const id = ++latest.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const rows = await searchFoodsAction(q);
        if (id === latest.current) {
          setResults(rows);
          setSearchError(false);
        }
      } catch {
        if (id === latest.current) setSearchError(true);
      } finally {
        if (id === latest.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  function quickAdd(f: Frequent) {
    startQuick(async () => {
      const r = await addFoodLogAction({ day, meal, foodId: f.foodId, servingLabel: f.servingLabel, servingQty: f.servingQty, clientId: crypto.randomUUID() });
      setMessage(r.ok ? r.summary : r.error);
    });
  }

  const showResults = query.trim().length >= 2;

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]" role="radiogroup" aria-label="Bữa ăn">
        {MEAL_TYPES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={meal === m}
            onClick={() => setMeal(m)}
            className={cx(
              "h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition",
              meal === m ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted hover:bg-card",
            )}
          >
            {MEAL_LABEL[m]}
          </button>
        ))}
      </div>

      <label htmlFor="food-search" className="sr-only">
        Tìm món ăn
      </label>
      <div className="relative">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <Input
          id="food-search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(null);
          }}
          placeholder="Tìm món: phở, cơm tấm, trứng, chuối..."
          autoComplete="off"
          autoFocus
          className="pl-10"
        />
      </div>

      {message && (
        <Alert tone="info" className="flex items-center justify-between gap-2">
          <span>{message}</span>
          <Link href={`/nutrition?date=${day}`} className="shrink-0 font-semibold underline underline-offset-2">
            Xem nhật ký
          </Link>
        </Alert>
      )}

      {selected ? (
        <PortionPicker
          food={selected}
          day={day}
          meal={meal}
          rules={rules}
          onBack={() => setSelected(null)}
          onAdded={(summary) => {
            setMessage(summary);
            setSelected(null);
            router.refresh();
          }}
        />
      ) : showResults ? (
        <section className="space-y-2" aria-label="Kết quả tìm kiếm">
          {searching && !results && <p className="text-sm text-muted-foreground">Đang tìm...</p>}
          {searchError && <p className="text-sm text-danger">Không tìm được, bạn kiểm tra mạng rồi thử lại nhé.</p>}
          {results && results.length === 0 && !searching && (
            <Card className="p-4 text-sm text-muted-foreground">
              Chưa có món &ldquo;{query.trim()}&rdquo; trong cơ sở dữ liệu. Thử tên khác (ví dụ &ldquo;đậu hũ&rdquo; thay cho &ldquo;đậu phụ&rdquo;) hoặc chọn
              nguyên liệu gần nhất.
            </Card>
          )}
          {results && results.length > 0 && (
            <>
              <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Kết quả phù hợp</h2>
              <ul className={cx("space-y-2", searching && "opacity-60")}>
                {results.map((f) => {
                  const s = f.servings[0];
                  const kcal = (f.kcal * s.grams) / 100;
                  const warn = violations(f, rules).filter((v) => v.kind !== "dislike");
                  return (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(f)}
                        className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition hover:border-primary/50"
                      >
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="block font-semibold">{f.nameVi}</span>
                          <span className="block text-sm text-muted-foreground">
                            {FOOD_CATEGORY_LABEL[f.category as FoodCategory] ?? f.category} · {s.label} · {kcalText(kcal)}
                          </span>
                          {warn.length > 0 && (
                            <span className="inline-flex rounded-md border border-danger/20 bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
                              ⚠ {warn[0].reason}
                            </span>
                          )}
                        </span>
                        <EstimateBadge confidence={f.confidence} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      ) : (
        frequent.length > 0 && (
          <section className="space-y-2" aria-labelledby="frequent-title">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="frequent-title" className="font-semibold">
                Món hay ăn
              </h2>
              <span className="text-xs text-muted-foreground">Chạm + để thêm nhanh</span>
            </div>
            <ul className="space-y-2">
              {frequent.map((f) => (
                <li key={f.foodId} className="flex items-center gap-3 rounded-xl border border-border bg-muted/60 p-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{f.foodName}</span>
                    <span className="text-sm text-muted-foreground">
                      {servingText(f.servingLabel, f.servingQty)} · ~{kcalText(f.kcal)} · {f.times} lần
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={quickPending}
                    onClick={() => quickAdd(f)}
                    aria-label={`Thêm ${f.foodName}`}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-xl font-semibold text-primary shadow-xs transition hover:bg-primary hover:text-primary-foreground disabled:opacity-60"
                  >
                    +
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      )}
    </div>
  );
}

function PortionPicker({
  food,
  day,
  meal,
  rules,
  onBack,
  onAdded,
}: {
  food: FoodHit;
  day: string;
  meal: MealType;
  rules: DietRules;
  onBack: () => void;
  onAdded: (summary: string) => void;
}) {
  const [label, setLabel] = useState(food.servings[0].label);
  const [qty, setQty] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // One id per opened picker: a double tap on "Thêm" can't create two entries.
  const clientId = useMemo(() => crypto.randomUUID(), []);

  const n = Number(qty.replace(",", "."));
  const grams = gramsFor(food.servings, label, n);
  const macros = grams === null ? null : macrosFor(food, grams);
  const warn = violations(food, rules);
  const hard = warn.filter((v) => v.kind !== "dislike");

  function add() {
    if (grams === null) {
      setError("Nhập số lượng hợp lệ.");
      return;
    }
    start(async () => {
      const r = await addFoodLogAction({ day, meal, foodId: food.id, servingLabel: label, servingQty: n, clientId });
      if (r.ok) onAdded(r.summary);
      else setError(r.error);
    });
  }

  return (
    <section className="space-y-4 rounded-2xl border-2 border-primary bg-accent/30 p-4" aria-labelledby="portion-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold tracking-wider text-primary uppercase">Đang chọn khẩu phần</p>
          <h2 id="portion-title" className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-bold">
            {food.nameVi}
            <EstimateBadge confidence={food.confidence} />
          </h2>
        </div>
        <button type="button" onClick={onBack} className="h-11 shrink-0 rounded-lg px-3 text-sm text-muted-foreground hover:bg-card">
          Đổi món
        </button>
      </div>
      <p className="rounded-lg border border-border bg-card/80 px-3 py-2 text-sm text-muted-foreground tabular-nums">
        Mỗi 100 g: {Math.round(food.kcal)} kcal · Đạm {dec(food.protein)}g · Tinh bột {dec(food.carbs)}g · Béo {dec(food.fat)}g
      </p>

      {hard.length > 0 && (
        <Alert>
          ⚠ {hard.map((h) => h.reason).join("; ")}. Món này không hợp với hồ sơ của bạn. Bạn vẫn có thể ghi lại nếu đã ăn.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-sm">
          <span className="block font-medium text-muted-foreground">Khẩu phần</span>
          <input
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            inputMode="decimal"
            className="h-11 w-full rounded-xl border border-border bg-card px-3 text-base font-bold focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium text-muted-foreground">Đơn vị</span>
          <select
            value={label}
            onChange={(e) => {
              const next = e.target.value;
              // Switching to grams pre-fills the current weight so the portion doesn't jump.
              if (next === GRAM_UNIT && grams !== null) setQty(String(Math.round(grams)));
              else if (label === GRAM_UNIT) setQty("1");
              setLabel(next);
            }}
            className="h-11 w-full rounded-xl border border-border bg-card px-3 text-base focus:border-primary focus:ring-2 focus:ring-primary/30 focus:outline-none"
          >
            {food.servings.map((s) => (
              <option key={s.label} value={s.label}>
                {s.label.replace(/^1\s+/, "")} ({s.grams} g)
              </option>
            ))}
            <option value={GRAM_UNIT}>gam</option>
          </select>
        </label>
      </div>

      {macros ? (
        <div className="space-y-0.5 rounded-xl border border-border bg-card p-3" aria-live="polite">
          <p className="text-xs text-muted-foreground">Khẩu phần này</p>
          <p className="text-lg font-bold tabular-nums">
            {kcalText(macros.kcal)} <span className="text-sm font-normal text-muted-foreground">· {Math.round(grams!)} g</span>
          </p>
          <MacroLine {...macros} />
        </div>
      ) : (
        <p className="text-sm text-danger">Số lượng không hợp lệ.</p>
      )}

      {food.confidence !== "reference" && (
        <p className="text-xs text-muted-foreground">
          Tính từ công thức phổ biến; món ở quán có thể khác.{" "}
          <Link href={`/nutrition/foods/${food.id}`} className="font-medium text-primary hover:underline">
            Xem giả định
          </Link>
        </p>
      )}

      {error && <Alert>{error}</Alert>}
      <Button type="button" onClick={add} disabled={pending || grams === null} className="w-full">
        {pending ? "Đang thêm..." : `Thêm vào ${MEAL_LABEL[meal].toLowerCase()}`}
      </Button>
    </section>
  );
}
