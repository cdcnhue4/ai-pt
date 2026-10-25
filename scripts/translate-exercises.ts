import "./load-env";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generateText, Output } from "ai";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { AllModelsFailedError, withFallback } from "../src/lib/ai/models";
import { db, schema } from "../src/lib/db";

// Translates exercise names and instructions to Vietnamese with the "fast"
// model chain. Results go to data/exercises.vi.json (committed, so a fresh DB
// can be seeded without calling AI again) and straight into the DB.
//
// Resumable: exercises already in the JSON file are skipped, so when the free
// quota runs out just run it again later.
//   npm run db:translate              translate everything left
//   npm run db:translate -- 3         only 3 batches (for a quick check)

const VI_PATH = "data/exercises.vi.json";
const BATCH_SIZE = 12;

type Source = { id: string; name: string; instructions: string[]; category: string; level: string };
type Translation = { name: string; instructions: string[] };

const SYSTEM_PROMPT = `Bạn dịch dữ liệu bài tập thể hình từ tiếng Anh sang tiếng Việt cho một ứng dụng PT dành cho người Việt.

Tên bài (name):
- LUÔN dịch sang tiếng Việt, ngắn gọn, theo cách người tập gym ở Việt Nam thường gọi. Không được trả lại nguyên tên tiếng Anh.
- CHỈ giữ nguyên tiếng Anh cho đúng các thuật ngữ sau: Squat, Deadlift, Plank, Lunge, Push-up, Pull-up, Chin-up, Bench Press, Burpee, Crunch, Sit-up, Dip, Skull Crusher, Good Morning, Hip Thrust. Mọi từ còn lại (dụng cụ, tư thế, biến thể, hướng) đều phải dịch.
- Dụng cụ: barbell → thanh đòn, dumbbell → tạ đơn, kettlebell → tạ ấm, cable → cáp, machine → máy, band → dây kháng lực, EZ bar → thanh EZ, Smith machine → máy Smith, exercise ball → bóng tập.
- Động tác: curl → cuốn tạ (không dùng "cuộn"), battling ropes → đánh dây thừng, hammer curl → cuốn tạ búa, raise (vai) → nâng tạ, calf raise → nhón bắp chân, shrug → nhún vai, row → chèo/kéo, fly/flye → ép (ngực) hoặc dang (vai sau), press → đẩy, extension → duỗi, alternate/alternating → luân phiên, incline → dốc lên, decline → dốc xuống, seated → ngồi, standing → đứng, lying → nằm.
- Hiểu đúng động tác trước khi dịch: "Air Bike" là gập bụng đạp xe → "Gập bụng đạp xe"; "Shoulder Raise" không phải nhún vai.
- Ví dụ: "Barbell Bench Press - Medium Grip" → "Bench Press thanh đòn – tay vừa"; "Dumbbell Lunges" → "Lunge với tạ đơn"; "Alternate Hammer Curl" → "Cuốn tạ búa luân phiên"; "Seated Calf Raise" → "Nhón bắp chân ngồi máy"; "Back Flyes - With Bands" → "Dang tay vai sau với dây kháng lực".

Hướng dẫn (instructions):
- Dịch từng bước, GIỮ ĐÚNG SỐ BƯỚC và thứ tự như bản gốc.
- Câu mệnh lệnh ngắn, tự nhiên, xưng "bạn" khi cần. "starting position" → "tư thế bắt đầu", "repetitions" → "số lần (rep)".
- Không thêm hoặc bớt nội dung, giữ nguyên số liệu.

Trả về đúng id của từng bài như đầu vào.`;

const outputSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      instructions: z.array(z.string()),
    }),
  ),
});

/** Exercises that plans actually use come first, so a partial run still covers the common ones. */
function priority(e: Source) {
  const category = e.category === "strength" ? 0 : e.category === "plyometrics" ? 1 : 2;
  const level = e.level === "beginner" ? 0 : e.level === "intermediate" ? 1 : 2;
  return category * 10 + level;
}

async function translateBatch(batch: Source[]) {
  const input = JSON.stringify(batch.map(({ id, name, instructions }) => ({ id, name, instructions })));
  const { result, modelId } = await withFallback(
    async (model, { abortSignal }) => {
      const { output } = await generateText({
        model,
        system: SYSTEM_PROMPT,
        prompt: input,
        output: Output.object({ schema: outputSchema }),
        maxRetries: 0,
        abortSignal,
      });
      return output.items;
    },
    { tier: "fast", timeoutMs: 120_000 },
  );

  // Keep only well-formed translations; anything else stays untranslated and is retried next run.
  const byId = new Map(batch.map((e) => [e.id, e]));
  const good = result.filter((t) => {
    const source = byId.get(t.id);
    return source && t.name.trim() && t.instructions.length === source.instructions.length;
  });
  return { good, modelId };
}

async function main() {
  const maxBatches = Number(process.argv[2]) || Infinity;
  const sources: Source[] = JSON.parse(readFileSync("data/exercises.json", "utf8"));
  const vi: Record<string, Translation> = existsSync(VI_PATH) ? JSON.parse(readFileSync(VI_PATH, "utf8")) : {};

  const todo = sources.filter((e) => !vi[e.id]).sort((a, b) => priority(a) - priority(b));
  console.log(`${Object.keys(vi).length}/${sources.length} đã dịch, còn ${todo.length}.`);

  for (let i = 0, n = 0; i < todo.length && n < maxBatches; i += BATCH_SIZE, n++) {
    const batch = todo.slice(i, i + BATCH_SIZE);
    const started = Date.now();
    let translated;
    try {
      translated = await translateBatch(batch);
    } catch (error) {
      if (error instanceof AllModelsFailedError) {
        console.error("\nTất cả model đều lỗi hoặc hết quota. Đã lưu phần dịch xong; chạy lại sau để dịch tiếp.");
        break;
      }
      throw error;
    }

    for (const t of translated.good) {
      vi[t.id] = { name: t.name.trim(), instructions: t.instructions.map((s) => s.trim()) };
      await db
        .update(schema.exercises)
        .set({ nameVi: vi[t.id].name, instructionsVi: vi[t.id].instructions })
        .where(eq(schema.exercises.id, t.id));
    }
    // Sorted keys keep git diffs readable between runs.
    const sorted = Object.fromEntries(Object.entries(vi).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(VI_PATH, JSON.stringify(sorted, null, 2) + "\n");

    const sample = translated.good[0];
    console.log(
      `[${Object.keys(vi).length}/${sources.length}] +${translated.good.length}/${batch.length} ` +
        `(${translated.modelId}, ${((Date.now() - started) / 1000).toFixed(1)}s)` +
        (sample ? `  ví dụ: ${batch.find((b) => b.id === sample.id)!.name} → ${sample.name}` : ""),
    );
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
