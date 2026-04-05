import { createHash } from "node:crypto";

import type {
  MonitoringStrategyBootstrapResult,
  MonitoringStrategyPollResult,
  PortalMonitoringStrategy
} from "@/src/modules/monitoring-v2/strategies/base.strategy";
import {
  buildUnifiedEvent,
  normalizeMonitoringText,
  type MonitoringUserContext
} from "@/src/modules/monitoring-v2/models/unified-event.model";

type MatchCandidate = {
  raw: string;
  normalized: string;
  detectedBy: "cnpj" | "name" | "keyword";
};

const corporateSuffixPattern =
  /\b(ltda|limitada|s\.?a\.?|sa|eireli|mei|me|epp|s\/a|s\/l|sltda|sociedade anonima)\b/g;

function firstMatch(value: string, pattern: RegExp) {
  const match = value.match(pattern);
  if (!match) {
    return undefined;
  }
  return (match[1] ?? "").trim() || undefined;
}

function extractIdsFromUrl(sourceUrl: string) {
  const lower = sourceUrl.toLowerCase();
  return {
    processId:
      firstMatch(lower, /processo(?:=|\/)([a-z0-9\-_.]+)/i) ||
      firstMatch(lower, /pregao(?:=|\/)([a-z0-9\-_.]+)/i),
    batchId:
      firstMatch(lower, /lote(?:=|\/)([a-z0-9\-_.]+)/i) ||
      firstMatch(lower, /item(?:=|\/)([a-z0-9\-_.]+)/i)
  };
}

function buildAuthHeaders(config: Record<string, unknown>) {
  const headers: Record<string, string> = {
    Accept: "text/html,application/json;q=0.9,*/*;q=0.8"
  };

  const cookieJar =
    typeof config.cookie === "string"
      ? config.cookie
      : typeof config.cookieJar === "string"
        ? config.cookieJar
        : "";
  if (cookieJar.trim()) {
    headers.Cookie = cookieJar.trim();
  }

  const bearer =
    typeof config.bearerToken === "string"
      ? config.bearerToken
      : typeof config.token === "string"
        ? config.token
        : "";
  if (bearer.trim()) {
    headers.Authorization = `Bearer ${bearer.trim()}`;
  }

  return headers;
}

function textFingerprint(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

function onlyDigits(value: string) {
  return value.replace(/\D+/g, "");
}

function simplifyCorporateName(value: string) {
  return value.replace(corporateSuffixPattern, "").replace(/\s+/g, " ").trim();
}

function readCompanyAliases(user: MonitoringUserContext) {
  const aliases = [user.companyName ?? "", ...(user.companyAliases ?? [])];
  return Array.from(
    new Set(
      aliases
        .map((value) => value.trim())
        .filter((value) => value.length >= 2)
        .slice(0, 20)
    )
  );
}

function readMatchKeywordsFromMetadata(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") {
    return [] as string[];
  }

  const matchKeywords = (metadata as { matchKeywords?: unknown }).matchKeywords;
  if (!Array.isArray(matchKeywords)) {
    return [];
  }

  return matchKeywords
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 30);
}

function buildMatchCandidates(input: {
  user: MonitoringUserContext;
  metadata: unknown;
}) {
  const candidates: MatchCandidate[] = [];
  const cnpjDigits = onlyDigits(input.user.cnpj ?? "");
  if (cnpjDigits.length === 14) {
    candidates.push({
      raw: cnpjDigits,
      normalized: cnpjDigits,
      detectedBy: "cnpj"
    });
  }

  for (const companyAlias of readCompanyAliases(input.user)) {
    const normalizedCompanyAlias = normalizeMonitoringText(companyAlias);
    if (normalizedCompanyAlias) {
      candidates.push({
        raw: companyAlias,
        normalized: normalizedCompanyAlias,
        detectedBy: "name"
      });
    }

    const simplifiedAlias = simplifyCorporateName(normalizedCompanyAlias);
    if (simplifiedAlias && simplifiedAlias.length >= 5) {
      candidates.push({
        raw: companyAlias,
        normalized: simplifiedAlias,
        detectedBy: "name"
      });
    }
  }

  const keywords = [
    ...input.user.matchKeywords,
    ...readMatchKeywordsFromMetadata(input.metadata)
  ];

  for (const keyword of keywords) {
    const normalized = normalizeMonitoringText(keyword);
    if (!normalized || normalized.length < 2) {
      continue;
    }
    candidates.push({
      raw: keyword,
      normalized,
      detectedBy: "keyword"
    });
  }

  const dedup = new Map<string, MatchCandidate>();
  for (const candidate of candidates) {
    const key = `${candidate.detectedBy}:${candidate.normalized}`;
    if (!dedup.has(key)) {
      dedup.set(key, candidate);
    }
  }

  return Array.from(dedup.values());
}

function stripHtmlToText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractContext(normalizedText: string, normalizedTerm: string) {
  const index = normalizedText.indexOf(normalizedTerm);
  if (index < 0) {
    return "";
  }

  const start = Math.max(0, index - 60);
  const end = Math.min(normalizedText.length, index + normalizedTerm.length + 120);
  return normalizedText.slice(start, end).trim();
}

