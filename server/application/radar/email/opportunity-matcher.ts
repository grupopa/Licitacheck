/**
 * Opportunity Matcher — Scored opportunity selection and dedup.
 *
 * Extracted from radar-opportunity-email-service.ts (M5D).
 * Handles Prisma queries, personalization, scoring, and dedup.
 */

import { Prisma, type OpportunityEmailDeliveryType } from "@prisma/client";

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { resolvePublicBiddingIdentity } from "@/server/domain/bidding/resolve-bidding-identity";
import {
  applyRadarPersonalizationToOpportunities,
  resolveRadarPersonalizationContext,
} from "@/server/services/radar/radar-personalization-service";
import {
  buildRadarOpportunityDecision,
} from "@/server/services/radar/radar-opportunity-fit-service";
import { isTerminalRadarOpportunityStatus } from "@/server/services/radar/radar-opportunity-status-service";
import { serverEnv } from "@/server/config/env";
import {
  type CandidateRow,
  type ScoredOpportunity,
  type OpportunityEmailMode,
  type RankedOpportunityCandidate,
  type OpportunitySelectionResult,
  mapDeliveryType,
  buildWindow,
  isScheduledWindowDue,
  getSaoPauloWeekday,
  resolveUrgency,
} from "./digest-builder";
import {
  buildDedupKey,
} from "./notification-queue";

const matcherLogger = logger.child({ scope: "radar-opportunity-matcher" });

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";
const immediateThreshold = 0.85;
const digestThreshold = 0.6;
const defaultCandidatePool = 280;
const defaultImmediateMaxItems = 10;
const defaultDailyDigestMaxItems = 10;
const defaultWeeklyDigestMaxItems = 30;
const defaultWeeklyDigestMaxItemsPerDay = 6;

// ─── Hash Helpers ───────────────────────────────────────────────────────────

function createHash(value: string): string {
  // Simple hash for dedup — not cryptographic
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    const char = value.charCodeAt(i);
    hash = ((hash << 5) - hash + char) | 0;
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}

function stableStringify(value: unknown): string {
  if (value == null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    .join(",")}}`;
}

function buildContentHash(value: unknown) {
  return createHash(stableStringify(value));
}

function buildMeaningfulOpportunityHash(candidate: CandidateRow) {
  return buildContentHash({
    opportunityId: candidate.numeroControlePncp,
    editalId: candidate.procurementNumber ?? null,
    sourceUpdatedAt: candidate.sourceUpdatedAt?.toISOString() ?? null,
    objetoCompra: normalizeHashText(candidate.objetoCompra ?? candidate.queryTextNormalized ?? ""),
    agency: normalizeHashText(candidate.agency ?? ""),
    modalidadeNome: normalizeHashText(candidate.modalidadeNome ?? ""),
    dataAberturaProposta: candidate.dataAberturaProposta?.toISOString() ?? null,
    dataEncerramentoProposta: candidate.dataEncerramentoProposta?.toISOString() ?? null,
    linkProcessoEletronico: candidate.linkProcessoEletronico ?? null,
    linkSistemaOrigem: candidate.linkSistemaOrigem ?? null,
  });
}

function normalizeHashText(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function truncateText(value: string, maxLength: number) {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const match = numeroControlePncp.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!match) return "https://pncp.gov.br/app/editais";
  return `https://pncp.gov.br/app/editais/${match[1]}/${match[3]}/${Number(match[2])}`;
}

// ─── Scored Opportunity Mapping ─────────────────────────────────────────────

