import "server-only";
import { tool, type InferUITools, type UIDataTypes, type UIMessage } from "ai";
import { z } from "zod";
import type { OnboardedProfile } from "@/lib/auth";
import { saveBodyWeight } from "@/lib/body-metrics";
import { MUSCLE_LABEL } from "@/lib/exercises";
import { adjustExercise, findExercises, swapExercise } from "@/lib/plans/edit";
import { nutritionTools } from "./nutrition";

const MUSCLES = Object.keys(MUSCLE_LABEL) as [string, ...string[]];

/** Tools bound to one signed-in user; every write goes through plans/edit.ts or lib/nutrition, which re-validate. */
export function coachTools(profile: OnboardedProfile) {
  return {
    findExercises: tool({
      description:
        "Tìm bài tập thay thế cho một nhóm cơ, đã lọc theo dụng cụ người dùng có. Luôn gọi trước swapExercise để lấy id hợp lệ.",
      inputSchema: z.object({
        muscle: z.enum(MUSCLES).describe(
          `Nhóm cơ chính (tiếng Anh): ${Object.entries(MUSCLE_LABEL)
            .map(([k, v]) => `${k}=${v}`)
            .join(", ")}`,
        ),
      }),
      execute: async ({ muscle }) => ({ exercises: await findExercises(profile, muscle) }),
    }),

    swapExercise: tool({
      description: "Đổi một bài trong một buổi của lịch tập (áp dụng cho buổi đó ở mọi tuần, giữ nguyên set/rep).",
      inputSchema: z.object({
        dayIndex: z.number().int().min(1).max(7).describe("Số thứ tự buổi trong tuần, ví dụ 2 cho Buổi 2"),
        currentExerciseId: z.string().describe("id bài đang có trong buổi đó"),
        newExerciseId: z.string().describe("id bài thay thế, lấy từ findExercises"),
      }),
      execute: (input) => swapExercise(profile, input),
    }),

    adjustExercise: tool({
      description:
        "Chỉnh số set, khoảng rep hoặc thời gian nghỉ của một bài trong một buổi (mọi tuần, giữ tiến độ tăng dần). CHỈ truyền những trường cần đổi; trường không đổi thì bỏ trống.",
      inputSchema: z.object({
        dayIndex: z.number().int().min(1).max(7),
        exerciseId: z.string(),
        week: z
          .number()
          .int()
          .min(1)
          .max(8)
          .describe("Tuần mà các con số set/rep bạn đưa ra áp dụng — tuần hiện tại trong THÔNG TIN NGƯỜI DÙNG"),
        sets: z.number().int().min(1).max(6).optional(),
        repsMin: z.number().int().min(1).max(30).optional(),
        repsMax: z.number().int().min(1).max(30).optional(),
        restSeconds: z.number().int().min(15).max(300).optional(),
      }),
      execute: (input) => adjustExercise(profile, input),
    }),

    logBodyWeight: tool({
      description: "Ghi cân nặng hôm nay của người dùng (kg).",
      inputSchema: z.object({ weightKg: z.number().min(30).max(250) }),
      execute: async ({ weightKg }) => {
        await saveBodyWeight(profile.id, weightKg);
        return { ok: true as const, summary: `Đã ghi cân nặng hôm nay: ${weightKg.toLocaleString("vi-VN")} kg` };
      },
    }),

    ...nutritionTools(profile),
  };
}

export type CoachTools = ReturnType<typeof coachTools>;
export type CoachUIMessage = UIMessage<unknown, UIDataTypes, InferUITools<CoachTools>>;
