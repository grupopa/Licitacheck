import {
  normalizeMonitoringText,
  type MonitoringUserContext,
  type UnifiedDetectionType,
  type UnifiedEvent
} from "@/src/modules/monitoring-v2/models/unified-event.model";

type MatchResult = {
  detectedCompany: boolean;
  detectedBy: UnifiedDetectionType;
};

export function detectEventRelevance(input: {
  event: UnifiedEvent;
  user: MonitoringUserContext;
}): MatchResult {
  const normalized = input.event.normalizedMessage || normalizeMonitoringText(input.event.message);
  const normalizedDigits = onlyDigits(normalized);
  const cnpjDigits = onlyDigits(input.user.cnpj);

  if (cnpjDigits && normalizedDigits.includes(cnpjDigits)) {
    return {
      detectedCompany: true,
      detectedBy: "cnpj"
    };
  }

  const normalizedCompany = normalizeMonitoringText(input.user.companyName ?? "");
  if (normalizedCompany && normalized.includes(normalizedCompany)) {
    return {
      detectedCompany: true,
      detectedBy: "name"
    };
  }

  for (const keyword of mergeKeywords(input)) {
    const normalizedKeyword = normalizeMonitoringText(keyword);
    if (normalizedKeyword && normalized.includes(normalizedKeyword)) {
      return {
        detectedCompany: true,
        detectedBy: "keyword"
      };
    }
  }

  return {
    detectedCompany: input.event.detectedCompany,
    detectedBy: input.event.detectedBy
  };
}

export function applyMatchEngine(input: {
  events: UnifiedEvent[];
  user: MonitoringUserContext;
  includeNonMatched?: boolean;
}) {
  const includeNonMatched = input.includeNonMatched ?? false;

  return input.events
    .map((event) => {
      const match = detectEventRelevance({ event, user: input.user });
      return {
        ...event,
        detectedCompany: match.detectedCompany,
        detectedBy: match.detectedBy
      };
    })
    .filter((event) => includeNonMatched || event.detectedCompany);
}

function onlyDigits(value: string | undefined) {
  if (!value) {
    return "";
  }

  return value.replace(/\D+/g, "");
}

function mergeKeywords(input: {
  event: UnifiedEvent;
  user: MonitoringUserContext;
}) {
  const extraKeywords = readRawMatchKeywords(input.event.rawData);
  return Array.from(new Set([...input.user.matchKeywords, ...extraKeywords]));
}

function readRawMatchKeywords(rawData: unknown) {
  if (!rawData || typeof rawData !== "object") {
    return [] as string[];
  }

  const matchKeywords = (rawData as { matchKeywords?: unknown }).matchKeywords;
  if (!Array.isArray(matchKeywords)) {
    return [];
  }

  return matchKeywords
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 30);
}
