import "server-only";
import { generateText, Output } from "ai";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { AllModelsFailedError, withFallback } from "@/lib/ai/models";
import { consumeAiQuota, DAILY_AI_LIMITS, QuotaExceededError } from "@/lib/ai/quota";
import type { OnboardedProfile } from "@/lib/auth";
import { dayKey } from "@/lib/dates";
import { db, schema } from "@/lib/db";
import type { Experience, Goal } from "@/lib/db/enums";
import { EQUIPMENT_BY_SETUP } from "@/lib/exercises";
import { EQUIPMENT_OPTIONS, EXPERIENCE_OPTIONS, GOAL_OPTIONS, SEX_LABEL } from "@/lib/profile";
import { PLAN_WEEKS, prescriptionForWeek } from "./progression";

// ---------------------------------------------------------------------------
// 1. Candidate exercises: filtered in SQL so the AI can only pick exercises we
//    have, that suit the user's equipment and level. Capped per muscle group to
//    keep the prompt within free-tier token limits (Groq: ~8k tokens/minute).
// ---------------------------------------------------------------------------

const LEVELS_FOR: Record<Experience, Experience[]> = {
  beginner: ["beginner"],
  intermediate: ["beginner", "intermediate"],
  advanced: ["beginner", "intermediate", "advanced"],
};

const LEVEL_RANK: Record<Experience, number> = { beginner: 0, intermediate: 1, advanced: 2 };

/** Stretching and cardio entries don't fit a sets × reps prescription, so they stay out of plans. */
function categoriesFor(goal: Goal, experience: Experience) {
  const categories = ["strength"];
  if (experience !== "beginner") categories.push("plyometrics");
  if (experience === "advanced" && goal === "strength") categories.push("powerlifting");
  return categories;
}

const MAX_PER_MUSCLE = 10;

type Candidate = Pick<
  typeof schema.exercises.$inferSelect,
  "id" | "level" | "equipment" | "mechanic" | "primaryMuscles"
>;

async function loadCandidates(profile: OnboardedProfile): Promise<Candidate[]> {
  const allowed = EQUIPMENT_BY_SETUP[profile.equipmentSetup];
  const equipmentFilter =
    allowed === "all"
      ? undefined
      : or(
          inArray(
            schema.exercises.equipment,
            allowed.filter((e): e is string => e !== null),
          ),
          isNull(schema.exercises.equipment),
        );

  const rows = await db
    .select({
      id: schema.exercises.id,
      level: schema.exercises.level,
      equipment: schema.exercises.equipment,
      mechanic: schema.exercises.mechanic,
      primaryMuscles: schema.exercises.primaryMuscles,
    })
    .from(schema.exercises)
    .where(
      and(
        inArray(schema.exercises.level, LEVELS_FOR[profile.experience]),
        inArray(schema.exercises.category, categoriesFor(profile.goal, profile.experience)),
        equipmentFilter,
      ),
    );

  // Compound and easier movements first, then keep the top few per muscle.
  rows.sort(
    (a, b) =>
      Number(b.mechanic === "compound") - Number(a.mechanic === "compound") ||
      LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
      a.id.localeCompare(b.id),
  );
  const perMuscle = new Map<string, number>();
  return rows.filter((row) => {
    const muscle = row.primaryMuscles[0];
    if (!muscle || muscle === "neck") return false;
    const count = perMuscle.get(muscle) ?? 0;
    if (count >= MAX_PER_MUSCLE) return false;
    perMuscle.set(muscle, count + 1);
    return true;
  });
}

// ---------------------------------------------------------------------------
// 2. Prompt and output schema. The AI designs ONE template week; progression.ts
//    expands it to the full block.
// ---------------------------------------------------------------------------

const daySchema = z.object({
  title: z.string().describe("Tên buổi tập, tiếng Việt, ví dụ: 'Thân trên – Đẩy'"),
  focus: z.string().describe("Các nhóm cơ chính của buổi, tiếng Việt"),
  exercises: z.array(
    z.object({
      exerciseId: z.string().describe("id chính xác từ danh sách bài tập được cung cấp"),
      sets: z.number().int().min(1).max(6),
      repsMin: z.number().int().min(1).max(30),
      repsMax: z.number().int().min(1).max(30),
      restSeconds: z.number().int().min(15).max(300),
      notes: z.string().describe("Lưu ý kỹ thuật ngắn bằng tiếng Việt, hoặc chuỗi rỗng"),
    }),
  ),
});

/** The day count goes into the JSON schema itself (minItems = maxItems), which models follow more reliably than prose. */
function templateSchema(daysPerWeek: number) {
  return z.object({
    title: z.string().describe("Tên lịch tập ngắn gọn, tiếng Việt, ví dụ: 'Tăng cơ 4 buổi – Thân trên/Thân dưới'"),
    notes: z.string().describe("2–4 câu lời khuyên chung bằng tiếng Việt: khởi động, kỹ thuật, nghỉ ngơi"),
    days: z.array(daySchema).length(daysPerWeek).describe(`Đúng ${daysPerWeek} buổi tập`),
  });
}

