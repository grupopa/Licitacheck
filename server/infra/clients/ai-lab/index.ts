/**
 * index.ts
 *
 * Gateway público para integração com o AI Lab.
 * Este é o único ponto de entrada para todas as operações do AI Lab.
 */

import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "./config";
import { aiLabHealthCheck } from "./client";
import { AiLabError, AiLabErrorType } from "./errors";

// Operations
import { runEditalAnalysis } from "./operations/edital-analysis";
import { runRecursoAnalysis } from "./operations/recurso-analysis";
import { runChat } from "./operations/chat";
import { searchKnowledge, getKnowledgeStats } from "./operations/knowledge";
import { runPncpAnalysis } from "./operations/pncp";
import { runAuditEdital, runDueDiligence } from "./operations/compliance";
import {
  searchOpportunities,
  listContracts,
  listPca,
  searchGazette,
  getGazetteHealth,
  searchAlertaLicitacao as searchAlerta,
  syncAlertaLicitacao as syncAlerta,
  getAlertaHealth as getAlertaConnectorHealth,
} from "./operations/radar";

import {
  getCompetitorProfile,
  getOrgaoProfile,
  getOrgaoGastos as getOrgaoGastosRaw,
  getOrgaoContratos as getOrgaoContratosRaw,
  getReferencePrices,
  type CompetitorProfile,
  type OrgaoProfile,
  type ReferencePricesOutput,
} from "./operations/intelligence";

// Contracts (re-export for consumers)
export type {
  AiLabDocumentUpload,
  AnalyzeEditalInput,
  AnalyzeEditalOutput,
  ChatInput,
  ChatOutput,
  SearchInput,
  SearchOutput,
  SearchResult,
  AnalyzeRecursoInput,
  AnalyzeRecursoOutput,
  AnalyzePncpInput,
  AnalyzePncpOutput,
  AuditEditalInput,
  DueDiligenceInput,
  KnowledgeStats,
  AiLabHealthStatus,
  RadarSearchInput,
  RadarSearchOutput,
  RadarOpportunity,
  RadarContract,
  RadarPcaItem,
  RadarContractsOutput,
  RadarPcaOutput,
  GazetteSearchInput,
  GazetteSearchOutput,
  GazetteConnectorHealth,
} from "./contracts";

// Intelligence types (re-export for consumers)
export type { CompetitorProfile, OrgaoProfile, ReferencePricesOutput } from "./operations/intelligence";

// Errors (re-export for consumers)
export { AiLabError, AiLabErrorType } from "./errors";

// Metrics (re-export for consumers)
export {
  recordAiLabMetric,
  getAiLabMetrics,
  getAllAiLabMetrics,
  getAverageLatency,
  getSuccessRate,
  measureAiLabLatency,
  type AiLabOperation,
  type AiLabMetricEvent,
} from "./metrics";

const gatewayLogger = logger.child({ scope: "ai-lab-gateway" });

// ---------------------------------------------------------------------------
// API Key Resolution
// ---------------------------------------------------------------------------

/**
 * Resolve a API key a ser usada para chamadas ao AI Lab.
 * Prioriza chave do usuário, fallback para chave server-to-server.
 */
export async function resolveAiLabApiKey(input: {
  userApiKey?: string | null;
  serverApiKey?: string;
}): Promise<string | null> {
  if (input.userApiKey) {
    return input.userApiKey;
  }

  if (input.serverApiKey) {
    return input.serverApiKey;
  }

  const serverKey = aiLabConfig.apiKey();
  if (serverKey) {
    return serverKey;
  }

  gatewayLogger.warn("Nenhuma API key disponível para AI Lab.");
  return null;
}

// ---------------------------------------------------------------------------
// Main Gateway Functions
// ---------------------------------------------------------------------------

/**
 * Executa análise de edital via AI Lab
 */
export async function analyzeEdital(
  input: import("./contracts").AnalyzeEditalInput,
  apiKey: string
) {
  return runEditalAnalysis(input, apiKey);
}

/**
 * Executa análise de recurso administrativo via AI Lab
 */
export async function analyzeRecurso(
  input: import("./contracts").AnalyzeRecursoInput,
  apiKey: string
) {
  return runRecursoAnalysis(input, apiKey);
}

/**
 * Envia mensagem para chat do AI Lab
 */
export async function chat(
  input: import("./contracts").ChatInput,
  apiKey: string
) {
  return runChat(input, apiKey);
}

/**
 * Busca na base de conhecimento do AI Lab
 */
export async function search(
  input: import("./contracts").SearchInput,
  apiKey: string
) {
  return searchKnowledge(input, apiKey);
}

/**
 * Obtém estatísticas da base de conhecimento
 */
