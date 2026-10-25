import "./load-env";
import { randomUUID } from "node:crypto";
import { getOrCreateLatestThread } from "../src/lib/coach/store";
import { signInSmokeUser } from "./smoke-auth";

// Sends one message to the coach as the smoke-test user and prints the
// streamed reply, including tool calls and their results. Costs real AI quota.
//
//   npm run coach:try -- "Hôm nay mình đau gối, đổi bài squat ở buổi 1 giúp mình"
//   npm run coach:try -- "..." https://ai-pt-theta.vercel.app

const [text = "Chào Coach, tuần này mình nên tập gì?", base = "http://localhost:3000"] = process.argv.slice(2);

async function main() {
  const { userId, cookie } = await signInSmokeUser();
  const threadId = await getOrCreateLatestThread(userId);

  const started = Date.now();
  const res = await fetch(`${base.replace(/\/$/, "")}/api/coach`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ threadId, message: { id: randomUUID(), role: "user", parts: [{ type: "text", text }] } }),
  });
  console.log(`> ${text}\nHTTP ${res.status}`);
  if (!res.ok || !res.body) {
    console.log(await res.text());
    process.exit(1);
  }

  // UI message stream = server-sent events, one JSON chunk per "data:" line.
  let buffer = "";
  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    buffer += decoder.decode(r.value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
      const chunk = JSON.parse(line.slice(6));
      if (chunk.type === "text-delta") process.stdout.write(chunk.delta);
      else if (chunk.type === "tool-input-available")
        console.log(`\n[tool] ${chunk.toolName}(${JSON.stringify(chunk.input)})`);
      else if (chunk.type === "tool-output-available")
        console.log(`[tool result] ${JSON.stringify(chunk.output).slice(0, 300)}`);
      else if (chunk.type === "error") console.log(`\n[error] ${chunk.errorText}`);
    }
  }
  console.log(`\n(${((Date.now() - started) / 1000).toFixed(1)}s)`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
