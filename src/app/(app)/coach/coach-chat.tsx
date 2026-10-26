"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useRef, useState, useTransition, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Markdown from "react-markdown";
import { cx } from "@/components/ui";
import type { CoachUIMessage } from "@/lib/coach/tools";
import { newConversation } from "./actions";

const SUGGESTIONS = [
  "Hôm nay mình hơi đau gối, nên tập thế nào?",
  "Hôm nay tôi còn thiếu bao nhiêu protein?",
  "Gợi ý bữa tối phù hợp với những gì tôi đã ăn",
  "Làm sao để Bench Press đúng kỹ thuật?",
  "Tuần này chế độ ăn của tôi có nhất quán không?",
];

export function CoachChat({
  threadId,
  initialMessages,
  name,
}: {
  threadId: string;
  initialMessages: CoachUIMessage[];
  name: string | null;
}) {
  const [input, setInput] = useState("");
  const [resetting, startReset] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, error, regenerate, clearError } = useChat<CoachUIMessage>({
    id: threadId,
    messages: initialMessages,
    // UUIDs double as primary keys in chat_messages.
    generateId: () => crypto.randomUUID(),
    transport: new DefaultChatTransport({
      api: "/api/coach",
      // History lives in the database; send only the new message.
      prepareSendMessagesRequest: ({ messages }) => ({ body: { threadId, message: messages.at(-1) } }),
    }),
  });

  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    clearError();
    sendMessage({ text: trimmed });
    setInput("");
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a line (desktop). Mobile keyboards use the send button.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(input);
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-11rem)] flex-col sm:min-h-[calc(100dvh-7rem)]">
      <div className="flex items-center justify-between pb-3">
        <h1 className="text-2xl font-bold">Coach</h1>
        {messages.length > 0 && (
          <button
            type="button"
            disabled={busy || resetting}
            onClick={() => startReset(() => newConversation())}
            className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted disabled:opacity-50"
          >
            {resetting ? "Đang tạo..." : "+ Cuộc trò chuyện mới"}
          </button>
        )}
      </div>

      <div className="flex-1 space-y-4 pb-4">
        {messages.length === 0 && (
          <div className="space-y-4 py-6">
            <p className="text-lg">
              Chào{name ? ` ${name}` : " bạn"} 👋 Mình là Coach. Mình đã xem lịch tập và lịch sử tập của bạn. Hỏi mình
              bất cứ điều gì về tập luyện, hoặc nhờ mình đổi bài trong lịch.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-xl border border-border bg-card px-4 py-3 text-left text-sm hover:border-primary"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <Message key={message.id} message={message} />
        ))}

        {status === "submitted" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <span className="size-2 animate-pulse rounded-full bg-primary" />
            Coach đang suy nghĩ...
          </div>
        )}

        {error && (
          <div role="alert" className="space-y-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            <p>{friendlyError(error)}</p>
            <button type="button" onClick={() => regenerate()} className="font-semibold underline">
              Thử lại
            </button>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <form
        onSubmit={onSubmit}
        className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 border-t border-border bg-background/95 px-4 pt-3 pb-3 backdrop-blur sm:bottom-0 sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-end gap-2">
          <label htmlFor="coach-input" className="sr-only">
            Tin nhắn cho Coach
          </label>
          <textarea
            id="coach-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={2000}
            placeholder="Hỏi Coach..."
            className="max-h-36 min-h-12 flex-1 resize-none rounded-xl border border-border bg-card px-3 py-3 text-base outline-none [field-sizing:content] focus:border-primary focus:ring-2 focus:ring-primary/30"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Gửi"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-xl text-primary-foreground disabled:opacity-40"
          >
            ↑
          </button>
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          Coach là AI nên có thể sai. Không thay thế lời khuyên của bác sĩ.
        </p>
      </form>
    </div>
  );
}

function friendlyError(error: Error) {
  // The API answers with plain Vietnamese text for expected failures (quota, auth).
  const text = error.message?.trim();
  if (text && text.length < 200 && !text.startsWith("{") && !/fetch|network/i.test(text)) return text;
  return "Không gửi được tin nhắn. Kiểm tra mạng rồi thử lại nhé.";
}

function Message({ message }: { message: CoachUIMessage }) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 whitespace-pre-wrap text-primary-foreground">
          {text}
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-[92%] space-y-2">
      {message.parts.map((part, i) => {
        switch (part.type) {
          case "text":
            return part.text.trim() ? (
              <div key={i} className="coach-markdown rounded-2xl rounded-bl-md bg-card px-4 py-3 shadow-sm">
                <Markdown>{part.text}</Markdown>
              </div>
            ) : null;
          case "tool-findExercises":
            return part.state === "output-available" ? null : <ToolNote key={i}>Đang tìm bài thay thế...</ToolNote>;
          case "tool-getNutritionDay":
          case "tool-searchFoods":
          case "tool-suggestMeals":
          case "tool-weeklyNutritionSummary":
            return part.state === "output-available" ? null : <ToolNote key={i}>Đang xem dữ liệu dinh dưỡng...</ToolNote>;
          case "tool-swapExercise":
          case "tool-adjustExercise":
          case "tool-logBodyWeight":
          case "tool-logFood":
          case "tool-replaceMealPlanItem":
            return <ToolResult key={i} part={part} />;
          default:
            return null;
        }
      })}
    </div>
  );
}

type EditPart = Extract<
  CoachUIMessage["parts"][number],
  { type: "tool-swapExercise" | "tool-adjustExercise" | "tool-logBodyWeight" | "tool-logFood" | "tool-replaceMealPlanItem" }
>;

const TOOL_ICON: Record<EditPart["type"], string> = {
  "tool-swapExercise": "🔁",
  "tool-adjustExercise": "⚙️",
  "tool-logBodyWeight": "⚖️",
  "tool-logFood": "🍽️",
  "tool-replaceMealPlanItem": "🔁",
};

function ToolResult({ part }: { part: EditPart }) {
  if (part.state === "output-error") return <ToolNote error>Không thực hiện được thay đổi.</ToolNote>;
  if (part.state !== "output-available") return <ToolNote>Đang cập nhật...</ToolNote>;

  const output = part.output;
  if (!output.ok) return <ToolNote error>{output.error}</ToolNote>;
  return (
    <p className="flex gap-2 rounded-xl border border-primary/40 bg-accent px-3 py-2 text-sm text-accent-foreground">
      <span aria-hidden>{TOOL_ICON[part.type]}</span>
      <span>{output.summary}</span>
    </p>
  );
}

function ToolNote({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <p className={cx("px-1 text-sm", error ? "text-danger" : "animate-pulse text-muted-foreground")}>{children}</p>
  );
}
