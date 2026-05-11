/**
 * Display helpers for opportunity analysis.
 * Centralizes all semantic label mapping and text composition
 * so page components stay presentation-only.
 */

import { normalizeOpportunityObject } from "@/lib/opportunity-object";

// ─── Executive status ───────────────────────────────────────────────────────

export type ExecutiveStatusValue =
  | "PRIORIZAR"
  | "ENTRAR_COM_CAUTELA"
  | "NAO_PRIORIZAR"
  | null;

export type DecisionTone = "success" | "warning" | "danger" | "neutral";

type ExecutiveStatusDisplay = {
  label: string;
  description: string;
  tone: DecisionTone;
  colorClass: string;
};

export function resolveExecutiveStatus(
  status: ExecutiveStatusValue
): ExecutiveStatusDisplay {
  if (status === "PRIORIZAR") {
    return {
      label: "Priorizar participação",
      description: "Cenário favorável para seguir com estratégia comercial e habilitação.",
      tone: "success",
      colorClass: "border-[#A7F3D0] bg-[#D1FAE5] text-[#166534]"
    };
  }
  if (status === "ENTRAR_COM_CAUTELA") {
    return {
      label: "Descartar",
      description: "Registro legado convertido para decisão v2: reprocessar para nova leitura.",
      tone: "danger",
      colorClass: "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]"
    };
  }
  if (status === "NAO_PRIORIZAR") {
    return {
      label: "Não priorizar no momento",
      description: "Risco atual elevado para mobilizar time e preço com segurança.",
      tone: "danger",
      colorClass: "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]"
    };
  }
  return {
    label: "Aguardando consolidação",
    description: "Ainda sem sinal executivo consolidado pela análise.",
    tone: "neutral",
    colorClass: "border-[#E5E7EB] bg-[#F5F7FA] text-[#475467]"
  };
}

// ─── Decision label (score + executiveStatus → semantic pt-BR label) ─────────

type DecisionLabel = {
  label: string;
  tone: DecisionTone;
};

/**
 * Returns a human-readable decision label and tone.
 * Prefers executiveStatus when available; falls back to score thresholds.
 */
export function resolveDecisionLabel(
  score: number | null,
  executiveStatus?: ExecutiveStatusValue
): DecisionLabel {
  if (executiveStatus === "PRIORIZAR") {
    return {
      label: score != null && score >= 75 ? "Excelente licitacao" : "Boa licitacao",
      tone: "success"
    };
  }
  if (executiveStatus === "ENTRAR_COM_CAUTELA") {
    return { label: "Descartar", tone: "danger" };
  }
  if (executiveStatus === "NAO_PRIORIZAR") {
    return { label: "Não priorizar", tone: "danger" };
  }
  // No executiveStatus — derive from score alone
  if (score === null) return { label: "Aguardando análise", tone: "neutral" };
  if (score >= 75) return { label: "Excelente licitacao", tone: "success" };
  if (score >= 60) return { label: "Boa licitacao", tone: "success" };
  if (score >= 45) return { label: "Não priorizar", tone: "danger" };
  return { label: "Não priorizar", tone: "danger" };
}

// ─── Competition level ───────────────────────────────────────────────────────

export function resolveCompetitionLevelLabel(
  level: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW" | null | undefined
): string {
  if (level === "LOW") return "Baixa";
  if (level === "MEDIUM") return "Média";
  if (level === "HIGH") return "Alta";
  if (level === "MANUAL_REVIEW") return "Revisão manual";
  return "Não informado";
}

// ─── Risk level normalizer ───────────────────────────────────────────────────

export function normalizeRiskLevel(
  value: "LOW" | "MEDIUM" | "HIGH" | string | null | undefined
): "LOW" | "MEDIUM" | "HIGH" | "NEUTRAL" {
  if (value === "LOW") return "LOW";
  if (value === "HIGH") return "HIGH";
  if (value === "MEDIUM") return "MEDIUM";
  return "NEUTRAL";
}

// ─── Header title composer ───────────────────────────────────────────────────

export function buildOpportunityHeaderTitle(input: {
  caseName: string;
  editalNumber: string;
  procurementObject?: string | null | undefined;
  agency?: string | null | undefined;
  maxLength?: number;
}): string {
  return sanitizeOpportunityDisplayName({
    caseName: input.caseName,
    editalNumber: input.editalNumber,
    procurementObject: input.procurementObject,
    agency: input.agency,
    maxLength: input.maxLength
  });
}