function buildMentionEvents(input: {
  candidates: MatchCandidate[];
  normalizedText: string;
  textOnlyDigits: string;
  portalId: string;
  sourceUrl: string;
  processId?: string;
  item?: string;
  maxEvents: number;
  fingerprint: string;
}) {
  const events: ReturnType<typeof buildUnifiedEvent>[] = [];

  for (const candidate of input.candidates) {
    if (events.length >= input.maxEvents) {
      break;
    }

    const matched =
      candidate.detectedBy === "cnpj"
        ? input.textOnlyDigits.includes(candidate.normalized)
        : input.normalizedText.includes(candidate.normalized);

    if (!matched) {
      continue;
    }

    const context =
      candidate.detectedBy === "cnpj"
        ? ""
        : extractContext(input.normalizedText, candidate.normalized);

    const message =
      candidate.detectedBy === "cnpj"
        ? `Menção ao CNPJ monitorado detectada no portal.`
        : candidate.detectedBy === "name"
          ? `Menção ao nome da empresa monitorada detectada no portal.`
          : `Menção à palavra-chave "${candidate.raw}" detectada no portal.`;

    events.push(
      buildUnifiedEvent({
        source: "session",
        portal: input.portalId,
        eventType: "notification",
        message,
        description: context || undefined,
        detectedCompany: true,
        detectedBy: candidate.detectedBy,
        severity: candidate.detectedBy === "keyword" ? "medium" : "high",
        processId: input.processId,
        item: input.item,
        sourceUrl: input.sourceUrl,
        rawData: {
          sourceUrl: input.sourceUrl,
          fingerprint: input.fingerprint,
          matchedTerm: candidate.raw,
          detectedBy: candidate.detectedBy
        }
      })
    );
  }

  return events;
}

export const genericSessionMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "generic",
  mode: "hybrid",
  async bootstrapFromUrl(input) {
    const extracted = extractIdsFromUrl(input.sourceUrl);

    const result: MonitoringStrategyBootstrapResult = {
      normalizedExternalId: extracted.processId || extracted.batchId,
      normalizedProcessId: extracted.processId,
      normalizedBatchId: extracted.batchId,
      title: input.portal.name,
      description: `Monitoramento iniciado via link em ${input.portal.name}.`,
      metadata: {
        bootstrapAt: new Date().toISOString(),
        sourceHost: (() => {
          try {
            return new URL(input.sourceUrl).hostname;
          } catch {
            return "unknown";
          }
        })()
      }
    };

    return result;
  },
  async poll(input) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), input.timeoutMs);
    const headers = buildAuthHeaders(input.connectionConfig);

    try {
      const response = await fetch(input.item.sourceUrl, {
        method: "GET",
        headers,
        cache: "no-store",
        signal: controller.signal
      });

      if (response.status === 401 || response.status === 403) {
        return {
          events: [],
          diagnostics: {
            status: response.status,
            source: "http-auth"
          },
          sessionExpired: true
        };
      }

      if (!response.ok) {
        return {
          events: [],
          diagnostics: {
            status: response.status,
            source: "http-non-success"
          }
        };
      }

      const body = await response.text();
      const plainText = stripHtmlToText(body);
      const normalizedText = normalizeMonitoringText(plainText);
      const nextFingerprint = textFingerprint(normalizedText);

      if (input.item.fingerprint && nextFingerprint === input.item.fingerprint) {
        return {
          events: [],
          nextFingerprint,
          diagnostics: {
            unchanged: true
          }
        };
      }

      const candidates = buildMatchCandidates({
        user: input.user,
        metadata: input.item.metadataJson
      });
      const mentionEvents = buildMentionEvents({
        candidates,
        normalizedText,
        textOnlyDigits: onlyDigits(normalizedText),
        portalId: input.portal.id,
        sourceUrl: input.item.sourceUrl,
        processId: input.item.normalizedProcessId ?? undefined,
        item: input.item.normalizedBatchId ?? undefined,
        maxEvents: input.maxEvents,
        fingerprint: nextFingerprint
      });

      if (mentionEvents.length > 0) {
        return {
          events: mentionEvents,
          nextFingerprint,
          diagnostics: {
            matchedTerms: mentionEvents.length,
            bytes: body.length
          }
        };
      }

      const fallbackEvent = buildUnifiedEvent({
        source: "session",
        portal: input.portal.id,
        eventType: "status",
        message: "Mudança detectada na página monitorada do portal.",
        processId: input.item.normalizedProcessId ?? undefined,
        item: input.item.normalizedBatchId ?? undefined,
        rawData: {
          sourceUrl: input.item.sourceUrl,
          fingerprint: nextFingerprint
        }
      });

      return {
        events: [fallbackEvent],
        nextFingerprint,
        diagnostics: {
          unchanged: false,
          bytes: body.length
        }
      };
    } catch (error) {
      return {
        events: [],
        diagnostics: {
          source: "network-error",
          error: error instanceof Error ? error.message : "unknown"
        }
      };
    } finally {
      clearTimeout(timeout);
    }
  }
};
