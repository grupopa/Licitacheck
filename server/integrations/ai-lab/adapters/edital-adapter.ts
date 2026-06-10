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
  };

  return {
    status: raw.status === "completed" ? "completed" : "failed",
    analysisRunId: raw.analysisRunId ?? null,
    jobId: raw.jobId ?? null,
    decision: mapDecision(result.decisao),
    confidence: typeof result.confianca === "number" ? result.confianca : 0,
    summary: typeof result.resumoExecutivo === "string" ? result.resumoExecutivo : "",
    risks: extractStringArray(result.riscos),
    requirements: extractStringArray(result.exigenciasRelevantes),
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
