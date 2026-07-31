/**
 * recurso-adapter.ts
 *
 * Transforma a resposta bruta do AI Lab para análise de recurso administrativo
 * no modelo interno do LicitaCheck.
 */

import type { AnalyzeRecursoOutput } from "../contracts";

/**
 * Resposta bruta do AI Lab para recurso
 */
interface AiLabRecursoRawResponse {
  decision?: string;
  decisao?: string;
  confidence?: number;
  confianca?: number;
  resumo?: string;
  irregularidades?: string[];
  fundamentosJuridicos?: string[];
  recomendacoes?: string[];
  minutaRecurso?: string;
  prazoRecurso?: string;
  checklistHabilitacao?: string[];
  validadeCertidoes?: string[];
  conformidadeProposta?: string[];
  dadosEdital?: Record<string, unknown>;
}

/**
 * Mapeia decisão de recurso para formato interno
 */
function mapRecursoDecision(decision: string | undefined): AnalyzeRecursoOutput["decision"] {
  if (!decision) return "CONSULTAR_ADVOGADO";

  const normalized = decision.toUpperCase().trim();

  const decisionMap: Record<string, AnalyzeRecursoOutput["decision"]> = {
    "RECURSO_VIAVEL": "RECURSO_VIAVEL",
    "VIAVEL": "RECURSO_VIAVEL",
    "RECURSO_IMPROVAVEL": "RECURSO_IMPROVAVEL",
    "IMPROVAVEL": "RECURSO_IMPROVAVEL",
    "CONSULTAR_ADVOGADO": "CONSULTAR_ADVOGADO",
  };

  return decisionMap[normalized] ?? "CONSULTAR_ADVOGADO";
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
export function adaptRecursoResponse(raw: AiLabRecursoRawResponse): AnalyzeRecursoOutput {
  return {
    decision: mapRecursoDecision(raw.decision ?? raw.decisao),
    confidence: typeof raw.confidence === "number"
      ? raw.confidence
      : typeof raw.confianca === "number"
        ? raw.confianca
        : 0,
    resumo: typeof raw.resumo === "string" ? raw.resumo : "",
    irregularidades: extractStringArray(raw.irregularidades),
    fundamentosJuridicos: extractStringArray(raw.fundamentosJuridicos),
    recomendacoes: extractStringArray(raw.recomendacoes),
    minutaRecurso: typeof raw.minutaRecurso === "string" ? raw.minutaRecurso : undefined,
    prazoRecurso: typeof raw.prazoRecurso === "string" ? raw.prazoRecurso : undefined,
    checklistHabilitacao: extractStringArray(raw.checklistHabilitacao),
    validadeCertidoes: extractStringArray(raw.validadeCertidoes),
    conformidadeProposta: extractStringArray(raw.conformidadeProposta),
    dadosEdital: typeof raw.dadosEdital === "object" && raw.dadosEdital !== null
      ? raw.dadosEdital
      : undefined,
  };
}