export type Template = z.infer<ReturnType<typeof templateSchema>>;

const REP_GUIDE: Record<Goal, string> = {
  lose_fat: "10–15 reps, nghỉ 45–60 giây, 3 set",
  build_muscle: "8–12 reps, nghỉ 60–90 giây, 3–4 set",
  strength: "bài compound 3–6 reps nghỉ 120–180 giây; bài phụ 6–10 reps nghỉ 90 giây; 3–5 set",
  endurance: "15–20 reps, nghỉ 30–45 giây, 2–3 set",
  general_fitness: "8–15 reps, nghỉ 60 giây, 3 set",
};

const SYSTEM_PROMPT = `Bạn là huấn luyện viên thể hình cá nhân (PT) giàu kinh nghiệm, soạn lịch tập an toàn và hiệu quả cho người tự tập.
Nhiệm vụ: thiết kế MỘT TUẦN TẬP MẪU. Hệ thống sẽ tự lặp lại 4 tuần và tăng dần độ khó, bạn không cần làm việc đó.

Quy tắc bắt buộc:
1. Số buổi trong tuần đúng bằng số buổi người dùng chọn.
2. CHỈ dùng exerciseId có trong danh sách bài tập, chép chính xác từng ký tự. Không tự nghĩ ra bài tập.
3. Số bài mỗi buổi theo thời lượng: 30 phút → 4 bài, 45 phút → 5, 60 phút → 6, 75 phút → 7, 90 phút → 8.
4. Mỗi buổi mở đầu bằng 1–2 bài compound (đa khớp), sau đó mới đến bài isolation (đơn khớp).
5. Cách chia buổi: 2–3 buổi/tuần → toàn thân mỗi buổi; 4 buổi → thân trên/thân dưới; 5 buổi → thân trên/thân dưới + đẩy/kéo/chân; 6 buổi → đẩy/kéo/chân × 2.
6. Bài phải đúng tên buổi: buổi Đẩy chỉ gồm ngực, vai, tay sau; buổi Kéo chỉ gồm lưng, xô, tay trước, cầu vai; buổi Chân gồm đùi trước, đùi sau, mông, bắp chân.
7. Mỗi buổi tối đa 2 bài cho cùng một nhóm cơ chính, và không dùng hai biến thể gần giống nhau của một động tác.
8. Cân bằng bài đẩy và kéo trong cả tuần; không tập nặng cùng một nhóm cơ lớn hai buổi liền nhau.
9. Người mới bắt đầu: ưu tiên động tác đơn giản, dễ học, 2–3 set mỗi bài.
10. Nếu người dùng có chấn thương: tránh hẳn bài gây áp lực lên vùng đó và nhắc trong phần notes.
11. Mọi trường văn bản (title, focus, notes) viết bằng tiếng Việt tự nhiên, ngắn gọn. Title của buổi KHÔNG ghi "Ngày 1", "Buổi 1".`;

function buildPrompt(profile: OnboardedProfile, candidates: Candidate[]) {
  const age = new Date().getFullYear() - profile.birthYear;
  const list = candidates
    .map((c) => `${c.id} | ${c.primaryMuscles.join(", ")} | ${c.equipment ?? "body only"} | ${c.mechanic ?? "-"}`)
    .join("\n");

  return `Thông tin người tập:
- Giới tính: ${SEX_LABEL[profile.sex]}, ${age} tuổi, cao ${profile.heightCm} cm, nặng ${profile.weightKg} kg
- Mục tiêu: ${GOAL_OPTIONS[profile.goal].label}
- Kinh nghiệm: ${EXPERIENCE_OPTIONS[profile.experience].label} (${EXPERIENCE_OPTIONS[profile.experience].hint})
- Nơi tập: ${EQUIPMENT_OPTIONS[profile.equipmentSetup].label}
- Số buổi mỗi tuần: ${profile.daysPerWeek}
- Thời lượng mỗi buổi: ${profile.sessionMinutes} phút
- Chấn thương / lưu ý sức khỏe: ${profile.injuries ?? "không có"}

Khuyến nghị số rep theo mục tiêu: ${REP_GUIDE[profile.goal]}.

Danh sách bài tập được phép dùng (id | nhóm cơ chính | dụng cụ | compound/isolation):
${list}

Hãy soạn ĐÚNG ${profile.daysPerWeek} buổi tập (mảng days có ${profile.daysPerWeek} phần tử).`;
}

// ---------------------------------------------------------------------------
// 3. Validation. A template that breaks the rules throws, which makes
//    withFallback try the next model instead of saving a bad plan.
// ---------------------------------------------------------------------------

const MIN_EXERCISES_PER_DAY = 3;
/** Weaker models stack variations of one movement (four curls in a row); keep the first two per muscle. */
const MAX_PER_MUSCLE_PER_DAY = 2;