export function mapScoredOpportunity(
  candidate: CandidateRow,
  decision: {
    confidence: number;
    action: "PRIORIZAR" | "ANALISAR";
    reasons: string[];
  }
): ScoredOpportunity {
  const identity = resolvePublicBiddingIdentity({
    title: candidate.publicBiddingLabel,
    numeroCompra: candidate.procurementNumber,
    numeroControlePncp: candidate.pncpControlNumber ?? candidate.numeroControlePncp,
  });
  const title = identity.publicLabel ?? `ID PNCP ${candidate.numeroControlePncp}`;
  const deadline = candidate.dataEncerramentoProposta ?? candidate.dataAberturaProposta;
  const score = Number(decision.confidence.toFixed(2));
  return {
    opportunityId: candidate.numeroControlePncp,
    editalId: candidate.procurementNumber,
    title,
    agency: candidate.agency ?? "Órgão não informado",
    location: [candidate.city, candidate.uf].filter(Boolean).join("/") || "Local não informado",
    modality: candidate.modalidadeNome ?? "Modalidade nao informada",
    deadline: deadline?.toISOString() ?? null,
    estimatedValue: candidate.valorTotalEstimado ?? null,
    summary: truncateText(candidate.objetoCompra ?? candidate.queryTextNormalized ?? "Objeto nao informado.", 280),
    score,
    urgency: resolveUrgency(score, deadline),
    reason: decision.reasons.find((r) => r.trim().length > 0) ?? "Alta aderencia ao perfil cadastrado.",
    attentionPoints: decision.reasons.map((r) => truncateText(r, 120)).filter((r) => r.trim().length > 0).slice(0, 2),
    decisionAction: decision.action,
    officialUrl: buildPncpOpportunityUrl(candidate.numeroControlePncp),
    processUrl: candidate.linkProcessoEletronico ?? candidate.linkSistemaOrigem ?? null,
    radarUrl: `${serverEnv.APP_BASE_URL}/radar/detalhe?controle=${encodeURIComponent(candidate.numeroControlePncp)}`,
    significantUpdatedAt: candidate.sourceUpdatedAt?.toISOString() ?? null,
    sourceUpdatedAt: candidate.sourceUpdatedAt?.toISOString() ?? null,
    contentHash: buildMeaningfulOpportunityHash(candidate),
  };
}

// ─── Weekly Agenda Selection ────────────────────────────────────────────────

function selectWeeklyAgendaRows(
  rows: RankedOpportunityCandidate[],
  window: { startsAt: Date; endsAt: Date },
  maxItems: number
): RankedOpportunityCandidate[] {
  const selected: RankedOpportunityCandidate[] = [];
  const perDay = new Map<number, number>();

  for (const row of rows) {
    if (selected.length >= maxItems) break;
    const eventDate = row.entry.candidate.dataEncerramentoProposta ?? row.entry.candidate.dataAberturaProposta;
    if (!eventDate || eventDate < window.startsAt || eventDate >= window.endsAt) continue;

    const weekday = getSaoPauloWeekday(eventDate);
    if (weekday < 1 || weekday > 5) continue;

    const dayCount = perDay.get(weekday) ?? 0;
    if (dayCount >= defaultWeeklyDigestMaxItemsPerDay) continue;

    selected.push(row);
    perDay.set(weekday, dayCount + 1);
  }

  return selected;
}

// ─── Fallback Selection ─────────────────────────────────────────────────────

function selectFallbackDispatchRows(input: {
  scoredRows: RankedOpportunityCandidate[];
  maxItems: number;
  allowFallbackSelection: boolean;
}): RankedOpportunityCandidate[] {
  if (!input.allowFallbackSelection) return [];
  return input.scoredRows
    .filter(({ decision, entry }) => {
      if (decision.confidence >= digestThreshold) return true;
      const hasFitReasons = Array.isArray(entry.profileFitReasons) && entry.profileFitReasons.length > 0;
      return decision.confidence >= 0.2 || hasFitReasons;
    })
    .sort((a, b) => {
      if (b.decision.confidence !== a.decision.confidence) return b.decision.confidence - a.decision.confidence;
      const aDead = a.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bDead = b.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aDead - bDead;
    })
    .slice(0, input.maxItems);
}

