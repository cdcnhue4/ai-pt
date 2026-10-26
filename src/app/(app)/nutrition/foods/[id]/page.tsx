import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EstimateBadge, vndText } from "@/components/nutrition";
import { ButtonLink, Card, Skeleton } from "@/components/ui";
import { requireUserId } from "@/lib/auth";
import { ALLERGEN_LABEL, CONFIDENCE_LABEL, FOOD_CATEGORY_LABEL, type Allergen, type Confidence, type FoodCategory } from "@/lib/nutrition/food-data";
import { getFood, getFoodsByIds } from "@/lib/nutrition/foods";

export const metadata: Metadata = { title: "Thông tin món – AI PT" };

export default function FoodPage({ params }: PageProps<"/nutrition/foods/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <FoodDetail params={params} />
    </Suspense>
  );
}

async function FoodDetail({ params }: { params: PageProps<"/nutrition/foods/[id]">["params"] }) {
  await requireUserId();
  const { id } = await params;
  const food = await getFood(id);
  if (!food) notFound();
  const ingredients = food.recipe ? new Map((await getFoodsByIds(food.recipe.map((r) => r.ingredient))).map((f) => [f.id, f])) : null;
  const n1 = (v: number | null) => (v === null ? "–" : v.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));

  return (
    <div className="space-y-5">
      <Link href="/nutrition" className="text-sm text-muted-foreground hover:text-foreground">
        ‹ Dinh dưỡng
      </Link>
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">{FOOD_CATEGORY_LABEL[food.category as FoodCategory] ?? food.category}</p>
        <h1 className="text-2xl font-bold">{food.nameVi}</h1>
        {food.aliases.length > 0 && <p className="text-sm text-muted-foreground">Còn gọi: {food.aliases.join(", ")}</p>}
        {food.description && <p>{food.description}</p>}
      </div>

      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Dinh dưỡng</h2>
          <EstimateBadge confidence={food.confidence} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 pr-3 font-normal">Khẩu phần</th>
                <th className="py-1 pr-3 text-right font-normal">kcal</th>
                <th className="py-1 pr-3 text-right font-normal">Đạm</th>
                <th className="py-1 pr-3 text-right font-normal">Tinh bột</th>
                <th className="py-1 text-right font-normal">Béo</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[{ label: "100 g", grams: 100 }, ...food.servings].map((s) => {
                const f = s.grams / 100;
                return (
                  <tr key={s.label} className="border-t border-border">
                    <td className="py-1.5 pr-3">
                      {s.label} {s.label !== "100 g" && <span className="text-muted-foreground">({s.grams} g)</span>}
                    </td>
                    <td className="py-1.5 pr-3 text-right">{Math.round(food.kcal * f)}</td>
                    <td className="py-1.5 pr-3 text-right">{n1(food.protein * f)} g</td>
                    <td className="py-1.5 pr-3 text-right">{n1(food.carbs * f)} g</td>
                    <td className="py-1.5 text-right">{n1(food.fat * f)} g</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {(food.fiber !== null || food.sugar !== null || food.sodiumMg !== null) && (
          <p className="text-sm text-muted-foreground">
            Mỗi 100 g: chất xơ {n1(food.fiber)} g · đường {n1(food.sugar)} g · natri {n1(food.sodiumMg)} mg
          </p>
        )}
        {food.allergens.length > 0 && (
          <p className="text-sm">
            <span className="font-medium">Có thể chứa:</span> {food.allergens.map((a) => ALLERGEN_LABEL[a as Allergen] ?? a).join(", ")}
          </p>
        )}
        {food.priceVnd !== null && (
          <p className="text-sm">
            <span className="font-medium">Giá tham khảo:</span> ~{vndText(food.priceVnd)} / {food.servings[0].label.replace(/^1\s+/, "")}
            {food.priceNote && <span className="text-muted-foreground"> · {food.priceNote}</span>}
          </p>
        )}
      </Card>

      {food.recipe && ingredients && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Công thức dùng để tính</h2>
          <ul className="space-y-1 text-sm">
            {food.recipe.map((r) => (
              <li key={r.ingredient} className="flex justify-between gap-3">
                <Link href={`/nutrition/foods/${r.ingredient}`} className="hover:underline">
                  {ingredients.get(r.ingredient)?.nameVi ?? r.ingredient}
                </Link>
                <span className="text-muted-foreground tabular-nums">{r.grams} g</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {food.prepSteps && food.prepSteps.length > 0 && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Cách làm tại nhà{food.prepMinutes > 0 && ` (~${food.prepMinutes} phút)`}</h2>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {food.prepSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </Card>
      )}

      <Card className="space-y-2 text-sm">
        <h2 className="font-semibold">Nguồn số liệu</h2>
        <p>
          <span className="font-medium">{CONFIDENCE_LABEL[food.confidence as Confidence] ?? food.confidence}.</span> {food.sourceName}
          {food.sourceRef && <> · {food.sourceRef}</>}
          {food.sourceUrl && (
            <>
              {" "}
              ·{" "}
              <a href={food.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                xem nguồn
              </a>
            </>
          )}
        </p>
        {food.assumptions && <p className="text-muted-foreground">Giả định: {food.assumptions}</p>}
      </Card>

      <ButtonLink href={`/nutrition/add?q=${encodeURIComponent(food.nameVi)}`} className="w-full">
        Ghi món này vào nhật ký
      </ButtonLink>
    </div>
  );
}
