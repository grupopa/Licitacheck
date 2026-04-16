import { getAiResponseCacheStats } from "@/server/services/ai/ai-response-cache";

type AiMetricScope = "report" | "chat" | "assistant";
type AiMetricEvent =
  | "cache_hit"
  | "cache_miss"
  | "inflight_reuse"
  | "generated"
  | "failure";
type AiProviderOutcome = "success" | "failure" | "cooldown_skip";

type CounterState = {
  cacheHits: number;
  cacheMisses: number;
  inFlightReused: number;
  generated: number;
  failures: number;
  lastUpdatedAt: string | null;
};

type ProviderState = {
  attempts: number;
  successes: number;
  failures: number;
  cooldownSkips: number;
  cooldownUntilEpochMs: number;
  lastErrorCode: string | null;
  lastErrorAt: string | null;
  lastSuccessAt: string | null;
  lastUpdatedAt: string | null;
};

const startedAt = new Date().toISOString();

const state: Record<AiMetricScope, CounterState> = {
  report: {
    cacheHits: 0,
    cacheMisses: 0,
    inFlightReused: 0,
    generated: 0,
    failures: 0,
    lastUpdatedAt: null
  },
  chat: {
    cacheHits: 0,
    cacheMisses: 0,
    inFlightReused: 0,
    generated: 0,
    failures: 0,
    lastUpdatedAt: null
  },
  assistant: {
    cacheHits: 0,
    cacheMisses: 0,
    inFlightReused: 0,
    generated: 0,
    failures: 0,
    lastUpdatedAt: null
  }
};

const providerState: Record<AiMetricScope, Map<string, ProviderState>> = {
  report: new Map<string, ProviderState>(),
  chat: new Map<string, ProviderState>(),
  assistant: new Map<string, ProviderState>()
};

function getOrCreateProviderState(scope: AiMetricScope, provider: string) {
  const normalizedProvider = provider.trim().toLowerCase();
  const registry = providerState[scope];
  const existing = registry.get(normalizedProvider);

  if (existing) {
    return { normalizedProvider, target: existing };
  }

  const created: ProviderState = {
    attempts: 0,
    successes: 0,
    failures: 0,
    cooldownSkips: 0,
    cooldownUntilEpochMs: 0,
    lastErrorCode: null,
    lastErrorAt: null,
    lastSuccessAt: null,
    lastUpdatedAt: null
  };
  registry.set(normalizedProvider, created);

  return { normalizedProvider, target: created };
}

export function recordAiOrchestrationEvent(input: {
  scope: AiMetricScope;
  event: AiMetricEvent;
}) {
  const now = new Date().toISOString();
  const target = state[input.scope];

  if (input.event === "cache_hit") target.cacheHits += 1;
  if (input.event === "cache_miss") target.cacheMisses += 1;
  if (input.event === "inflight_reuse") target.inFlightReused += 1;
  if (input.event === "generated") target.generated += 1;
  if (input.event === "failure") target.failures += 1;

  target.lastUpdatedAt = now;
}

export function recordAiProviderOutcome(input: {
  scope: AiMetricScope;
  provider: string;
  outcome: AiProviderOutcome;
  cooldownMs?: number | null;
  errorCode?: string | null;
}) {
  const nowIso = new Date().toISOString();
  const { target } = getOrCreateProviderState(input.scope, input.provider);

  if (input.outcome === "success") {
    target.attempts += 1;
    target.successes += 1;
    target.lastSuccessAt = nowIso;
    target.cooldownUntilEpochMs = 0;
  } else if (input.outcome === "failure") {
    target.attempts += 1;
    target.failures += 1;
    target.lastErrorCode = input.errorCode?.trim() || "unknown";
    target.lastErrorAt = nowIso;
  } else {
    target.cooldownSkips += 1;
  }

  const cooldownMs = Number(input.cooldownMs ?? 0);

  if (Number.isFinite(cooldownMs) && cooldownMs > 0) {
    target.cooldownUntilEpochMs = Math.max(target.cooldownUntilEpochMs, Date.now() + cooldownMs);
  }

  target.lastUpdatedAt = nowIso;
}

function buildProviderSnapshot(scope: AiMetricScope) {
  const now = Date.now();

  return Array.from(providerState[scope].entries())
    .map(([provider, item]) => {
      const executedAttempts = item.successes + item.failures;
      return {
        provider,
        attempts: item.attempts,
        successes: item.successes,
        failures: item.failures,
        cooldownSkips: item.cooldownSkips,
        successRatePercent:
          executedAttempts > 0 ? Number(((item.successes / executedAttempts) * 100).toFixed(1)) : 0,
        cooldownRemainingMs: Math.max(0, item.cooldownUntilEpochMs - now),
        lastErrorCode: item.lastErrorCode,
        lastErrorAt: item.lastErrorAt,
        lastSuccessAt: item.lastSuccessAt,
        lastUpdatedAt: item.lastUpdatedAt
      };
    })
    .sort((left, right) => left.provider.localeCompare(right.provider));
}

export function getAiOrchestrationMetrics() {
  return {
    startedAt,
    report: { ...state.report },
    chat: { ...state.chat },
    assistant: { ...state.assistant },
    providerHealth: {
      report: buildProviderSnapshot("report"),
      chat: buildProviderSnapshot("chat"),
      assistant: buildProviderSnapshot("assistant")
    },
    cache: getAiResponseCacheStats()
  };
}
