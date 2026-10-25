import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { createProviderRegistry, type LanguageModel } from "ai";

// Every AI call goes through this file. Switching provider (e.g. to a paid
// Claude model later) is a change to AI_MODELS in .env.local, not to code.

const registry = createProviderRegistry({ google, groq });

type ProviderId = "google" | "groq";
export type ModelId = `${ProviderId}:${string}`;

const API_KEY_ENV: Record<ProviderId, string> = {
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  groq: "GROQ_API_KEY",
};

/** Free-tier friendly default: Gemini first, Groq when Gemini's quota runs out. */
const DEFAULT_MODELS = "google:gemini-2.5-flash,groq:openai/gpt-oss-120b";

/** Models to try in order, skipping providers that have no API key configured. */
export function modelChain(): ModelId[] {
  const ids = (process.env.AI_MODELS ?? DEFAULT_MODELS)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as ModelId[];

  return ids.filter((id) => {
    const provider = id.split(":")[0] as ProviderId;
    const keyEnv = API_KEY_ENV[provider];
    if (!keyEnv) throw new Error(`AI_MODELS: unknown provider in "${id}"`);
    return Boolean(process.env[keyEnv]);
  });
}

export function getModel(modelId: ModelId): LanguageModel {
  return registry.languageModel(modelId);
}

export class AllModelsFailedError extends Error {
  constructor(readonly errors: { modelId: ModelId; error: unknown }[]) {
    super(
      errors.length === 0
        ? "No AI model is configured. Set GOOGLE_GENERATIVE_AI_API_KEY or GROQ_API_KEY in .env.local."
        : `All AI models failed: ${errors.map((e) => e.modelId).join(", ")}`,
    );
    this.name = "AllModelsFailedError";
  }
}

/**
 * Runs `call` with each model in the chain until one succeeds. Free tiers fail
 * often (429 quota, 503 overload, malformed JSON from a weaker model), so any
 * error except an abort moves on to the next model.
 *
 * Pass `maxRetries: 1` (or 0) to the AI SDK call inside `call`; the default of
 * 2 retries with backoff wastes seconds on a model whose daily quota is gone.
 */
export async function withFallback<T>(
  call: (model: LanguageModel, modelId: ModelId) => Promise<T>,
): Promise<{ result: T; modelId: ModelId }> {
  const errors: { modelId: ModelId; error: unknown }[] = [];

  for (const modelId of modelChain()) {
    try {
      const result = await call(getModel(modelId), modelId);
      return { result, modelId };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
      console.warn(`[ai] ${modelId} failed, trying next model:`, error instanceof Error ? error.message : error);
      errors.push({ modelId, error });
    }
  }

  throw new AllModelsFailedError(errors);
}
