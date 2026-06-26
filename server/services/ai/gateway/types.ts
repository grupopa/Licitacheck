export type AiUseCaseKind =
  | "edital-extraction"
  | "decision-explanation"
  | "chat-rag"
  | "price-suggestion"
  | "opportunity-fit"
  | "impugnation-draft"
  | "appeal-draft"
  | "proposal-draft"
  | "contract-clause-review"
  | "next-action"
  | "smart-search"
  | "summary"
  | "risk-analysis";

export type AiUseCase<TInput = unknown> = {
  kind: AiUseCaseKind;
  input: TInput;
  tenantId: string;
  planTier: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  maxTokens?: number;
  temperature?: number;
  providerOverride?: AiProviderName;
};

export type AiProviderName = "openai" | "groq" | "gemini" | "ollama" | "deepseek" | "ai-lab";

export type AiResult<TContent = string> = {
  content: TContent;
  citations: AiCitation[];
  reasoning?: string[];
  tokensIn: number;
  tokensOut: number;
  costCents: number;
  model: string;
  provider: AiProviderName;
  cacheHit: boolean;
  guardrails: AiGuardrailResult;
  durationMs: number;
};

export type AiCitation = {
  documentId: string;
  section: string;
  excerpt: string;
};

export type AiGuardrailResult = {
  rejected?: boolean;
  reason?: string;
  inputSanitized?: boolean;
  outputValid?: boolean;
  citationMatch?: boolean;
};

export type AiError = {
  code: AiErrorCode;
  message: string;
  provider?: AiProviderName;
  retryable: boolean;
  details?: unknown;
};

export type AiErrorCode =
  | "PROVIDER_UNAVAILABLE"
  | "RATE_LIMITED"
  | "INVALID_INPUT"
  | "GUARDRAIL_REJECTED"
  | "CACHE_MISS"
  | "TIMEOUT"
  | "BUDGET_EXCEEDED"
  | "UNKNOWN";

export type AiProviderConfig = {
  name: AiProviderName;
  apiKey?: string;
  baseUrl?: string;
  maxConcurrent: number;
  timeoutMs: number;
  costPerMillionInputTokens: number;
  costPerMillionOutputTokens: number;
};

export type AiRouterDecision = {
  provider: AiProviderName;
  model: string;
  reason: string;
};

export type AiMetricsSnapshot = {
  totalCalls: number;
  totalTokensIn: number;
  totalTokensOut: number;
  totalCostCents: number;
  cacheHitRate: number;
  avgDurationMs: number;
  providerBreakdown: Record<AiProviderName, {
    calls: number;
    errors: number;
    avgDurationMs: number;
  }>;
};
