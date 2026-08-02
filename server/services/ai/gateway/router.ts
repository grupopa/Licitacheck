import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/infra/logging/logger";
import type {
  AiUseCase,
  AiProviderName,
  AiRouterDecision,
  AiProviderConfig,
} from "./types";

const routerLogger = logger.child({ scope: "ai-router" });

const PROVIDER_CONFIGS: AiProviderConfig[] = [
  {
    name: "groq",
    maxConcurrent: 10,
    timeoutMs: 30_000,
    costPerMillionInputTokens: 0.05,
    costPerMillionOutputTokens: 0.1,
  },
  {
    name: "gemini",
    maxConcurrent: 5,
    timeoutMs: 60_000,
    costPerMillionInputTokens: 0.075,
    costPerMillionOutputTokens: 0.3,
  },
  {
    name: "openai",
    maxConcurrent: 5,
    timeoutMs: 60_000,
    costPerMillionInputTokens: 2.5,
    costPerMillionOutputTokens: 10,
  },
  {
    name: "deepseek",
    maxConcurrent: 3,
    timeoutMs: 90_000,
    costPerMillionInputTokens: 0.14,
    costPerMillionOutputTokens: 0.28,
  },
  {
    name: "ollama",
    maxConcurrent: 2,
    timeoutMs: 120_000,
    costPerMillionInputTokens: 0,
    costPerMillionOutputTokens: 0,
  },
];

const USE_CASE_PROVIDER_PREFERENCES: Record<string, AiProviderName[]> = {
  "edital-extraction": ["groq", "gemini", "openai"],
  "decision-explanation": ["openai", "groq", "gemini"],
  "chat-rag": ["groq", "openai", "gemini"],
  "price-suggestion": ["groq", "gemini"],
  "opportunity-fit": ["groq", "gemini"],
  "impugnation-draft": ["openai", "groq"],
  "appeal-draft": ["openai", "groq"],
  "proposal-draft": ["openai", "groq"],
  "contract-clause-review": ["openai", "groq"],
  "next-action": ["groq", "gemini"],
  "smart-search": ["groq", "gemini"],
  "summary": ["groq", "gemini"],
  "risk-analysis": ["openai", "groq", "gemini"],
};

const PLAN_TIER_BUDGET_CENTS: Record<string, number> = {
  FREE_TRIAL: 50,
  STARTER: 200,
  PRO: 1000,
  ENTERPRISE: 5000,
};

function isProviderAvailable(name: AiProviderName): boolean {
  switch (name) {
    case "openai":
      return !isBlank(serverEnv.OPENAI_API_KEY);
    case "groq":
      return !isBlank(serverEnv.GROQ_API_KEY);
    case "gemini":
      return !isBlank(serverEnv.GEMINI_API_KEY);
    case "deepseek":
      return !isBlank(serverEnv.DEEPSEEK_API_KEY);
    case "ollama":
      return !isBlank(serverEnv.OLLAMA_BASE_URL);
    case "ai-lab":
      return !isBlank(serverEnv.AI_LAB_API_KEY);
    default:
      return false;
  }
}

function isBlank(value: string | undefined): boolean {
  return !value || value.trim().length === 0;
}

export function resolveAiRoute(useCase: AiUseCase): AiRouterDecision {
  if (useCase.providerOverride) {
    const config = PROVIDER_CONFIGS.find((p) => p.name === useCase.providerOverride);
    return {
      provider: useCase.providerOverride,
      model: getDefaultModel(useCase.providerOverride),
      reason: "Explicit provider override",
    };
  }

  const preferences = USE_CASE_PROVIDER_PREFERENCES[useCase.kind] ?? ["groq", "gemini"];
  const budgetCents = PLAN_TIER_BUDGET_CENTS[useCase.planTier] ?? 200;

  for (const providerName of preferences) {
    if (!isProviderAvailable(providerName)) continue;

    const config = PROVIDER_CONFIGS.find((p) => p.name === providerName);
    if (!config) continue;

    const estimatedCost = estimateCostCents(config, useCase.maxTokens ?? 4096);
    if (estimatedCost > budgetCents) {
      routerLogger.debug("Provider exceeds budget", {
        provider: providerName,
        estimatedCost,
        budgetCents,
        useCase: useCase.kind,
      });
      continue;
    }

    routerLogger.info("AI route selected", {
      provider: providerName,
      model: getDefaultModel(providerName),
      useCase: useCase.kind,
      reason: "Best available within budget",
    });

    return {
      provider: providerName,
      model: getDefaultModel(providerName),
      reason: `Best available for ${useCase.kind} within ${useCase.planTier} budget`,
    };
  }

  routerLogger.warn("No provider available, falling back to groq", {
    useCase: useCase.kind,
  });

  return {
    provider: "groq",
    model: "llama-3.3-70b-versatile",
    reason: "Fallback — no provider available within budget",
  };
}

function getDefaultModel(provider: AiProviderName): string {
  switch (provider) {
    case "openai":
      return "gpt-4o-mini";
    case "groq":
      return "llama-3.3-70b-versatile";
    case "gemini":
      return "gemini-2.0-flash";
    case "deepseek":
      return "deepseek-chat";
    case "ollama":
      return "llama3.2";
    case "ai-lab":
      return "ai-lab-default";
    default:
      return "unknown";
  }
}

function estimateCostCents(config: AiProviderConfig, maxTokens: number): number {
  const inputCost = (maxTokens / 1_000_000) * config.costPerMillionInputTokens;
  const outputCost = (maxTokens / 1_000_000) * config.costPerMillionOutputTokens;
  return Math.ceil((inputCost + outputCost) * 100);
}

export function getProviderConfig(name: AiProviderName): AiProviderConfig | undefined {
  return PROVIDER_CONFIGS.find((p) => p.name === name);
}