function validateTemplate(template: Template, candidates: Candidate[], daysPerWeek: number): Template {
  if (template.days.length !== daysPerWeek) {
    throw new Error(`Expected ${daysPerWeek} days, got ${template.days.length}`);
  }

  const muscleOf = new Map(candidates.map((c) => [c.id, c.primaryMuscles[0]]));

  const days = template.days.map((day, i) => {
    const seen = new Set<string>();
    const perMuscle = new Map<string, number>();
    const exercises = day.exercises
      .filter((ex) => {
        const muscle = muscleOf.get(ex.exerciseId);
        if (!muscle || seen.has(ex.exerciseId)) return false;
        const count = perMuscle.get(muscle) ?? 0;
        if (count >= MAX_PER_MUSCLE_PER_DAY) return false;
        seen.add(ex.exerciseId);
        perMuscle.set(muscle, count + 1);
        return true;
      })
      .map((ex) => ({
        ...ex,
        repsMin: Math.min(ex.repsMin, ex.repsMax),
        repsMax: Math.max(ex.repsMin, ex.repsMax),
      }));
    if (exercises.length < MIN_EXERCISES_PER_DAY) {
      throw new Error(`Day ${i + 1} has only ${exercises.length} valid exercises`);
    }
    return { ...day, title: cleanDayTitle(day.title), exercises };
  });

  return { ...template, days };
}

/** The UI already shows "Buổi N", so drop numbering models add anyway ("Ngày 1 – ...", "... – Buổi 1", "... – S1"). */
function cleanDayTitle(title: string) {
  const cleaned = title
    .replace(/^\s*(ngày|buổi)\s*\d+\s*[–:-]\s*/i, "")
    .replace(/\s*[–-]\s*(ngày|buổi|s)\s*\d+\s*$/i, "")
    .trim();
  return cleaned || title.trim();
}

// ---------------------------------------------------------------------------
// 4. Entry point.
// ---------------------------------------------------------------------------

/** User-facing Vietnamese message for a generatePlan failure; logs the details server-side. */
export function planErrorMessage(error: unknown) {
  if (error instanceof QuotaExceededError) {
    return `Hôm nay bạn đã tạo lịch ${DAILY_AI_LIMITS.plan} lần. Hãy thử lại vào ngày mai.`;
  }
  console.error("[plan] generation failed", error instanceof AllModelsFailedError ? error.errors : error);
  return "AI đang quá tải nên chưa soạn được lịch. Vui lòng thử lại sau ít phút.";
}

/** Generates a new 4-week plan with AI, archives the previous active plan, and returns the new plan's id. */
export async function generatePlan(profile: OnboardedProfile): Promise<string> {
  await consumeAiQuota(profile.id, "plan");

  const candidates = await loadCandidates(profile);
  const prompt = buildPrompt(profile, candidates);

  const { result: template, modelId } = await withFallback(
    async (model, { abortSignal }) => {
      const { output } = await generateText({
        model,
        system: SYSTEM_PROMPT,
        prompt,
        output: Output.object({ schema: templateSchema(profile.daysPerWeek) }),
        // No retries: on an overloaded free tier the next model in the chain is faster than waiting.
        maxRetries: 0,
        abortSignal,
      });
      return validateTemplate(output, candidates, profile.daysPerWeek);
    },
    { timeoutMs: 90_000 },
  );

  return savePlan(profile, template, modelId);
}

/**
 * Expands a one-week template into the full block and makes it the user's
 * active plan, archiving the previous one. Separate from generatePlan so test
 * fixtures can save a fixed template without spending AI quota.
 */
export async function savePlan(
  profile: Pick<OnboardedProfile, "id" | "goal">,
  template: Template,
  aiModel: string | null,
): Promise<string> {
  return db.transaction(async (tx) => {
    await tx
      .update(schema.plans)
      .set({ status: "archived" })
      .where(and(eq(schema.plans.userId, profile.id), eq(schema.plans.status, "active")));

    const [plan] = await tx
      .insert(schema.plans)
      .values({
        userId: profile.id,
        title: template.title,
        goal: profile.goal,
        weeks: PLAN_WEEKS,
        startDate: dayKey(new Date()),
        aiModel,
        notes: template.notes,
      })
      .returning({ id: schema.plans.id });

    const dayRows = Array.from({ length: PLAN_WEEKS }, (_, w) =>
      template.days.map((day, d) => ({
        planId: plan.id,
        week: w + 1,
        dayIndex: d + 1,
        title: day.title,
        focus: day.focus,
      })),
    ).flat();
    const insertedDays = await tx
      .insert(schema.planDays)
      .values(dayRows)
      .returning({ id: schema.planDays.id, week: schema.planDays.week, dayIndex: schema.planDays.dayIndex });

    const exerciseRows = insertedDays.flatMap((day) =>
      template.days[day.dayIndex - 1].exercises.map((ex, position) => ({
        planDayId: day.id,
        exerciseId: ex.exerciseId,
        position,
        ...prescriptionForWeek(ex, day.week, position),
        restSeconds: ex.restSeconds,
        notes: ex.notes || null,
      })),
    );
    await tx.insert(schema.planExercises).values(exerciseRows);

    return plan.id;
  });
}
