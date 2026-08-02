import { logger } from "@/server/infra/logging/logger";
import { resolveAiRoute } from "./router";
import { validateInput, validateOutput } from "./guardrails";
import { computeCacheKey, getCached, setCache } from "./cache";
import { recordMetric } from "./metrics";
import type {
  AiUseCase,
  AiResult,
  AiError,
  AiProviderName,
  AiMetricsSnapshot,
} from "./types";

export type { AiUseCase, AiResult, AiError, AiProviderName, AiMetricsSnapshot };

const gatewayLogger = logger.child({ scope: "ai-gateway" });

export async function callAi<TInput = unknown, TContent = string>(
  useCase: AiUseCase<TInput>,
  handler: (input: TInput, model: string, provider: AiProviderName) => Promise<{
    content: TContent;
    citations?: Array<{ documentId: string; section: string; excerpt: string }>;
    tokensIn?: number;
    tokensOut?: number;
  }>
): Promise<AiResult<TContent>> {
  const startTime = Date.now();

  const inputValidation = validateInput(useCase);
  if (inputValidation.rejected) {
    const error: AiError = {
      code: "GUARDRAIL_REJECTED",
      message: inputValidation.reason ?? "Input rejected by guardrails.",
      retryable: false,
    };
    throw error;
  }

  const cacheKey = computeCacheKey(useCase.input, useCase.kind);
  const cached = getCached(cacheKey);
  if (cached) {
    gatewayLogger.info("AI cache hit", { kind: useCase.kind, provider: cached.provider });
    recordMetric({
      provider: cached.provider as AiProviderName,
      tokensIn: cached.tokensIn,
      tokensOut: cached.tokensOut,
      costCents: 0,
      durationMs: Date.now() - startTime,
      cacheHit: true,
      error: false,
      timestamp: Date.now(),
    });

    return {
      content: cached.content as TContent,
      citations: cached.citations as AiResult["citations"],
      tokensIn: cached.tokensIn,
      tokensOut: cached.tokensOut,
      costCents: 0,
      model: cached.model,
      provider: cached.provider as AiProviderName,
      cacheHit: true,
      guardrails: { outputValid: true, citationMatch: true },
      durationMs: Date.now() - startTime,
    };
  }

  const route = resolveAiRoute(useCase);

  gatewayLogger.info("AI call starting", {
    kind: useCase.kind,
    provider: route.provider,
    model: route.model,
    tenantId: useCase.tenantId,
  });

  try {
    const result = await handler(useCase.input, route.model, route.provider);

    const outputValidation = validateOutput(
      typeof result.content === "string" ? result.content : JSON.stringify(result.content),
      result.citations ?? []
    );

    const tokensIn = result.tokensIn ?? 0;
    const tokensOut = result.tokensOut ?? 0;
    const costCents = estimateCostCents(route.provider, tokensIn, tokensOut);
    const durationMs = Date.now() - startTime;

    setCache(cacheKey, {
      content: typeof result.content === "string" ? result.content : JSON.stringify(result.content),
      citations: result.citations ?? [],
      model: route.model,
      provider: route.provider,
      tokensIn,
      tokensOut,
      costCents,
      storedAt: Date.now(),
    });

    recordMetric({
      provider: route.provider,
      tokensIn,
      tokensOut,
      costCents,
      durationMs,
      cacheHit: false,
      error: false,
      timestamp: Date.now(),
    });

    return {
      content: result.content,
      citations: result.citations ?? [],
      tokensIn,
      tokensOut,
      costCents,
      model: route.model,
      provider: route.provider,
      cacheHit: false,
      guardrails: outputValidation,
      durationMs,
    };
  } catch (error) {
    recordMetric({
      provider: route.provider,
      tokensIn: 0,
      tokensOut: 0,
      costCents: 0,
      durationMs: Date.now() - startTime,
      cacheHit: false,
      error: true,
      timestamp: Date.now(),
    });

    gatewayLogger.error("AI call failed", {
      kind: useCase.kind,
      provider: route.provider,
      error: error instanceof Error ? error.message : String(error),
    });

    throw error;
  }
}

function estimateCostCents(provider: AiProviderName, tokensIn: number, tokensOut: number): number {
  const rates: Record<string, { input: number; output: number }> = {
    openai: { input: 2.5, output: 10 },
    groq: { input: 0.05, output: 0.1 },
    gemini: { input: 0.075, output: 0.3 },
    deepseek: { input: 0.14, output: 0.28 },
    ollama: { input: 0, output: 0 },
    "ai-lab": { input: 0, output: 0 },
  };

  const rate = rates[provider] ?? { input: 0, output: 0 };
  const inputCost = (tokensIn / 1_000_000) * rate.input;
  const outputCost = (tokensOut / 1_000_000) * rate.output;
  return Math.ceil((inputCost + outputCost) * 100);
}

export { getMetricsSnapshot } from "./metrics";
export { resolveAiRoute } from "./router";
export { clearCache, getCacheStats } from "./cache";
