import { createHash, randomUUID } from "node:crypto";

export type UnifiedEventSource = "api" | "email" | "session";

export type UnifiedEventType = "chat" | "status" | "notification" | "email";

export type UnifiedDetectionType = "cnpj" | "name" | "keyword" | "unknown";

export type UnifiedSeverity = "critical" | "high" | "medium" | "low";

export type UnifiedEvent = {
  id: string;
  source: UnifiedEventSource;
  portal: string;
  eventType: UnifiedEventType;
  title?: string;
  description?: string;
  message: string;
  normalizedMessage: string;
  detectedCompany: boolean;
  detectedBy: UnifiedDetectionType;
  severity: UnifiedSeverity;
  monitoringItemId?: string;
  processId?: string;
  item?: string;
  sourceUrl?: string;
  externalEventId?: string;
  timestamp: string;
  rawData?: unknown;
};

export type MonitoringUserContext = {
  userId: string;
  userName?: string;
  companyName?: string;
  companyAliases?: string[];
  cnpj?: string;
  matchKeywords: string[];
};

export const criticalKeywordList = [
  "convocado",
  "convocacao",
  "anexar",
  "anexo",
  "documentos",
  "prazo",
  "diligencia",
  "habilitacao",
  "negociacao"
];

export function normalizeMonitoringText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function shortMessage(value: string, maxLength = 320) {
  const compact = value.trim().replace(/\s+/g, " ");
  if (compact.length <= maxLength) {
    return compact;
  }

  return `${compact.slice(0, maxLength - 3).trim()}...`;
}

export function parseDateToIso(value: unknown, fallbackDate = new Date()) {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  return fallbackDate.toISOString();
}

export function computeEventHash(input: {
  portal: string;
  eventType: UnifiedEventType;
  normalizedMessage: string;
  processId?: string;
  item?: string;
  sourceUrl?: string;
  externalEventId?: string;
}) {
  const identity =
    normalizeIdentityToken(input.externalEventId) ||
    normalizeIdentityToken(input.processId) ||
    normalizeIdentityToken(input.item) ||
    normalizeSourceUrlIdentity(input.sourceUrl) ||
    "";
  const value = `${input.portal}|${input.eventType}|${identity}|${input.normalizedMessage}`;
  return createHash("sha256").update(value).digest("hex");
}

export function computeEventContentHash(input: {
  portal: string;
  eventType: UnifiedEventType;
  normalizedMessage: string;
}) {
  const value = `${input.portal}|${input.eventType}|${input.normalizedMessage}`;
  return createHash("sha256").update(value).digest("hex");
}

function normalizeIdentityToken(value: string | undefined) {
  return value?.trim().toLowerCase().replace(/\s+/g, " ") || "";
}

function normalizeSourceUrlIdentity(value: string | undefined) {
  if (!value?.trim()) {
    return "";
  }

  try {
    const parsed = new URL(value.trim());
    return `${parsed.host}${parsed.pathname}`.toLowerCase();
  } catch {
    return normalizeIdentityToken(value);
  }
}

export function buildUnifiedEvent(input: {
  source: UnifiedEventSource;
  portal: string;
  eventType: UnifiedEventType;
  title?: string;
  description?: string;
  message: string;
  normalizedMessage?: string;
  detectedCompany?: boolean;
  detectedBy?: UnifiedDetectionType;
  severity?: UnifiedSeverity;
  monitoringItemId?: string;
  processId?: string;
  item?: string;
  sourceUrl?: string;
  externalEventId?: string;
  timestamp?: string;
  rawData?: unknown;
}): UnifiedEvent {
  const normalizedMessage = normalizeMonitoringText(input.normalizedMessage ?? input.message);

  return {
    id: randomUUID(),
    source: input.source,
    portal: input.portal.trim().toLowerCase() || "desconhecido",
    eventType: input.eventType,
    title: input.title?.trim() || undefined,
    description: input.description?.trim() || undefined,
    message: shortMessage(input.message, 600),
    normalizedMessage,
    detectedCompany: input.detectedCompany ?? false,
    detectedBy: input.detectedBy ?? "unknown",
    severity: input.severity ?? "medium",
    monitoringItemId: input.monitoringItemId?.trim() || undefined,
    processId: input.processId?.trim() || undefined,
    item: input.item?.trim() || undefined,
    sourceUrl: input.sourceUrl?.trim() || undefined,
    externalEventId: input.externalEventId?.trim() || undefined,
    timestamp: parseDateToIso(input.timestamp),
    rawData: input.rawData
  };
}
