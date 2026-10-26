import { z } from "zod";
import {
  ACTIVITY_LEVELS,
  COOKING_TIMES,
  DIET_TYPES,
  EATING_PATTERNS,
  NUTRITION_GOALS,
  type ActivityLevel,
  type CookingTime,
  type DietType,
  type EatingPattern,
  type Goal,
  type NutritionGoal,
} from "@/lib/db/enums";
import { ALLERGENS } from "./food-data";
import { splitList } from "./text";

// Nutrition profile fields: labels for the form and prompts, and the validation
// shared by the form and its Server Action. Imported by client code, so it must
// not import the database layer.

export const NUTRITION_GOAL_OPTIONS: Record<NutritionGoal, { label: string; hint: string }> = {
  gain_muscle: { label: "Tăng cơ", hint: "Ăn dư nhẹ, nhiều đạm" },
  lose_fat: { label: "Giảm mỡ", hint: "Ăn thiếu vừa phải, giữ cơ" },
  maintain: { label: "Giữ cân", hint: "Ăn đủ, giữ cân nặng hiện tại" },
  general_health: { label: "Khỏe mạnh tổng quát", hint: "Ăn cân bằng, đủ chất" },
};

export const ACTIVITY_OPTIONS: Record<ActivityLevel, { label: string; hint: string; factor: number }> = {
  sedentary: { label: "Ít vận động", hint: "Ngồi nhiều, hầu như không tập", factor: 1.2 },
  light: { label: "Vận động nhẹ", hint: "Tập 1–3 buổi/tuần, việc văn phòng", factor: 1.375 },
  moderate: { label: "Vận động vừa", hint: "Tập 3–5 buổi/tuần", factor: 1.55 },
  active: { label: "Năng động", hint: "Tập 6–7 buổi/tuần hoặc đi lại, đứng nhiều", factor: 1.725 },
  very_active: { label: "Rất năng động", hint: "Lao động chân tay nặng và tập luyện", factor: 1.9 },
};

export const EATING_PATTERN_OPTIONS: Record<EatingPattern, { label: string; hint: string }> = {
  home: { label: "Chủ yếu nấu ở nhà", hint: "Cơm nhà, tự chuẩn bị" },
  out: { label: "Chủ yếu ăn ngoài", hint: "Quán, cơm văn phòng, mua mang về" },
  mixed: { label: "Kết hợp", hint: "Lúc nấu, lúc ăn ngoài" },
};

export const COOKING_TIME_OPTIONS: Record<CookingTime, { label: string; maxMinutes: number }> = {
  none: { label: "Không nấu", maxMinutes: 0 },
  quick: { label: "Dưới 15 phút", maxMinutes: 15 },
  medium: { label: "15–30 phút", maxMinutes: 30 },
  long: { label: "Trên 30 phút", maxMinutes: 120 },
};

export const DIET_OPTIONS: Record<DietType, { label: string; hint: string }> = {
  none: { label: "Ăn mọi thứ", hint: "" },
  vegetarian: { label: "Ăn chay (có trứng, sữa)", hint: "Không thịt, cá, hải sản, nước mắm" },
  vegan: { label: "Thuần chay", hint: "Không đồ ăn từ động vật" },
  pescatarian: { label: "Không thịt, có cá", hint: "Ăn cá và hải sản, không thịt" },
};

export const RESTRICTIONS = ["no_pork", "no_beef"] as const;
export type Restriction = (typeof RESTRICTIONS)[number];
export const RESTRICTION_LABEL: Record<Restriction, string> = {
  no_pork: "Không ăn thịt heo",
  no_beef: "Không ăn thịt bò",
};

/**
 * Circumstances where generic calorie targets can do harm. Any of them turns off
 * deficits and surpluses and shows a recommendation to see a professional.
 */
export const HEALTH_FLAGS = ["pregnant", "breastfeeding", "diabetes", "kidney", "eating_disorder", "other"] as const;
export type HealthFlag = (typeof HEALTH_FLAGS)[number];
export const HEALTH_FLAG_LABEL: Record<HealthFlag, string> = {
  pregnant: "Đang mang thai",
  breastfeeding: "Đang cho con bú",
  diabetes: "Tiểu đường hoặc tiền tiểu đường",
  kidney: "Bệnh thận",
  eating_disorder: "Đang hoặc từng bị rối loạn ăn uống",
  other: "Bệnh lý khác cần chế độ ăn riêng",
};

