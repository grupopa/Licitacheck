import {
  criticalKeywordList,
  normalizeMonitoringText,
  type UnifiedEvent,
  type UnifiedSeverity
} from "@/src/modules/monitoring-v2/models/unified-event.model";

const highKeywords = ["negociacao", "chat", "responder", "mensagem direta"];
const mediumKeywords = ["status", "atualizacao", "aviso", "informativo"];

export function classifySeverityFromMessage(message: string): UnifiedSeverity {
  const normalized = normalizeMonitoringText(message);

  if (criticalKeywordList.some((keyword) => normalized.includes(keyword))) {
    return "critical";
  }

  if (highKeywords.some((keyword) => normalized.includes(keyword))) {
    return "high";
  }

  if (mediumKeywords.some((keyword) => normalized.includes(keyword))) {
    return "medium";
  }

  return "low";
}

export function classifyUnifiedEvent(event: UnifiedEvent): UnifiedEvent {
  const inferredSeverity = classifySeverityFromMessage(event.message);
  const boostedSeverity =
    event.detectedCompany && inferredSeverity === "low" ? "medium" : inferredSeverity;

  return {
    ...event,
    severity: rankSeverity(event.severity) >= rankSeverity(boostedSeverity) ? event.severity : boostedSeverity
  };
}

function rankSeverity(value: UnifiedSeverity) {
  switch (value) {
    case "critical":
      return 4;
    case "high":
      return 3;
    case "medium":
      return 2;
    case "low":
    default:
      return 1;
  }
}