export function sanitizeOpportunityDisplayName(input: {
  caseName: string | null | undefined;
  editalNumber?: string | null | undefined;
  procurementObject?: string | null | undefined;
  agency?: string | null | undefined;
  maxLength?: number;
}): string {
  const maxLength = input.maxLength ?? 72;
  const normalizedCaseName = (input.caseName ?? "").replace(/\s+/g, " ").trim();
  const normalizedCaseObject = normalizeOpportunityObject(normalizedCaseName);
  const caseNameWithoutCode = normalizedCaseObject.clean || normalizedCaseName;
  const normalizedObject =
    (input.procurementObject ?? "").trim().length > 0
      ? normalizeOpportunityObject(input.procurementObject).summary
      : "";
  const normalizedAgency = (input.agency ?? "").replace(/\s+/g, " ").trim();
  const normalizedEdital = (input.editalNumber ?? "").replace(/\s+/g, " ").trim();

  const cleanedCaseName = caseNameWithoutCode
    .replace(
      /^(?:oportunidade(?:\s+\d+)?|participa[cç][aã]o|leitura(?:\s+automatizada)?|leitura automatica de oportunidade|analise(?:\s+de)?\s+oportunidade)\s*(?:-|:|\|)?\s*/i,
      ""
    )
    .replace(/^\s*(?:edital|preg[aã]o|processo)\s*(?:-|:|\|)?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (isMeaningfulOpportunityTitle(cleanedCaseName)) {
    return limitDisplayText(cleanedCaseName, maxLength);
  }

  if (isMeaningfulOpportunityTitle(normalizedObject)) {
    return limitDisplayText(normalizedObject, maxLength);
  }

  if (normalizedEdital) {
    return `Edital ${limitDisplayText(normalizedEdital, Math.max(18, maxLength - 7))}`;
  }

  if (normalizedAgency) {
    return limitDisplayText(normalizedAgency, maxLength);
  }

  return "Sem titulo consolidado";
}

function limitDisplayText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function isMeaningfulOpportunityTitle(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length < 8) {
    return false;
  }

  const genericPatterns = [
    /^oportunidade(?:\s+\d+)?$/i,
    /^participa[cç][aã]o$/i,
    /^leitura(?:\s+automatizada)?$/i,
    /^analise(?:\s+de)?\s+oportunidade$/i,
    /^edital$/i,
    /^objeto n[aã]o localizado/i,
    /^sem titulo consolidado$/i
  ];

  return !genericPatterns.some((pattern) => pattern.test(normalized));
}

// ─── Object summary composer ─────────────────────────────────────────────────

export function summarizeOpportunityObject(
  value: string | null | undefined,
  maxLength = 280
): string {
  const normalizedObject = normalizeOpportunityObject(value);
  const normalized = normalizedObject.clean || (value ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "Objeto não localizado com clareza no edital consolidado.";
  }

  if (normalizedObject.summary && normalizedObject.summary.length <= maxLength) {
    return normalizedObject.summary;
  }

  const sentenceCandidates = normalized
    .split(/(?<=[.;:])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const preferredSentence =
    sentenceCandidates.find((sentence) =>
      /(aquisi[cç][aã]o|contrata[cç][aã]o|loca[cç][aã]o|fornecimento|presta[cç][aã]o|credenciamento|registro de pre[cç]os|obra|servi[cç]o)/i.test(
        sentence
      )
    ) ?? sentenceCandidates[0] ?? normalized;

  const simplified = preferredSentence
    .replace(/^da licita[cç][aã]o[,:\-]?\s*/i, "")
    .replace(/^cujo objeto [ée]\s*/i, "")
    .replace(/^objeto\s*[:\-]?\s*/i, "")
    .replace(/\belaborado com base[^.;:]{15,260}/gi, "")
    .replace(/\bque assegure[^.;:]{15,260}/gi, "")
    .replace(/\bque possibilite[^.;:]{15,260}/gi, "")
    .replace(/\badequado tratamento[^.;:]{10,260}/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();

  const readable =
    simplified.length >= 24
      ? simplified
      : preferredSentence.length >= 24
        ? preferredSentence
        : normalized;

  const normalizedReadable =
    readable.charAt(0).toUpperCase() + readable.slice(1).replace(/\s+/g, " ").trim();

  if (normalizedReadable.length <= maxLength) return normalizedReadable;
  return `${normalizedReadable.slice(0, maxLength - 1).trim()}...`;
}
