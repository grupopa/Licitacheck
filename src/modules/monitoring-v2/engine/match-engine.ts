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
  const cnpjDigits = onlyDigits(input.user.cnpj);

  if (cnpjDigits && normalized.includes(cnpjDigits)) {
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

  for (const keyword of input.user.matchKeywords) {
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
