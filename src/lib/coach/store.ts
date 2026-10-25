import "server-only";
import type { UIMessage } from "ai";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";

// Chat persistence. Messages are stored in the AI SDK UIMessage shape (parts
// as jsonb) so the client can replay them as-is. Message ids are UUIDs
// generated on both ends, so they double as the primary key.

const { chatThreads, chatMessages } = schema;

export type CoachMessage = UIMessage;

/** The user's most recent thread, creating the first one on demand. */
export async function getOrCreateLatestThread(userId: string) {
  const [latest] = await db
    .select({ id: chatThreads.id })
    .from(chatThreads)
    .where(eq(chatThreads.userId, userId))
    .orderBy(desc(chatThreads.updatedAt))
    .limit(1);
  if (latest) return latest.id;
  return createThread(userId);
}

export async function createThread(userId: string) {
  const [thread] = await db.insert(chatThreads).values({ userId }).returning({ id: chatThreads.id });
  return thread.id;
}

export async function ownsThread(userId: string, threadId: string) {
  const [row] = await db
    .select({ id: chatThreads.id })
    .from(chatThreads)
    .where(and(eq(chatThreads.id, threadId), eq(chatThreads.userId, userId)))
    .limit(1);
  return Boolean(row);
}

/** The newest `limit` messages of a thread, oldest first. */
export async function loadMessages(threadId: string, limit = 40): Promise<CoachMessage[]> {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.threadId, threadId))
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);
  return rows.reverse().map((r) => ({ id: r.id, role: r.role, parts: r.parts as CoachMessage["parts"] }));
}

/** Inserts new messages and updates ones already stored (an assistant message can grow across steps). */
export async function saveMessages(threadId: string, messages: CoachMessage[]) {
  const rows = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ id: m.id, threadId, role: m.role as "user" | "assistant", parts: m.parts }));
  if (rows.length === 0) return;

  for (const row of rows) {
    await db
      .insert(chatMessages)
      .values(row)
      .onConflictDoUpdate({ target: chatMessages.id, set: { parts: row.parts } });
  }
  await db.update(chatThreads).set({ updatedAt: new Date() }).where(eq(chatThreads.id, threadId));
}

export async function setThreadTitleIfEmpty(threadId: string, title: string) {
  const [thread] = await db.select({ title: chatThreads.title }).from(chatThreads).where(eq(chatThreads.id, threadId));
  if (!thread?.title)
    await db
      .update(chatThreads)
      .set({ title: title.slice(0, 80) })
      .where(eq(chatThreads.id, threadId));
}
