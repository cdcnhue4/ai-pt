import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import type { LanguageModelV4 } from "@ai-sdk/provider";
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

/**
 * Two tiers of model chains. Google's free quota and capacity are per model, so listing
 * several Gemini models multiplies both before Groq (weakest at plan design) takes over.
 * - smart: plan design and coaching, where quality matters (AI_MODELS)
 * - fast:  bulk or simple work like translation (AI_FAST_MODELS)
 */
const CHAINS = {
  smart: {
    env: "AI_MODELS",
    fallback: "google:gemini-3.6-flash,google:gemini-3.5-flash,google:gemini-3.5-flash-lite,groq:openai/gpt-oss-120b",
  },
  fast: {
    env: "AI_FAST_MODELS",
    fallback: "google:gemini-3.5-flash-lite,google:gemini-3.5-flash,groq:openai/gpt-oss-120b",
  },
} as const;

export type ModelTier = keyof typeof CHAINS;

/** Models to try in order, skipping providers that have no API key configured. */
export function modelChain(tier: ModelTier = "smart"): ModelId[] {
  const { env, fallback } = CHAINS[tier];
  const ids = (process.env[env] ?? fallback)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean) as ModelId[];

  return ids.filter((id) => {
    const provider = id.split(":")[0] as ProviderId;
    const keyEnv = API_KEY_ENV[provider];
    if (!keyEnv) throw new Error(`${env}: unknown provider in "${id}"`);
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

type Attempt = { modelId: ModelId; abortSignal: AbortSignal };

/**
 * Runs `call` with each model in the chain until one succeeds. Free tiers fail
 * often (429 quota, 503 overload, hung requests, malformed JSON from a weaker
 * model), so any error moves on to the next model unless the caller aborted.
 *
 * Inside `call`, forward `abortSignal` to the AI SDK call (it carries the
 * per-model timeout) and pass `maxRetries: 1` (or 0); the default of 2 retries
 * with backoff wastes seconds on a model whose daily quota is gone.
 */
export async function withFallback<T>(
  call: (model: LanguageModel, attempt: Attempt) => Promise<T>,
  { tier = "smart", timeoutMs = 60_000, signal }: { tier?: ModelTier; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<{ result: T; modelId: ModelId }> {
  const errors: { modelId: ModelId; error: unknown }[] = [];

  for (const modelId of modelChain(tier)) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const result = await call(getModel(modelId), { modelId, abortSignal });
      return { result, modelId };
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn(`[ai] ${modelId} failed, trying next model:`, error instanceof Error ? error.message : error);
      errors.push({ modelId, error });
    }
  }

  throw new AllModelsFailedError(errors);
}

/**
 * One model that tries the chain in order, for streaming calls (chat) where
 * withFallback can't wrap the whole call. Quota (429) and overload (503) errors
 * are thrown when a request starts, before any token is streamed, so failing
 * over at doStream/doGenerate covers them. Errors mid-stream are not retried.
 */
export function fallbackModel(tier: ModelTier = "smart"): LanguageModelV4 {
  const chain = modelChain(tier).map((id) => ({ id, model: registry.languageModel(id) as LanguageModelV4 }));
  if (chain.length === 0) throw new AllModelsFailedError([]);

  async function firstThatStarts<T>(
    abortSignal: AbortSignal | undefined,
    call: (m: LanguageModelV4) => PromiseLike<T>,
  ) {
    const errors: { modelId: ModelId; error: unknown }[] = [];
    for (const { id, model } of chain) {
      try {
        return await call(model);
      } catch (error) {
        if (abortSignal?.aborted) throw error;
        console.warn(`[ai] ${id} failed, trying next model:`, error instanceof Error ? error.message : error);
        errors.push({ modelId: id, error });
      }
    }
    throw new AllModelsFailedError(errors);
  }

  return {
    specificationVersion: "v4",
    provider: "fallback",
    modelId: chain.map((c) => c.id).join(" > "),
    supportedUrls: chain[0].model.supportedUrls,
    doGenerate: (options) => firstThatStarts(options.abortSignal, (m) => m.doGenerate(options)),
    doStream: (options) => firstThatStarts(options.abortSignal, (m) => m.doStream(options)),
  };
}
