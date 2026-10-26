import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  validateUIMessages,
} from "ai";
import { z } from "zod";
import { AllModelsFailedError, fallbackModel } from "@/lib/ai/models";
import { consumeAiQuota, DAILY_AI_LIMITS, QuotaExceededError } from "@/lib/ai/quota";
import { getProfile, getUserId, type OnboardedProfile } from "@/lib/auth";
import { buildCoachSystemPrompt } from "@/lib/coach/context";
import { loadMessages, ownsThread, saveMessages, setThreadTitleIfEmpty } from "@/lib/coach/store";
import { coachTools, type CoachUIMessage } from "@/lib/coach/tools";

// Coach chat endpoint. The client sends only its newest message; history comes
// from the database, so a tampered client can't rewrite past turns.

export const maxDuration = 60;

const body = z.object({
  threadId: z.uuid(),
  message: z.object({
    id: z.uuid(),
    role: z.literal("user"),
    parts: z.array(z.object({ type: z.string() }).loose()).min(1),
  }),
});

/** Plain-text error body; useChat surfaces it as error.message. */
const fail = (message: string, status: number) => new Response(message, { status });

export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return fail("Bạn cần đăng nhập lại.", 401);
  const profile = await getProfile(userId);
  if (!profile?.onboardedAt) return fail("Hãy hoàn thành phần thông tin trước.", 403);

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Yêu cầu không hợp lệ.", 400);
  const { threadId } = parsed.data;
  const incoming = parsed.data.message as CoachUIMessage;
  if (!(await ownsThread(userId, threadId))) return fail("Không tìm thấy cuộc trò chuyện.", 404);

  try {
    await consumeAiQuota(userId, "chat");
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      return fail(`Hôm nay bạn đã hỏi Coach ${DAILY_AI_LIMITS.chat} lần. Hẹn bạn ngày mai nhé!`, 429);
    }
    throw error;
  }

  const tools = coachTools(profile as OnboardedProfile);
  const history = (await loadMessages(threadId, 30)).filter((m) => m.id !== incoming.id);

  // Stored history should always validate; if a schema change ever breaks it, carry on without it.
  let messages: CoachUIMessage[];
  try {
    messages = await validateUIMessages<CoachUIMessage>({ messages: [...history, incoming], tools });
  } catch (error) {
    console.error("[coach] stored history failed validation, dropping it", error);
    messages = await validateUIMessages<CoachUIMessage>({ messages: [incoming], tools });
  }

  await saveMessages(threadId, [incoming]);
  const text = incoming.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .join(" ")
    .trim();
  if (text) await setThreadTitleIfEmpty(threadId, text);

  const system = await buildCoachSystemPrompt(profile as OnboardedProfile);
  const modelMessages = await convertToModelMessages(messages);

  const stream = createUIMessageStream<CoachUIMessage>({
    originalMessages: messages,
    generateId: () => crypto.randomUUID(),
    execute: async ({ writer }) => {
      const result = streamText({
        model: fallbackModel("smart"),
        system,
        messages: modelMessages,
        tools,
        // Room for: look something up → (search) → edit → confirm in text.
        stopWhen: isStepCount(6),
        maxRetries: 0,
        abortSignal: req.signal,
      });
      writer.merge(toUIMessageStream({ stream: result.stream, tools, sendFinish: false }));

      // Weaker fallback models sometimes stop right after a tool result without
      // saying anything. Ask once more, tools disabled, so the user always gets a reply.
      const finalStep = await result.finalStep;
      if (!finalStep.text.trim()) {
        const followUp = streamText({
          model: fallbackModel("smart"),
          system,
          messages: [...modelMessages, ...(await result.responseMessages)],
          tools,
          toolChoice: "none",
          maxRetries: 0,
          abortSignal: req.signal,
        });
        writer.merge(toUIMessageStream({ stream: followUp.stream, tools, sendStart: false }));
      } else {
        writer.write({ type: "finish" });
      }
    },
    onEnd: async ({ messages: all }) => {
      await saveMessages(threadId, all.slice(messages.length - 1));
    },
    onError: (error) => {
      console.error("[coach] stream failed", error instanceof AllModelsFailedError ? error.errors : error);
      return error instanceof AllModelsFailedError
        ? "Coach đang quá tải, bạn thử lại sau ít phút nhé."
        : "Có lỗi xảy ra, bạn thử gửi lại nhé.";
    },
  });

  return createUIMessageStreamResponse({ stream });
}