function topUpRowsWithFallback(input: {
  selectedRows: RankedOpportunityCandidate[];
  fallbackRows: RankedOpportunityCandidate[];
  maxItems: number;
}): RankedOpportunityCandidate[] {
  if (input.selectedRows.length >= input.maxItems || input.fallbackRows.length === 0) {
    return input.selectedRows.slice(0, input.maxItems);
  }
  const selectedIds = new Set(input.selectedRows.map((r) => r.entry.candidate.numeroControlePncp));
  const combined = [...input.selectedRows];
  for (const row of input.fallbackRows) {
    if (combined.length >= input.maxItems) break;
    if (selectedIds.has(row.entry.candidate.numeroControlePncp)) continue;
    selectedIds.add(row.entry.candidate.numeroControlePncp);
    combined.push(row);
  }
  return combined;
}

// ─── Main Selection ─────────────────────────────────────────────────────────

export async function selectScoredOpportunitiesForUser(input: {
  userId: string;
  mode: OpportunityEmailMode;
  window: { startsAt: Date; endsAt: Date };
  allowFallbackSelection?: boolean;
}): Promise<OpportunitySelectionResult> {
  const personalizationContext = await resolveRadarPersonalizationContext({ userId: input.userId });

  if (!personalizationContext.fitContext.hasSignals) {
    matcherLogger.info("No opportunity e-mail candidates — user has no personalization signals.", {
      userId: input.userId, mode: input.mode,
    });
    return { items: [], usedFallbackSelection: false };
  }

  const preferredUfs = personalizationContext.fitContext.preferredUfs;
  const windowWhere: Prisma.RadarOpportunityIndexWhereInput =
    input.mode === "daily" || input.mode === "weekly"
      ? { OR: [
          { dataAberturaProposta: { gte: input.window.startsAt, lt: input.window.endsAt } },
          { dataEncerramentoProposta: { gte: input.window.startsAt, lt: input.window.endsAt } },
        ] }
      : { OR: [
          { createdAt: { gte: input.window.startsAt, lt: input.window.endsAt } },
          { sourceUpdatedAt: { gte: input.window.startsAt, lt: input.window.endsAt } },
        ] };

  const where: Prisma.RadarOpportunityIndexWhereInput = {
    ...windowWhere,
    uf: preferredUfs.length > 0 ? { in: preferredUfs } : undefined,
  };

  const [rawWindowCount, rows] = await Promise.all([
    prisma.radarOpportunityIndex.count({ where: windowWhere }),
    prisma.radarOpportunityIndex.findMany({
      where,
      select: {
        numeroControlePncp: true, procurementNumber: true, publicBiddingLabel: true,
        publicBiddingNumber: true, publicBiddingYear: true, publicBiddingModality: true,
        publicBiddingIdentitySource: true, publicBiddingIdentityConfidence: true,
        pncpControlNumber: true, objetoCompra: true, agency: true, uf: true, city: true,
        modalidadeNome: true, valorTotalEstimado: true, dataPublicacaoPncp: true,
        dataAberturaProposta: true, dataEncerramentoProposta: true,
        linkProcessoEletronico: true, linkSistemaOrigem: true, queryTextNormalized: true,
        situacaoNormalized: true, sourceUpdatedAt: true, sourceCapturedAt: true, createdAt: true,
      },
      orderBy: [{ dataPublicacaoPncp: "desc" }, { dataAberturaProposta: "asc" }],
      take: defaultCandidatePool,
    }),
  ]);

  const threshold = input.mode === "immediate" ? immediateThreshold : digestThreshold;
  const maxItems = input.mode === "immediate" ? defaultImmediateMaxItems : input.mode === "daily" ? defaultDailyDigestMaxItems : defaultWeeklyDigestMaxItems;
  const nonTerminalRows = rows.filter((row) => !isTerminalRadarOpportunityStatus(row));
  const personalizedRows = applyRadarPersonalizationToOpportunities(
    nonTerminalRows.map((row) => ({
      candidate: row, numeroControlePncp: row.numeroControlePncp,
      caseName: resolvePublicBiddingIdentity({
        title: row.publicBiddingLabel, numeroCompra: row.procurementNumber,
        numeroControlePncp: row.pncpControlNumber ?? row.numeroControlePncp,
      }).publicLabel ?? `ID PNCP ${row.numeroControlePncp}`,
      agency: row.agency, objectSummary: row.objetoCompra ?? row.queryTextNormalized ?? "",
      modality: row.modalidadeNome, uf: row.uf, city: row.city,
      openingAt: row.dataAberturaProposta?.toISOString() ?? null,
      estimatedValue: row.valorTotalEstimado ?? null,
    })),
    personalizationContext
  );

  const scoredRows = personalizedRows.map((entry) => ({
    entry,
    decision: buildRadarOpportunityDecision({
      fitScore: entry.profileFitScore ?? null, fitReasons: entry.profileFitReasons ?? [],
      aiRelevanceScore: null, aiJustification: null,
      historyScore: entry.historySignalScore ?? null, historyReasons: entry.historySignalReasons ?? [],
      distanceFromReferenceKm: entry.distanceFromReferenceKm ?? null,
      openingAt: entry.openingAt, hasProfileSignals: personalizationContext.fitContext.hasSignals,
    }),
  }));

  const qualifyingRows = scoredRows.filter(({ decision }) => decision.confidence >= threshold);
  const rankedRows = qualifyingRows.sort((a, b) => {
    if (b.decision.confidence !== a.decision.confidence) return b.decision.confidence - a.decision.confidence;
    const aDead = a.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bDead = b.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return aDead - bDead;
  });

  const selectedRows = input.mode === "weekly" ? selectWeeklyAgendaRows(rankedRows, input.window, maxItems) : rankedRows.slice(0, maxItems);
  const fallbackRows = selectFallbackDispatchRows({ scoredRows, maxItems, allowFallbackSelection: input.allowFallbackSelection === true });
  const effectiveRows = topUpRowsWithFallback({ selectedRows, fallbackRows, maxItems });
  const usedFallbackSelection = effectiveRows.length > selectedRows.length;

  matcherLogger.info("Opportunity e-mail candidate selection completed.", {
    userId: input.userId, mode: input.mode, threshold, maxItems,
    rawWindowCount, filteredCount: rows.length, nonTerminal: nonTerminalRows.length,
    personalized: personalizedRows.length, qualifying: qualifyingRows.length,
    selected: selectedRows.length, fallback: fallbackRows.length, final: effectiveRows.length,
  });

  return {
    items: effectiveRows.map(({ entry, decision }) => mapScoredOpportunity(entry.candidate, { ...decision, action: decision.action as "PRIORIZAR" | "ANALISAR" })),
    usedFallbackSelection,
  };
}

// ─── Dedup Filter ───────────────────────────────────────────────────────────

export async function filterAlreadyDeliveredItems(input: {
  userId: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  items: ScoredOpportunity[];
}): Promise<ScoredOpportunity[]> {
  const output: ScoredOpportunity[] = [];
  for (const item of input.items) {
    const alreadyDelivered = await prisma.opportunityEmailDelivery.findFirst({
      where: { userId: input.userId, opportunityId: item.opportunityId, deliveryType: mapDeliveryType(input.mode), contentHash: item.contentHash, status: "SENT" },
      select: { id: true },
    });
    if (alreadyDelivered) continue;

    const dedupKey = buildDedupKey({ userId: input.userId, mode: input.mode, windowKey: input.windowKey, opportunityId: item.opportunityId, contentHash: item.contentHash });
    const alreadyQueued = await prisma.opportunityEmailDelivery.findUnique({ where: { dedupKey }, select: { id: true } });
    if (alreadyQueued) continue;

    output.push(item);
  }
  return output;
}
