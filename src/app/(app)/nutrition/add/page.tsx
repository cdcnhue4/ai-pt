import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { dayKey } from "@/lib/dates";
import { MEAL_TYPES, type MealType } from "@/lib/db/enums";
import { clampDay, getFrequentFoods } from "@/lib/nutrition/diary";
import { mealForHour } from "@/lib/nutrition/suggest";
import { getNutritionProfile } from "@/lib/nutrition/setup";
import { AddFood } from "./add-food";

export const metadata: Metadata = { title: "Thêm món – AI PT" };

export default function AddFoodPage({ searchParams }: PageProps<"/nutrition/add">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Add searchParams={searchParams} />
    </Suspense>
  );
}

async function Add({ searchParams }: { searchParams: PageProps<"/nutrition/add">["searchParams"] }) {
  const profile = await requireOnboardedProfile();
  const nutrition = await getNutritionProfile(profile.id);
  if (!nutrition) redirect("/nutrition/profile");

  const params = await searchParams;
  const today = dayKey(new Date());
  const day = clampDay(params.date, today);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "numeric", hour12: false }).format(new Date()));
  const meal: MealType = MEAL_TYPES.includes(params.meal as MealType) ? (params.meal as MealType) : day === today ? mealForHour(hour) : "lunch";
  const frequent = await getFrequentFoods(profile.id);

  return (
    <div className="space-y-4">
      <Link href={`/nutrition?date=${day}`} className="text-sm text-muted-foreground hover:text-foreground">
        ‹ Về nhật ký
      </Link>
      <h1 className="text-2xl font-bold">Thêm món</h1>
      <AddFood
        day={day}
        initialMeal={meal}
        initialQuery={typeof params.q === "string" ? params.q.slice(0, 60) : ""}
        frequent={frequent}
        rules={{
          allergies: nutrition.allergies,
          allergyNotes: nutrition.allergyNotes,
          dietType: nutrition.dietType,
          restrictions: nutrition.restrictions,
          dislikes: nutrition.dislikes,
        }}
      />
    </div>
  );
}
