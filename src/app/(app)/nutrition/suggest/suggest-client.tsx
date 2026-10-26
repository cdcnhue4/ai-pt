"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { EstimateBadge, kcalText, MacroLine, vndText } from "@/components/nutrition";
import { Alert, Button, Card, cx, Textarea } from "@/components/ui";
import { MEAL_LABEL } from "@/lib/nutrition/food-data";
import { servingText } from "@/lib/nutrition/portions";
import { addFoodLogAction, suggestMealsAction, type SuggestResponse } from "../actions";

const EXAMPLES = [
  "Tôi còn 40.000 đồng cho bữa tối",
  "Tối nay tôi muốn ăn cơm nhà",
  "Gợi ý một bữa nhiều protein",
  "Tôi không muốn ăn thịt gà hôm nay",
  "Tôi chỉ có 15 phút để chuẩn bị",
];

type Chips = { highProtein: boolean; context?: "home" | "out"; quick: boolean };

export function SuggestClient() {
  const [text, setText] = useState("");
  const [chips, setChips] = useState<Chips>({ highProtein: false, quick: false });
  const [result, setResult] = useState<SuggestResponse | null>(null);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  function ask(t = text, c = chips) {
    setFailed(false);
    start(async () => {
      try {
        const r = await suggestMealsAction({
          text: t,
          highProtein: c.highProtein || undefined,
          context: c.context,
          maxPrepMinutes: c.quick ? 15 : undefined,
        });
        setResult(r);
      } catch {
        setFailed(true);
      }
    });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    ask();
  }

  function toggle(next: Partial<Chips>) {
    const c = { ...chips, ...next };
    setChips(c);
    if (result) ask(text, c);
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Hôm nay ăn gì?</h1>
        <p className="text-sm text-muted-foreground">Gợi ý dựa trên những gì bạn đã ghi hôm nay, phần calo và đạm còn lại, khẩu vị và hạn chế của bạn.</p>
      </div>

      <form onSubmit={onSubmit} className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
        <label htmlFor="ask" className="sr-only">
          Bạn muốn ăn gì?
        </label>
        <Textarea
          id="ask"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ví dụ: Tôi còn 50k cho bữa trưa, không muốn ăn cay"
          maxLength={300}
          className="min-h-20 resize-none bg-muted"
        />
        <div className="flex flex-wrap gap-2">
          <Chip on={chips.highProtein} onClick={() => toggle({ highProtein: !chips.highProtein })}>
            Nhiều đạm
          </Chip>
          <Chip on={chips.context === "home"} onClick={() => toggle({ context: chips.context === "home" ? undefined : "home" })}>
            Nấu ở nhà
          </Chip>
          <Chip on={chips.context === "out"} onClick={() => toggle({ context: chips.context === "out" ? undefined : "out" })}>
            Mua ngoài
          </Chip>
          <Chip on={chips.quick} onClick={() => toggle({ quick: !chips.quick })}>
            ≤ 15 phút
          </Chip>
        </div>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Đang tìm món..." : "Gợi ý cho tôi"}
        </Button>
      </form>

      {!result && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Thử hỏi:</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setText(ex);
                  ask(ex);
                }}
                className="min-h-11 rounded-xl border border-border bg-muted px-3 py-2 text-left text-sm transition hover:border-primary"
              >
                &ldquo;{ex}&rdquo;
              </button>
            ))}
          </div>
        </div>
      )}

      {failed && <Alert>Không lấy được gợi ý. Bạn kiểm tra mạng rồi thử lại nhé.</Alert>}
      {result && !result.ok && <Alert>{result.error}</Alert>}
      {result?.ok && <Results result={result} pending={pending} />}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex h-11 items-center gap-1 rounded-full border px-3.5 text-sm font-medium transition",
        on ? "border-primary/40 bg-accent font-semibold text-accent-foreground" : "border-border bg-muted hover:bg-border/60",
      )}
    >
      {on && <span aria-hidden>✓</span>}
      {children}
    </button>
  );
}

