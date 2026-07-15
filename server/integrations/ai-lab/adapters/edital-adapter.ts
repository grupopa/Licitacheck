/**
 * edital-adapter.ts
 *
 * Transforma a resposta bruta do AI Lab para análise de edital
 * no modelo interno do LicitaCheck.
 */

import type { AnalyzeEditalOutput } from "../contracts";

/**
 * Resposta bruta do AI Lab para análise de edital
 */
interface AiLabEditalRawResponse {
  status?: string;
  analysisRunId?: string;
  jobId?: string;
  result?: {
    decisao?: string;
    confianca?: number;
    resumoExecutivo?: string;
    riscos?: string[];
    exigenciasRelevantes?: string[];
    professionalReport?: Record<string, unknown>;
    documentSelection?: Record<string, unknown>;
  };
  professionalReport?: Record<string, unknown>;
  documentSelection?: Record<string, unknown>;
  pdfAvailable?: boolean;
}

/**
 * Mapeia decisão do AI Lab para formato interno
 */
function mapDecision(decision: string | undefined): string {
  if (!decision) return "ANALISE_INSUFICIENTE";

  const normalized = decision.toUpperCase().trim();

  const decisionMap: Record<string, string> = {
    "PARTICIPAR": "PARTICIPAR",
    "PARTICIPAR COM ATENÇÃO": "PARTICIPAR_COM_ATENCAO",
    "PARTICIPAR COM ATENCAO": "PARTICIPAR_COM_ATENCAO",
    "NÃO PARTICIPAR": "NAO_PARTICIPAR",
    "NAO PARTICIPAR": "NAO_PARTICIPAR",
    "IMPUGNAR": "IMPUGNAR",
    "PEDIR ESCLARECIMENTO": "PEDIR_ESCLARECIMENTO",
    "ANÁLISE INSUFICIENTE": "ANALISE_INSUFICIENTE",
    "ANALISE INSUFICIENTE": "ANALISE_INSUFICIENTE",
  };

  return decisionMap[normalized] ?? "ANALISE_INSUFICIENTE";
}

/**
 * Extrai array de strings de forma segura
 */
function extractStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

/**
 * Transforma resposta do AI Lab para modelo interno
 */
export function adaptEditalResponse(
  raw: AiLabEditalRawResponse,
  analysisId: string
): AnalyzeEditalOutput {
  const result = (raw.result ?? raw) as {
    decisao?: string;
    confianca?: number;
    resumoExecutivo?: string;
    riscos?: string[];
    exigenciasRelevantes?: string[];
    professionalReport?: Record<string, unknown>;
    documentSelection?: Record<string, unknown>;
    analysis?: {
      decision?: string;
      confidence?: number;
      summary?: string;
      operationalRisks?: string[];
      legalRisks?: string[];
      restrictiveClauses?: string[];
      requiredDocuments?: string[];
    };
  };

  // Extract decision/confidence from nested analysis object (sync response format)
  const analysis = result.analysis;
  const decisao = result.decisao ?? analysis?.decision;
  const confianca = result.confianca ?? (typeof analysis?.confidence === "number" ? analysis.confidence : undefined);
  const resumo = result.resumoExecutivo ?? analysis?.summary ?? "";

  // Merge risks from multiple possible locations
  const risks = extractStringArray(result.riscos).length > 0
    ? extractStringArray(result.riscos)
    : [
        ...extractStringArray(analysis?.operationalRisks),
        ...extractStringArray(analysis?.legalRisks),
        ...extractStringArray(analysis?.restrictiveClauses),
      ];

  const requirements = extractStringArray(result.exigenciasRelevantes).length > 0
    ? extractStringArray(result.exigenciasRelevantes)
    : extractStringArray(analysis?.requiredDocuments);

  // Resolve status: AI Lab sync responses don't include an explicit "status" field.
  // Mark as "completed" if we have either a professionalReport or valid analysis content.
  const hasProfessionalReport = Boolean(
    result.professionalReport || raw.professionalReport
  );
  const hasValidContent = Boolean(decisao || resumo || risks.length > 0 || result.analysis);
  const hasContent = !!(raw.analysisRunId || hasProfessionalReport || hasValidContent);
  const resolvedStatus: "completed" | "failed" = raw.status === "completed"
    ? (hasProfessionalReport || hasValidContent ? "completed" : "failed")
    : (!raw.status && (hasProfessionalReport || hasValidContent))
      ? "completed"
      : "failed";

  if (hasContent && !hasProfessionalReport && resolvedStatus !== "failed") {
    console.warn(
      `[AI LAB ADAPTER] Análise sem professionalReport. analysisId=${analysisId}, analysisRunId=${raw.analysisRunId ?? "null"}`
    );
  }

  return {
    status: resolvedStatus,
    analysisRunId: raw.analysisRunId ?? null,
    jobId: raw.jobId ?? null,
    decision: mapDecision(decisao),
    confidence: typeof confianca === "number" ? confianca : 0,
    summary: typeof resumo === "string" ? resumo : "",
    risks,
    requirements,
    professionalReport: result.professionalReport ?? raw.professionalReport ?? undefined,
    documentSelection: result.documentSelection ?? raw.documentSelection ?? undefined,
    rawResponse: raw as unknown as Record<string, unknown>,
    metadata: {
      provider: "ai-lab",
      model: "unknown",
      latencyMs: undefined,
    },
  };
}