export const MEALS_PER_DAY = [2, 3, 4, 5] as const;

/** Sensible defaults from the workout profile, so the nutrition form starts pre-filled. */
export function defaultNutritionGoal(goal: Goal | null | undefined): NutritionGoal {
  if (goal === "lose_fat") return "lose_fat";
  if (goal === "build_muscle" || goal === "strength") return "gain_muscle";
  if (goal === "endurance") return "maintain";
  return "general_health";
}

export function defaultActivity(daysPerWeek: number | null | undefined): ActivityLevel {
  if (!daysPerWeek) return "light";
  if (daysPerWeek <= 3) return "light";
  if (daysPerWeek <= 5) return "moderate";
  return "active";
}

const list = (max: number) =>
  z
    .string()
    .max(500, "Danh sách quá dài.")
    .optional()
    .transform((v) => splitList(v, max).map((s) => s.slice(0, 40)));

/** Checkbox groups arrive as repeated form fields; the action passes them as arrays. */
const codes = <T extends readonly [string, ...string[]]>(values: T) =>
  z.array(z.enum(values)).default([]).transform((v) => [...new Set(v)]);

export const nutritionProfileSchema = z.object({
  goal: z.enum(NUTRITION_GOALS, { message: "Chọn mục tiêu dinh dưỡng." }),
  activityLevel: z.enum(ACTIVITY_LEVELS, { message: "Chọn mức độ vận động." }),
  dailyBudgetVnd: z
    .string()
    .optional()
    .transform((v, ctx) => {
      const digits = (v ?? "").replace(/[^\d]/g, "");
      if (!digits) return null;
      const n = Number(digits);
      if (n < 20_000 || n > 2_000_000) {
        ctx.addIssue({ code: "custom", message: "Ngân sách mỗi ngày cần từ 20.000đ đến 2.000.000đ, hoặc để trống." });
        return z.NEVER;
      }
      return n;
    }),
  eatingPattern: z.enum(EATING_PATTERNS, { message: "Chọn thói quen ăn uống." }),
  mealsPerDay: z.coerce
    .number({ message: "Chọn số bữa mỗi ngày." })
    .int()
    .min(2, "Chọn số bữa mỗi ngày.")
    .max(5, "Chọn số bữa mỗi ngày."),
  cookingTime: z.enum(COOKING_TIMES, { message: "Chọn thời gian nấu." }),
  dietType: z.enum(DIET_TYPES).default("none"),
  allergies: codes(ALLERGENS),
  allergyNotes: z
    .string()
    .trim()
    .max(200, "Ghi chú dị ứng tối đa 200 ký tự.")
    .optional()
    .transform((v) => v || null),
  restrictions: codes(RESTRICTIONS),
  likes: list(15),
  dislikes: list(20),
  healthFlags: codes(HEALTH_FLAGS),
});

export type NutritionProfileInput = z.infer<typeof nutritionProfileSchema>;

/** Bounds for user-edited targets: wide enough for real people, narrow enough to catch typos. */
export const targetsSchema = z
  .object({
    kcal: z.coerce.number({ message: "Nhập số calo." }).int().min(1000, "Calo cần từ 1.000 đến 5.000.").max(5000, "Calo cần từ 1.000 đến 5.000."),
    protein: z.coerce.number({ message: "Nhập đạm." }).int().min(30, "Đạm cần từ 30 đến 300 g.").max(300, "Đạm cần từ 30 đến 300 g."),
    carbs: z.coerce.number({ message: "Nhập tinh bột." }).int().min(50, "Tinh bột cần từ 50 đến 700 g.").max(700, "Tinh bột cần từ 50 đến 700 g."),
    fat: z.coerce.number({ message: "Nhập chất béo." }).int().min(20, "Chất béo cần từ 20 đến 200 g.").max(200, "Chất béo cần từ 20 đến 200 g."),
  })
  .refine((t) => Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal) <= t.kcal * 0.15, {
    message: "Tổng đạm, tinh bột, chất béo chưa khớp với số calo (chênh quá 15%). Kiểm tra lại các con số.",
  });
