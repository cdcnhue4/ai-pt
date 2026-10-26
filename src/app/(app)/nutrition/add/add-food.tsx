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
              "shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium",
              meal === m ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted",
            )}
          >
            {MEAL_LABEL[m]}
          </button>
        ))}
      </div>

      <label htmlFor="food-search" className="sr-only">
        Tìm món ăn
      </label>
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
      />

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
        <Card className="p-0">
          {searching && !results && <p className="px-5 py-4 text-sm text-muted-foreground">Đang tìm...</p>}
          {searchError && <p className="px-5 py-4 text-sm text-danger">Không tìm được, bạn kiểm tra mạng rồi thử lại nhé.</p>}
          {results && results.length === 0 && !searching && (
            <p className="px-5 py-4 text-sm text-muted-foreground">
              Chưa có món &ldquo;{query.trim()}&rdquo; trong cơ sở dữ liệu. Thử tên khác (ví dụ &ldquo;đậu hũ&rdquo; thay cho &ldquo;đậu phụ&rdquo;) hoặc chọn
              nguyên liệu gần nhất.
            </p>
          )}
          {results && results.length > 0 && (
            <ul className={cx("divide-y divide-border", searching && "opacity-60")}>
              {results.map((f) => {
                const s = f.servings[0];
                const kcal = (f.kcal * s.grams) / 100;
                const warn = violations(f, rules).filter((v) => v.kind !== "dislike");
                return (
                  <li key={f.id}>
                    <button type="button" onClick={() => setSelected(f)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-muted">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{f.nameVi}</span>
                          <EstimateBadge confidence={f.confidence} />
                          {warn.length > 0 && <span className="rounded-md bg-danger-soft px-1.5 py-0.5 text-[11px] font-semibold text-danger">⚠ {warn[0].reason}</span>}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {FOOD_CATEGORY_LABEL[f.category as FoodCategory] ?? f.category} · {s.label}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums">{kcalText(kcal)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : (
        frequent.length > 0 && (
          <Card className="space-y-1 p-0">
            <h2 className="px-5 pt-4 pb-1 font-semibold">Món hay ăn</h2>
            <p className="px-5 pb-2 text-sm text-muted-foreground">Chạm để thêm nhanh với khẩu phần bạn hay dùng.</p>
            <ul className="divide-y divide-border">
              {frequent.map((f) => (
                <li key={f.foodId}>
                  <button
                    type="button"
                    disabled={quickPending}
                    onClick={() => quickAdd(f)}
                    className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-muted disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{f.foodName}</span>
                      <span className="text-sm text-muted-foreground">
                        {servingText(f.servingLabel, f.servingQty)} · {f.times} lần
                      </span>
                    </span>
                    <span className="shrink-0 text-sm tabular-nums">~{kcalText(f.kcal)}</span>
                    <span className="text-lg text-primary" aria-hidden>
                      +
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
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
    <Card className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{food.nameVi}</h2>
          <p className="text-sm text-muted-foreground">
            Mỗi 100 g: {Math.round(food.kcal)} kcal · Đạm {food.protein}g · Tinh bột {food.carbs}g · Béo {food.fat}g
          </p>
        </div>
        <button type="button" onClick={onBack} className="shrink-0 rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted">
          Đổi món
        </button>
      </div>

      {hard.length > 0 && (
        <Alert>
          ⚠ {hard.map((h) => h.reason).join("; ")}. Món này không hợp với hồ sơ của bạn. Bạn vẫn có thể ghi lại nếu đã ăn.
        </Alert>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Số lượng</span>
          <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="h-11 w-24 rounded-xl border border-border bg-card px-3 text-base" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Đơn vị</span>
          <select
            value={label}
            onChange={(e) => {
              const next = e.target.value;
              // Switching to grams pre-fills the current weight so the portion doesn't jump.
              if (next === GRAM_UNIT && grams !== null) setQty(String(Math.round(grams)));
              else if (label === GRAM_UNIT) setQty("1");
              setLabel(next);
            }}
            className="h-11 rounded-xl border border-border bg-card px-3 text-base"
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
        <div className="rounded-xl bg-muted p-3">
          <p className="font-semibold tabular-nums">
            {kcalText(macros.kcal)} <span className="text-sm font-normal text-muted-foreground">· {Math.round(grams!)} g</span>
          </p>
          <MacroLine {...macros} />
        </div>
      ) : (
        <p className="text-sm text-danger">Số lượng không hợp lệ.</p>
      )}

      {food.confidence !== "reference" && (
        <p className="text-xs text-muted-foreground">
          <EstimateBadge confidence={food.confidence} /> Tính từ công thức phổ biến; món ở quán có thể khác.{" "}
          <Link href={`/nutrition/foods/${food.id}`} className="underline underline-offset-2">
            Xem giả định
          </Link>
        </p>
      )}

      {error && <Alert>{error}</Alert>}
      <Button type="button" onClick={add} disabled={pending || grams === null} className="w-full">
        {pending ? "Đang thêm..." : `Thêm vào ${MEAL_LABEL[meal].toLowerCase()}`}
      </Button>
    </Card>
  );
}
