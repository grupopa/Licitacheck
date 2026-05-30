/**
 * Display helpers for opportunity analysis.
 * Centralizes all semantic label mapping and text composition
 * so page components stay presentation-only.
 */

import { normalizeOpportunityObject } from "@/lib/opportunity-object";

export type ExecutiveStatusValue =
  | "PRIORIZAR"
  | "ENTRAR_COM_CAUTELA"
  | "NAO_PRIORIZAR"
  | null;

type DecisionTone = "success" | "warning" | "danger" | "neutral";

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
      label: score != null && score >= 75 ? "Excelente licitação" : "Boa licitação",
      tone: "success"
    };
  }
  if (executiveStatus === "ENTRAR_COM_CAUTELA") {
    return { label: "Participar com atenção", tone: "warning" };
  }
  if (executiveStatus === "NAO_PRIORIZAR") {
    return { label: "Não priorizar", tone: "danger" };
  }
  // No executiveStatus — derive from score alone
  if (score === null) return { label: "Aguardando análise", tone: "neutral" };
  if (score >= 75) return { label: "Excelente licitação", tone: "success" };
  if (score >= 60) return { label: "Boa licitação", tone: "success" };
  if (score >= 45) return { label: "Não priorizar", tone: "danger" };
  return { label: "Não priorizar", tone: "danger" };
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
