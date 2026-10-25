import type { schema } from "@/lib/db";

type EquipmentSetup = (typeof schema.equipmentSetupEnum.enumValues)[number];

const IMAGE_BASE_URL = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

/** `images` in the DB holds dataset-relative paths like "Air_Bike/0.jpg". */
export function exerciseImageUrl(path: string) {
  return IMAGE_BASE_URL + path;
}

/**
 * Dataset `equipment` values usable with each setup. `null` (no equipment
 * listed) counts as bodyweight. Gym has no filter.
 */
export const EQUIPMENT_BY_SETUP: Record<EquipmentSetup, (string | null)[] | "all"> = {
  gym: "all",
  home_dumbbells: [null, "body only", "dumbbell", "bands", "exercise ball", "foam roll"],
  bodyweight: [null, "body only"],
};

export const EQUIPMENT_SETUP_LABEL: Record<EquipmentSetup, string> = {
  gym: "Phòng gym",
  home_dumbbells: "Tại nhà (có tạ đơn / dây kháng lực)",
  bodyweight: "Không dụng cụ",
};

export const MUSCLE_LABEL: Record<string, string> = {
  abdominals: "Cơ bụng",
  abductors: "Cơ dạng hông",
  adductors: "Cơ khép đùi",
  biceps: "Tay trước",
  calves: "Bắp chân",
  chest: "Ngực",
  forearms: "Cẳng tay",
  glutes: "Mông",
  hamstrings: "Đùi sau",
  lats: "Xô",
  "lower back": "Lưng dưới",
  "middle back": "Lưng giữa",
  neck: "Cổ",
  quadriceps: "Đùi trước",
  shoulders: "Vai",
  traps: "Cầu vai",
  triceps: "Tay sau",
};
