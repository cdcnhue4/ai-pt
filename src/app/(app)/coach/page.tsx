import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui";
import { requireOnboardedProfile } from "@/lib/auth";
import { getOrCreateLatestThread, loadMessages } from "@/lib/coach/store";
import type { CoachUIMessage } from "@/lib/coach/tools";
import { CoachChat } from "./coach-chat";

export const metadata: Metadata = { title: "Coach – AI PT" };

export default function CoachPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[60vh]" />}>
      <Coach />
    </Suspense>
  );
}

async function Coach() {
  const profile = await requireOnboardedProfile();
  const threadId = await getOrCreateLatestThread(profile.id);
  const messages = (await loadMessages(threadId)) as CoachUIMessage[];

  // Keyed by thread so "new conversation" remounts the chat with empty state.
  return <CoachChat key={threadId} threadId={threadId} initialMessages={messages} name={profile.displayName} />;
}
