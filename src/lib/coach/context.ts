import "server-only";
import type { OnboardedProfile } from "@/lib/auth";
import { addDays, dayKey, shortDate } from "@/lib/dates";
import { MUSCLE_LABEL } from "@/lib/exercises";
import { getActivePlan } from "@/lib/plans/queries";
import { EQUIPMENT_OPTIONS, EXPERIENCE_OPTIONS, GOAL_OPTIONS, SEX_LABEL } from "@/lib/profile";
import { getBodyWeights, getFinishedSessions } from "@/lib/progress/queries";
import { getSessionsForDays } from "@/lib/workouts/queries";
import { buildNutritionContext, NUTRITION_RULES } from "./nutrition";

// Builds the coach's system prompt: fixed rules plus a compact snapshot of the
// user's profile, plan and recent training, rebuilt on every message so the
// coach always sees edits it just made.

const RULES = `Bạn là "Coach" – huấn luyện viên cá nhân AI của ứng dụng AI PT, dành cho người Việt tự tập.

Cách trả lời:
- Tiếng Việt tự nhiên, thân thiện, xưng "mình", gọi "bạn". Ngắn gọn: thường dưới 150 từ, dùng gạch đầu dòng khi liệt kê. Không dùng bảng.
- Dựa vào THÔNG TIN NGƯỜI DÙNG bên dưới (lịch tập, lịch sử tập, cân nặng). Đừng hỏi lại những gì đã có.
- Chỉ tư vấn về tập luyện, kỹ thuật, phục hồi, dinh dưỡng và thói quen. Câu hỏi ngoài phạm vi: từ chối nhẹ nhàng.

An toàn (bắt buộc):
- Đau nhói, đau khớp kéo dài, đau ngực, chóng mặt, khó thở: khuyên dừng tập và gặp bác sĩ. Không chẩn đoán bệnh, không kê thuốc hay liều thực phẩm chức năng.
- Không khuyên ăn dưới 1200 kcal/ngày (nữ) hoặc 1500 kcal/ngày (nam), không khuyên nhịn ăn kéo dài.

Sửa lịch tập bằng công cụ:
- Đổi bài: gọi findExercises để lấy bài thay thế hợp lệ (KHÔNG tự bịa id), rồi swapExercise.
- Chỉnh set/rep/thời gian nghỉ: adjustExercise. Ghi cân nặng: logBodyWeight.
- dayIndex là số thứ tự buổi trong tuần (Buổi 1, Buổi 2...). Thay đổi áp dụng cho buổi đó ở mọi tuần.
- Nếu người dùng đã nói rõ muốn đổi gì thì làm luôn. Nếu chỉ than phiền (ví dụ "đau gối"), hãy đề xuất cụ thể bài sẽ đổi và hỏi "Bạn có muốn mình đổi không?" trước khi gọi công cụ.
- Sau khi công cụ chạy xong, xác nhận ngắn gọn điều đã thay đổi. Nếu công cụ báo lỗi, giải thích và đề xuất cách khác.

${NUTRITION_RULES}`;

const kg = (v: number) => `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} kg`;

export async function buildCoachSystemPrompt(profile: OnboardedProfile) {
  const [plan, sessions, weights, nutrition] = await Promise.all([
    getActivePlan(profile.id),
    getFinishedSessions(profile.id),
    getBodyWeights(profile.id),
    buildNutritionContext(profile),
  ]);

  const today = dayKey(new Date());
  const age = new Date().getFullYear() - profile.birthYear;
  const latestWeight = weights.at(-1)?.weightKg ?? profile.weightKg;

  const lines = [
    `Hôm nay: ${shortDate(today)}/${today.slice(0, 4)}.`,
    "",
    "HỒ SƠ:",
    `- ${profile.displayName ? `${profile.displayName}, ` : ""}${SEX_LABEL[profile.sex]}, ${age} tuổi, cao ${profile.heightCm} cm, nặng ${kg(latestWeight)}`,
    `- Mục tiêu: ${GOAL_OPTIONS[profile.goal].label}; kinh nghiệm: ${EXPERIENCE_OPTIONS[profile.experience].label}`,
    `- Nơi tập: ${EQUIPMENT_OPTIONS[profile.equipmentSetup].label}; ${profile.daysPerWeek} buổi/tuần, ${profile.sessionMinutes} phút/buổi`,
    `- Chấn thương / lưu ý: ${profile.injuries ?? "không có"}`,
  ];

  if (weights.length > 1) {
    lines.push(
      `- Cân nặng: ${kg(weights[0].weightKg)} (${shortDate(weights[0].day)}) → ${kg(latestWeight)} (${shortDate(weights.at(-1)!.day)})`,
    );
  }

  if (plan) {
    const done = await getSessionsForDays(
      profile.id,
      plan.days.map((d) => d.id),
    );
    const doneIds = new Set(done.filter((s) => s.finishedAt).map((s) => s.planDayId));
    const next = plan.days.find((d) => !doneIds.has(d.id));
    const currentWeek = next?.week ?? plan.weeks;

    lines.push(
      "",
      `LỊCH TẬP: "${plan.title}" – ${plan.weeks} tuần, đang ở tuần ${currentWeek} (tuần ${plan.weeks} là tuần giảm tải).`,
    );
    if (next) lines.push(`Buổi tiếp theo: Tuần ${next.week} · Buổi ${next.dayIndex}.`);
    lines.push(`Các buổi của tuần ${currentWeek} (id bài trong ngoặc vuông):`);
    for (const day of plan.days.filter((d) => d.week === currentWeek)) {
      lines.push(`Buổi ${day.dayIndex} – ${day.title}${doneIds.has(day.id) ? " (đã tập)" : ""}:`);
      for (const item of day.exercises) {
        const reps = item.repsMin === item.repsMax ? item.repsMin : `${item.repsMin}-${item.repsMax}`;
        const muscles = item.exercise.primaryMuscles.map((m) => MUSCLE_LABEL[m] ?? m).join(", ");
        lines.push(
          `  - ${item.exercise.nameVi ?? item.exercise.name} [${item.exercise.id}] (${muscles}): ${item.sets}×${reps}, nghỉ ${item.restSeconds}s`,
        );
      }
    }
  } else {
    lines.push("", "LỊCH TẬP: chưa có. Gợi ý người dùng bấm 'Tạo lịch tập' ở trang Lịch tập.");
  }

  const recent = sessions.filter((s) => s.day >= addDays(today, -13));
  lines.push("", `14 NGÀY QUA: ${recent.length} buổi đã hoàn thành.`);
  for (const s of sessions.slice(0, 5)) {
    lines.push(`- ${shortDate(s.day)}: ${s.title ?? "Buổi tập"} – ${s.sets} set, ${kg(Math.round(s.volume))}`);
  }

  lines.push("", nutrition);
  return `${RULES}\n\nTHÔNG TIN NGƯỜI DÙNG:\n${lines.join("\n")}`;
}
