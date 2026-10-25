import { z } from "zod";
import {
  EQUIPMENT_SETUPS,
  EXPERIENCES,
  GOALS,
  SEXES,
  type EquipmentSetup,
  type Experience,
  type Goal,
  type Sex,
} from "@/lib/db/enums";

// Onboarding fields: validation shared by the form and its Server Action, plus
// the Vietnamese labels the UI and the AI prompt use. Imported by client code,
// so it must not import the database layer.

export const SEX_LABEL: Record<Sex, string> = { male: "Nam", female: "Nữ" };

export const GOAL_OPTIONS: Record<Goal, { label: string; hint: string }> = {
  lose_fat: { label: "Giảm mỡ", hint: "Giảm cân, săn chắc hơn" },
  build_muscle: { label: "Tăng cơ", hint: "To hơn, cơ bắp rõ hơn" },
  strength: { label: "Tăng sức mạnh", hint: "Nâng nặng hơn" },
  endurance: { label: "Sức bền", hint: "Tập lâu hơn, ít mệt hơn" },
  general_fitness: { label: "Khỏe mạnh tổng quát", hint: "Duy trì thói quen vận động" },
};

export const EXPERIENCE_OPTIONS: Record<Experience, { label: string; hint: string }> = {
  beginner: { label: "Mới bắt đầu", hint: "Chưa tập hoặc tập dưới 6 tháng" },
  intermediate: { label: "Đã có kinh nghiệm", hint: "Tập đều 6 tháng – 2 năm" },
  advanced: { label: "Lâu năm", hint: "Tập đều trên 2 năm" },
};

export const EQUIPMENT_OPTIONS: Record<EquipmentSetup, { label: string; hint: string }> = {
  gym: { label: "Phòng gym", hint: "Đủ tạ, máy, cáp" },
  home_dumbbells: { label: "Tại nhà có dụng cụ", hint: "Tạ đơn, dây kháng lực" },
  bodyweight: { label: "Không dụng cụ", hint: "Chỉ dùng trọng lượng cơ thể" },
};

export const DAYS_PER_WEEK = [2, 3, 4, 5, 6] as const;
export const SESSION_MINUTES = [30, 45, 60, 75, 90] as const;

const currentYear = new Date().getFullYear();
const num = (min: number, max: number, message: string) =>
  z.coerce.number({ message }).int(message).min(min, message).max(max, message);

export const onboardingSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(50)
    .optional()
    .transform((v) => v || null),
  sex: z.enum(SEXES, { message: "Chọn giới tính." }),
  birthYear: num(currentYear - 90, currentYear - 13, "Năm sinh không hợp lệ (cần từ 13 tuổi)."),
  heightCm: num(120, 230, "Chiều cao cần từ 120 đến 230 cm."),
  weightKg: z.coerce.number().min(30, "Cân nặng cần từ 30 đến 250 kg.").max(250, "Cân nặng cần từ 30 đến 250 kg."),
  goal: z.enum(GOALS, { message: "Chọn mục tiêu." }),
  experience: z.enum(EXPERIENCES, { message: "Chọn kinh nghiệm tập." }),
  equipmentSetup: z.enum(EQUIPMENT_SETUPS, { message: "Chọn nơi tập." }),
  daysPerWeek: num(2, 6, "Chọn số buổi mỗi tuần."),
  sessionMinutes: num(30, 90, "Chọn thời lượng mỗi buổi."),
  injuries: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
  disclaimer: z.literal("on", { message: "Bạn cần xác nhận lưu ý sức khỏe." }),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