export async function knowledgeStats(apiKey: string) {
  return getKnowledgeStats(apiKey);
}

/**
 * Executa análise direta por PNCP via AI Lab
 */
export async function analyzePncp(
  input: import("./contracts").AnalyzePncpInput,
  apiKey: string
) {
  return runPncpAnalysis(input, apiKey);
}

/**
 * Executa auditoria de edital (compliance)
 */
export async function auditEdital(
  input: import("./contracts").AuditEditalInput,
  apiKey: string
) {
  return runAuditEdital(input, apiKey);
}

/**
 * Executa due diligence de integridade (compliance)
 */
export async function dueDiligence(
  input: import("./contracts").DueDiligenceInput,
  apiKey: string
) {
  return runDueDiligence(input, apiKey);
}

/**
 * Verifica saúde do serviço AI Lab
 */
export async function healthCheck(apiKey: string): Promise<boolean> {
  return aiLabHealthCheck(apiKey);
}

/**
 * Verifica se o AI Lab está habilitado
 */
export function isEnabled(): boolean {
  return aiLabConfig.enabled();
}

/**
 * Verifica se uma capacidade específica está habilitada
 */
export function isCapabilityEnabled(
  capability: "chat" | "analysis" | "recurso" | "search" | "pncp" | "radar" | "intelligence"
): boolean {
  switch (capability) {
    case "chat":
      return aiLabConfig.chatEnabled();
    case "analysis":
      return aiLabConfig.analysisEnabled();
    case "recurso":
      return aiLabConfig.recursoEnabled();
    case "search":
      return aiLabConfig.searchEnabled();
    case "pncp":
      return aiLabConfig.pncpEnabled();
    case "radar":
      return aiLabConfig.radarEnabled();
    case "intelligence":
      return aiLabConfig.intelligenceEnabled();
    default:
      return false;
  }
}

/**
 * Busca unificada de oportunidades no radar (PNCP + Gazettes)
 */
export async function searchRadarOpportunities(
  input: import("./contracts").RadarSearchInput,
  userApiKey?: string
) {
  return searchOpportunities(input, userApiKey);
}

/**
 * Lista contratos via AI Lab
 */
export async function searchRadarContracts(input: {
  q?: string;
  cnpjOrgao?: string;
  cnpjFornecedor?: string;
  uf?: string;
  limit?: number;
  offset?: number;
}) {
  return listContracts(input);
}

/**
 * Lista itens de PCA via AI Lab
 */
export async function searchRadarPca(input: {
  q?: string;
  cnpjOrgao?: string;
  uf?: string;
  limit?: number;
  offset?: number;
}) {
  return listPca(input);
}

/**
 * Busca manual em diários oficiais via AI Lab
 */
export async function searchRadarGazette(
  input: import("./contracts").GazetteSearchInput
) {
  return searchGazette(input);
}

/**
 * Verifica saúde dos conectores de gazette do AI Lab
 */
export async function getRadarGazetteHealth() {
  return getGazetteHealth();
}

/**
 * Busca licitações na API Alerta Licitação via AI Lab
 */
export async function searchRadarAlerta(
  input: import("./contracts").AlertaLicitacaoSearchInput
) {
  return searchAlerta(input);
}

/**
 * Sincroniza dados do Alerta Licitação para o banco do AI Lab
 */
export async function syncRadarAlerta(
  input: import("./contracts").AlertaLicitacaoSyncInput
) {
  return syncAlerta(input);
}

/**
 * Verifica saúde do conector Alerta Licitação via AI Lab
 */
export async function getRadarAlertaHealth() {
  return getAlertaConnectorHealth();
}

// ─── Intelligence ─────────────────────────────────────────────────────────────

/**
 * Perfil competitivo completo de um CNPJ:
 * o que ganhou, entregou, não entregou, sanções e score.
 */
export async function getCompetitorIntelligence(cnpj: string) {
  return getCompetitorProfile(cnpj);
}

/**
 * Perfil do órgão comprador: gastos de 3 anos + categorias principais.
 */
export async function getOrgaoIntelligence(cnpj: string) {
  return getOrgaoProfile(cnpj);
}

/**
 * Detalhe de despesas de um órgão num ano específico.
 */
export async function getOrgaoGastos(cnpj: string, ano?: number) {
  return getOrgaoGastosRaw(cnpj, ano);
}

/**
 * Contratos históricos firmados por um órgão.
 */
export async function getOrgaoContratos(cnpj: string, pagina = 1) {
  return getOrgaoContratosRaw(cnpj, pagina);
}

/**
 * Preços de referência combinados TCU + SIASG para um termo.
 */
export async function getIntelligencePrices(termo: string) {
  return getReferencePrices(termo);
}