function Results({ result, pending }: { result: Extract<SuggestResponse, { ok: true }>; pending: boolean }) {
  const meal = MEAL_LABEL[result.meal].toLowerCase();
  return (
    <div className={cx("space-y-4", pending && "opacity-60")}>
      <Card className="space-y-1 bg-muted/70 p-4">
        <p className="text-sm font-bold">
          Gợi ý cho {meal}
          {result.understood.length > 0 && <span className="font-normal"> · {result.understood.join(" · ")}</span>}
        </p>
        <p className="text-sm text-muted-foreground">
          {result.loggedToday
            ? `Theo nhật ký hôm nay, bạn còn khoảng ${Math.max(0, result.remaining.kcal).toLocaleString("vi-VN")} kcal và ${Math.max(0, result.remaining.protein)} g đạm.`
            : "Hôm nay bạn chưa ghi món nào, nên gợi ý tính như bạn chưa ăn gì."}
          {result.usedAi && " AI đã giúp đọc yêu cầu của bạn."}
        </p>
      </Card>

      {result.unlogged.length > 0 && (
        <Alert tone="info">
          Bạn nhắc đã ăn {result.unlogged.map((u) => `"${u}"`).join(", ")} nhưng nhật ký hôm nay chưa có, nên gợi ý chưa trừ phần đó.{" "}
          <Link href={`/nutrition/add?q=${encodeURIComponent(result.unlogged[0])}`} className="font-semibold underline underline-offset-2">
            Ghi vào nhật ký
          </Link>
        </Alert>
      )}

      {result.options.length === 0 ? (
        <Card className="space-y-2 text-center">
          <p className="font-semibold">Chưa tìm được món phù hợp</p>
          <p className="text-sm text-muted-foreground">Thử nới ngân sách, bỏ bớt điều kiện, hoặc chọn &ldquo;Mua ngoài&rdquo;.</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {result.options.map((o) => (
            <Option key={o.foodId} option={o} meal={result.meal} />
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Calo, đạm và giá là ước tính từ cơ sở dữ liệu món ăn; món thực tế thay đổi theo quán và cách nấu.</p>
    </div>
  );
}

function Option({ option: o, meal }: { option: Extract<SuggestResponse, { ok: true }>["options"][number]; meal: Extract<SuggestResponse, { ok: true }>["meal"] }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");
  const [clientId] = useState(() => crypto.randomUUID());

  async function log() {
    setState("saving");
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
    const r = await addFoodLogAction({ day: today, meal, foodId: o.foodId, servingLabel: o.servingLabel, servingQty: o.servingQty, clientId });
    setState(r.ok ? "saved" : r.error);
  }

  return (
    <li>
      <Card className="space-y-2 p-4 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/nutrition/foods/${o.foodId}`} className="text-base font-bold hover:text-primary">
              {o.nameVi}
            </Link>
            <p className="text-sm text-muted-foreground">
              {servingText(o.servingLabel, o.servingQty)} · {o.grams} g
              {o.context === "home" && o.prepMinutes > 0 ? ` · nấu ~${o.prepMinutes} phút` : o.context === "out" ? " · mua ở quán" : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-semibold tabular-nums">{kcalText(o.kcal)}</p>
            {o.price !== null && <p className="text-xs text-muted-foreground">~{vndText(o.price)}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MacroLine protein={o.protein} carbs={o.carbs} fat={o.fat} />
          <EstimateBadge confidence={o.confidence} />
        </div>
        <p className="text-sm text-muted-foreground">{o.reason}</p>
        {o.note && <p className="text-sm text-muted-foreground">{o.note}</p>}
        <div className="flex justify-end border-t border-border pt-3">
          {state === "saved" ? (
            <span className="inline-flex h-11 items-center rounded-full bg-accent px-3 text-sm font-semibold text-accent-foreground">
              ✓ Đã ghi vào nhật ký
            </span>
          ) : (
            <Button type="button" variant="secondary" disabled={state === "saving"} onClick={log}>
              {state === "saving" ? "Đang ghi..." : "Tôi ăn món này"}
            </Button>
          )}
        </div>
        {state !== "idle" && state !== "saving" && state !== "saved" && <p className="text-sm text-danger">{state}</p>}
      </Card>
    </li>
  );
}
