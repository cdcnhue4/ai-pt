import "./load-env";
import { generateText } from "ai";
import { getModel, modelChain } from "../src/lib/ai/models";

// Checks every model in AI_MODELS separately, so you can see which API keys
// work and how fast each model answers in Vietnamese.

const chain = modelChain();
if (chain.length === 0) {
  console.error("No AI model configured. Add GOOGLE_GENERATIVE_AI_API_KEY and/or GROQ_API_KEY to .env.local.");
  process.exit(1);
}

async function main() {
  for (const modelId of chain) {
    const started = Date.now();
    try {
      const { text } = await generateText({
        model: getModel(modelId),
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(30_000),
        prompt: "Bạn là huấn luyện viên thể hình. Gợi ý 1 bài khởi động 30 giây, trả lời 1 câu tiếng Việt.",
      });
      console.log(`✅ ${modelId} (${Date.now() - started}ms): ${text.trim()}`);
    } catch (error) {
      console.log(`❌ ${modelId}: ${error instanceof Error ? error.message : error}`);
    }
  }
}

main();
