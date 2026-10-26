import type { ActivityLevel, NutritionGoal, Sex } from "@/lib/db/enums";
import { ACTIVITY_OPTIONS, HEALTH_FLAG_LABEL, NUTRITION_GOAL_OPTIONS, type HealthFlag } from "./profile";

// Daily calorie and macro estimates for healthy adults.
//
// Method (all published, widely used in sports nutrition):
// - Resting energy: Mifflin–St Jeor equation (Mifflin et al., Am J Clin Nutr 1990).
// - Daily energy: resting × activity factor (1.2–1.9, the standard PAL multipliers).
// - Fat loss: deficit of 20% of daily energy, capped at 500 kcal, never below the
//   resting estimate or 1,500 kcal (men) / 1,200 kcal (women).
// - Muscle gain: surplus of 10%, capped at 300 kcal ("lean bulk").
// - Protein: 1.2–1.8 g/kg (ISSN position stand, 2017), on a reference weight capped
//   at BMI 25 so overweight users aren't told to eat excessive protein.
// - Fat: 25% of calories, at least 0.6 g/kg. Carbohydrate: the remainder.
//
// Safety: under 18, or any reported health circumstance, disables deficits and
// surpluses (maintenance only); kidney disease also caps protein at 0.8 g/kg.
// These are estimates; the UI says so and lets the user override them.

export type TargetInput = {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: NutritionGoal;
  healthFlags: HealthFlag[];
};

export type Targets = { kcal: number; protein: number; carbs: number; fat: number };

export type TargetResult = Targets & {
  bmr: number;
  tdee: number;
  /** kcal added (+) or removed (−) for the goal. */
  adjustment: number;
  /** True when safety rules overrode the goal (minor or health circumstance). */
  restricted: boolean;
  /** Vietnamese sentences explaining how the numbers were reached. */
  explanation: string[];
  /** Vietnamese warnings the UI must show prominently. */
  warnings: string[];
};

const MIN_KCAL: Record<Sex, number> = { male: 1500, female: 1200 };
const PROTEIN_PER_KG: Record<NutritionGoal, number> = {
  gain_muscle: 1.8,
  lose_fat: 1.8,
  maintain: 1.4,
  general_health: 1.2,
};

export function mifflinStJeor({ sex, age, heightCm, weightKg }: Pick<TargetInput, "sex" | "age" | "heightCm" | "weightKg">) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === "male" ? 5 : -161);
}

/** Body weight used for protein: actual weight, or the weight at BMI 25 if heavier. */
export function referenceWeight(heightCm: number, weightKg: number) {
  const m = heightCm / 100;
  return Math.min(weightKg, 25 * m * m);
}

const round10 = (v: number) => Math.round(v / 10) * 10;

export function calculateTargets(input: TargetInput): TargetResult {
  const bmr = mifflinStJeor(input);
  const factor = ACTIVITY_OPTIONS[input.activityLevel].factor;
  const tdee = bmr * factor;
  const explanation: string[] = [];
  const warnings: string[] = [];

  const minor = input.age < 18;
  const restricted = minor || input.healthFlags.length > 0;
  if (minor) {
    warnings.push(
      "Bạn dưới 18 tuổi: cơ thể còn phát triển nên ứng dụng không đặt mức ăn thiếu hay ăn dư. Hãy hỏi ý kiến bác sĩ hoặc chuyên gia dinh dưỡng trước khi thay đổi chế độ ăn.",
    );
  }
  if (input.healthFlags.length > 0) {
    const names = input.healthFlags.map((f) => HEALTH_FLAG_LABEL[f].toLowerCase()).join(", ");
    warnings.push(
      `Bạn có lưu ý sức khỏe (${names}). Con số dưới đây chỉ là mức duy trì để tham khảo, không thay cho tư vấn của bác sĩ hoặc chuyên gia dinh dưỡng. Hãy hỏi họ trước khi ăn kiêng.`,
    );
  }

  let adjustment = 0;
  if (!restricted && input.goal === "lose_fat") {
    const floor = Math.max(MIN_KCAL[input.sex], bmr);
    const wanted = Math.min(0.2 * tdee, 500);
    adjustment = -Math.max(0, Math.min(wanted, tdee - floor));
  } else if (!restricted && input.goal === "gain_muscle") {
    adjustment = Math.min(0.1 * tdee, 300);
  }
  // Never prescribe below the floor, even at maintenance (very small, sedentary users).
  const kcal = round10(Math.max(tdee + adjustment, Math.min(MIN_KCAL[input.sex], tdee)));

  const refWeight = referenceWeight(input.heightCm, input.weightKg);
  let proteinPerKg = PROTEIN_PER_KG[input.goal];
  if (input.healthFlags.includes("kidney")) proteinPerKg = 0.8;
  // Protein never above 35% of calories.
  const protein = Math.round(Math.min(proteinPerKg * refWeight, (kcal * 0.35) / 4));
  const fat = Math.round(Math.max(0.25 * kcal, 0.6 * refWeight * 9) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));

  const fmt = (v: number) => Math.round(v).toLocaleString("vi-VN");
  explanation.push(
    `Năng lượng lúc nghỉ ≈ ${fmt(bmr)} kcal (công thức Mifflin–St Jeor, dựa trên giới tính, tuổi, chiều cao, cân nặng).`,
    `Nhân hệ số vận động ${factor.toLocaleString("vi-VN")} (${ACTIVITY_OPTIONS[input.activityLevel].label.toLowerCase()}) → nhu cầu mỗi ngày ≈ ${fmt(tdee)} kcal.`,
  );
  if (adjustment < 0) {
    explanation.push(
      `Mục tiêu ${NUTRITION_GOAL_OPTIONS[input.goal].label.toLowerCase()}: bớt ${fmt(-adjustment)} kcal (tối đa 20% và 500 kcal, không thấp hơn năng lượng lúc nghỉ). Giảm khoảng 0,3–0,5 kg mỗi tuần là tốc độ an toàn.`,
    );
  } else if (adjustment > 0) {
    explanation.push(
      `Mục tiêu tăng cơ: thêm ${fmt(adjustment)} kcal (khoảng 10%) để tăng cân chậm, hạn chế tích mỡ.`,
    );
  } else {
    explanation.push("Giữ ở mức duy trì, không thêm hay bớt calo.");
  }
  explanation.push(
    input.healthFlags.includes("kidney")
      ? "Đạm giới hạn 0,8 g/kg vì bạn có bệnh thận. Hãy làm theo hướng dẫn của bác sĩ nếu khác."
      : `Đạm ${proteinPerKg.toLocaleString("vi-VN")} g/kg × ${fmt(refWeight)} kg${refWeight < input.weightKg ? " (cân nặng tham chiếu ở BMI 25)" : ""}; chất béo khoảng 25% calo; phần còn lại là tinh bột.`,
    "Đây là ước tính. Cơ thể mỗi người khác nhau: theo dõi cân nặng 2–3 tuần rồi điều chỉnh nếu cần.",
  );

  return { kcal, protein, carbs, fat, bmr: Math.round(bmr), tdee: Math.round(tdee), adjustment: Math.round(adjustment), restricted, explanation, warnings };
}
