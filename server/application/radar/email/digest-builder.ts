/**
 * Digest Builder — Types, date/time helpers, and scored opportunity types.
 *
 * Extracted from radar-opportunity-email-service.ts (M5D).
 * Pure helpers and types with no Prisma access (Prisma-specific logic is in opportunity-matcher.ts).
 */

import type { OpportunityEmailDeliveryType } from "@prisma/client";
import type { RadarOpportunityDecisionAction } from "@/server/services/radar/radar-opportunity-fit-service";

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";

// ─── Types ──────────────────────────────────────────────────────────────────

export type OpportunityEmailMode = "immediate" | "daily" | "weekly";

export type CandidateRow = {
  numeroControlePncp: string;
  procurementNumber: string | null;
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingIdentitySource: string | null;
  publicBiddingIdentityConfidence: string | null;
  pncpControlNumber: string | null;
  objetoCompra: string | null;
  agency: string | null;
  uf: string | null;
  city: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataPublicacaoPncp: Date | null;
  dataAberturaProposta: Date | null;
  dataEncerramentoProposta: Date | null;
  linkProcessoEletronico: string | null;
  linkSistemaOrigem: string | null;
  queryTextNormalized: string | null;
  situacaoNormalized: string | null;
  sourceUpdatedAt: Date | null;
  sourceCapturedAt: Date;
  createdAt: Date;
};

export type ScoredOpportunity = {
  opportunityId: string;
  editalId: string | null;
  title: string;
  agency: string;
  location: string;
  modality: string;
  deadline: string | null;
  estimatedValue: number | null;
  summary: string;
  score: number;
  urgency: "HIGH" | "MEDIUM" | "LOW";
  reason: string;
  attentionPoints: string[];
  decisionAction: RadarOpportunityDecisionAction;
  officialUrl: string;
  processUrl: string | null;
  radarUrl: string;
  contentHash: string;
  significantUpdatedAt: string | null;
  sourceUpdatedAt: string | null;
};

export type DispatchSummary = {
  processedUsers: number;
  matchedUsers: number;
  queued: number;
  sent: number;
  skipped: number;
  failed: number;
  windowKey: string;
  diagnostics?: OpportunityEmailDispatchDiagnostics;
};

export type OpportunitySelectionResult = {
  items: ScoredOpportunity[];
  usedFallbackSelection: boolean;
};

export type RankedOpportunityCandidate = {
  entry: {
    candidate: CandidateRow;
    profileFitReasons?: string[] | null;
  };
  decision: { confidence: number; action: RadarOpportunityDecisionAction; reasons: string[] };
};

export type OpportunityEmailDispatchResult = DispatchSummary & {
  mode: OpportunityEmailMode;
};

export type OpportunityEmailDispatchDiagnostics = {
  code:
    | "business-profile-missing-or-cnpj-empty"
    | "email-not-verified"
    | "notification-preference-disabled"
    | "recipient-missing"
    | "no-qualifying-opportunities"
    | "already-delivered-in-window"
    | "manual-fallback-selection-used"
    | "dispatch-failed"
    | "RADAR_PNCP_RATE_LIMITED"
    | "RADAR_PNCP_UNAVAILABLE";
  message: string;
};

// ─── Scheduling Helpers ──────────────────────────────────────────────────────

export function mapDeliveryType(mode: OpportunityEmailMode): OpportunityEmailDeliveryType {
  if (mode === "immediate") return "IMMEDIATE";
  if (mode === "daily") return "DAILY";
  return "WEEKLY";
}

export function normalizeDeliveryMode(value: string | null | undefined): OpportunityEmailMode {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "immediate" || normalized === "daily" || normalized === "weekly") return normalized;
  return "weekly";
}

export function buildDispatchDiagnostic(
  code: OpportunityEmailDispatchDiagnostics["code"],
  message: string
): OpportunityEmailDispatchDiagnostics {
  return { code, message };
}

export function getSaoPauloDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    hour: Number(read("hour")),
    minute: Number(read("minute")),
    weekday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(read("weekday")) + 1 || 1,
    dateKey: `${read("year")}-${String(Number(read("month"))).padStart(2, "0")}-${String(Number(read("day"))).padStart(2, "0")}`,
  };
}

export function saoPauloLocalDateTimeToUtc(dateKey: string, hour: number): Date {
  return new Date(`${dateKey}T${String(hour + 3).padStart(2, "0")}:00:00.000Z`);
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

export function buildWindow(mode: OpportunityEmailMode, now = new Date()) {
  const parts = getSaoPauloDateParts(now);
  if (mode === "daily") {
    const start = saoPauloLocalDateTimeToUtc(parts.dateKey, 0);
    return { key: parts.dateKey, startsAt: start, endsAt: addDays(start, 1) };
  }
  if (mode === "weekly") {
    const todayStart = saoPauloLocalDateTimeToUtc(parts.dateKey, 0);
    const daysSinceSunday = parts.weekday === 7 ? 0 : parts.weekday;
    const sundayStart = addDays(todayStart, -daysSinceSunday);
    return { key: addDays(sundayStart, 1).toISOString().slice(0, 10), startsAt: addDays(sundayStart, 1), endsAt: addDays(sundayStart, 6) };
  }
  return { key: `${parts.dateKey}T${String(parts.hour).padStart(2, "0")}`, startsAt: new Date(now.getTime() - 60 * 60 * 1000), endsAt: now };
}

export function isScheduledWindowDue(mode: OpportunityEmailMode, now = new Date()): boolean {
  if (mode === "immediate") return true;
  const parts = getSaoPauloDateParts(now);
  if (mode === "daily") return parts.hour >= 7;
  return parts.weekday === 1 && parts.hour >= 7;
}

export function getSaoPauloWeekday(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: SAO_PAULO_TIME_ZONE, weekday: "short" }).formatToParts(date);
  const label = parts.find((part) => part.type === "weekday")?.value ?? "";
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(label) + 1 || 1;
}

export function resolveUrgency(score: number, deadline: Date | null): "HIGH" | "MEDIUM" | "LOW" {
  const daysToDeadline = deadline ? (deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24) : Number.POSITIVE_INFINITY;
  if (score >= 0.85 || daysToDeadline <= 5) return "HIGH";
  if (score >= 0.72 || daysToDeadline <= 14) return "MEDIUM";
  return "LOW";
}
