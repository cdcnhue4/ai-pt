"use server";

import { refresh } from "next/cache";
import { requireUserId } from "@/lib/auth";
import { createThread } from "@/lib/coach/store";

/** Starts a fresh conversation; the page then loads it as the latest thread. */
export async function newConversation() {
  const userId = await requireUserId();
  await createThread(userId);
  refresh();
}
