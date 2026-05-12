/**
 * ai-lab-client.ts
 *
 * Cliente HTTP para o AI Lab (licitacoes-ai-lab).
 * Encapsula todas as chamadas ao serviço externo de análise.
 *
 * O AI Lab é um serviço separado no Railway que oferece:
 * - Análise de edital com RAG jurídico
 * - Análise de recurso administrativo com geração de minuta
 *
 * Cada usuário tem uma API key própria gerada no cadastro.
 * O LicitaCheck passa essa key em cada chamada — o cliente nunca a vê.
 */

import { logger } from "@/server/logging/logger";
import { serverEnv } from "@/server/config/env";
import type { AiReportInsight } from "@/lib/report-snapshot";
import { executiveStatusToFinalDecision } from "@/lib/final-decision";

const aiLabLogger = logger.child({ scope: "ai-lab-client" });

const AI_LAB_BASE_URL = serverEnv.AI_LAB_BASE_URL ?? "https://licitacoes-ai-lab-production.up.railway.app";
const AI_LAB_ADMIN_KEY = serverEnv.AI_LAB_ADMIN_KEY ?? "";
const AI_LAB_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos — análise de edital pode ser lenta
const AI_LAB_CHAT_TIMEOUT_MS = serverEnv.AI_LAB_CHAT_TIMEOUT_MS ?? 30_000;

export type AiLabDocumentUpload = {
  buffer: Buffer;
  filename: string;
  mimeType?: string | null;
  documentId?: string | null;
  bucket?: string | null;
  category?: string | null;
};

// ---------------------------------------------------------------------------
// Tipos de resposta do AI Lab
// ---------------------------------------------------------------------------

export interface AiLabDecision {
  decision:
    | "PARTICIPAR"
    | "PARTICIPAR_COM_ATENCAO"
    | "NAO_PARTICIPAR"
    | "PEDIR_ESCLARECIMENTO"
    | "IMPUGNAR"
    | "ANALISE_INSUFICIENTE";
  confidence: number;
  viabilityScore: number;
  nivelRisco: "BAIXO" | "MODERADO" | "ALTO" | "CRÍTICO";
}

export interface AiLabEditalMetadata {
  orgao?: string;
  unidadeDemandante?: string;
  modalidade?: string;
  objeto?: string;
  criterioJulgamento?: string;
  localDisputa?: string;
  vigencia?: string;
  valorEstimado?: string;
  dataAbertura?: string;
  dataLimitePropostas?: string;
  dataImpugnacao?: string;
  numeroProcesso?: string;
}

export interface AiLabRequisitoParecer {
  requisito?: string;
  obrigatoriedade?: "Obrigatório" | "Não obrigatório" | "Risco relevante" | string;
  parecer?: string;
}

export interface AiLabDocumentoHabilitacao {
  documento?: string;
  exigencia?: string;
  observacao?: string;
}

export interface AiLabItemMatrizRisco {
  risco?: string;
  grau?: "Alto" | "Médio" | "Baixo" | string;
  impacto?: string;
  mitigacao?: string;
}

export interface AiLabCenarioComercial {
  cenario?: string;
  avaliacao?: string;
  recomendacao?: string;
}

export interface AiLabInconsistenciaEdital {
  tipo?: string;
  descricao?: string;
  impacto?: string;
  acao?: string;
}

export interface AiLabEditalAnalysis extends AiLabDecision {
  conclusaoExecutiva: string;
  condicaoCritica: string;
  atratividade: string;
  metadata?: AiLabEditalMetadata;
  enquadramentoLegal?: string;
  escopoReal: string;
  itensEscopo?: string[];
  viabilidadeTecnica?: string;
  requisitosTecnicos?: AiLabRequisitoParecer[];
  tabelaHabilitacao?: AiLabDocumentoHabilitacao[];
  riscoCentral: string;
  descricaoRiscoCentral: string;
  analiseComercial: string;
  cenariosComerciais?: AiLabCenarioComercial[];
  faixaRecomendadaProposta: string;
  inconsistencias?: AiLabInconsistenciaEdital[];
  orientacoesPrazos?: string[];
  obrigacoesExecucao?: string[];
  lgpdSeguranca?: string[];
  matrizRiscos?: AiLabItemMatrizRisco[];
  estrategiaParticipacao?: string[];
  minutaProposta?: string;
  parecerFinal: string;
  recomendacaoFinal?: string;
  summary?: string;
  executiveSummary?: string;
  requiredDocuments?: string[];
  operationalRisks?: string[];
  legalRisks?: string[];
  restrictiveClauses?: string[];
  commercialRisks?: string[];
  recommendedActions?: string[];
  legalGrounding?: string[];
  warning?: string;
  ocrApplied?: boolean;
}

export interface AiLabIrregularidade {
  eixo: string;
  tipo: string;
  descricao: string;
  gravidade: "ELIMINATÓRIA" | "RELEVANTE" | "FORMAL";
  fundamentoLegal: string;
  evidencia: string;
  acaoRecomendada: string;
}

export interface AiLabRecursoAnalysis {
  id?: string;
  decision: "RECURSO_VIAVEL" | "RECURSO_IMPROVAVEL" | "CONSULTAR_ADVOGADO";
  confidence: number;
  resumo: string;
  irregularidades: string[];
  fundamentosJuridicos: string[];
  recomendacoes: string[];
  checklistHabilitacao: Array<{
    documentoExigido: string;
    baseLegal?: string;
    status: "PRESENTE" | "AUSENTE" | "INVALIDO" | "VENCIDO" | "SEM_DATA" | "ILEGIVEL";
    arquivoEncontrado?: string;
    observacao?: string;
  }>;
  validadeCertidoes: Array<{
    nome: string;
    arquivo?: string;
    dataEmissao?: string;
    dataValidade?: string;
    status: "PRESENTE" | "AUSENTE" | "INVALIDO" | "VENCIDO" | "SEM_DATA" | "ILEGIVEL";
    diasRestantes?: number;
    observacao?: string;
    avisoNomeDesatualizado?: string;
  }>;
  conformidadeProposta: Array<{
    item: string;
    especificacaoEdital: string;
    especificacaoProposta: string;
    status: "CONFORME" | "DIVERGENTE" | "NAO_VERIFICAVEL";
    trechoEdital?: string;
    trechoProposta?: string;
    divergencia?: string;
  }>;
  minutaRecurso?: string;
  prazoRecurso?: string | null;
  dadosEdital?: {
    numeroPregao?: string;
    orgaoLicitante?: string;
    objeto?: string;
    cidadeEstado?: string;
    dataSessao?: string;
    modalidade?: string;
    nomeConcorrente?: string;
    cnpjConcorrente?: string;
  };
  warning?: string;
}

// ---------------------------------------------------------------------------
// Funções de provisioning de keys
// ---------------------------------------------------------------------------

/**
 * Cria uma API key no AI Lab para um novo usuário.
 * Chamado no cadastro — a key é salva no banco do LicitaCheck.
 */
export async function provisionAiLabKey(input: {
  userId: string;
  userName: string;
  userEmail: string;
  plan: string;
}): Promise<string | null> {
  if (!AI_LAB_ADMIN_KEY) {
    aiLabLogger.warn("AI_LAB_ADMIN_KEY não configurado — pulando provisionamento de key.");
    return null;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);

    let response: Response;
    try {
      response = await fetch(`${AI_LAB_BASE_URL}/api/keys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${AI_LAB_ADMIN_KEY}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          clientId: input.userId,
          clientName: input.userName,
          clientEmail: input.userEmail,
          plan: input.plan === "ENTERPRISE" ? "ENTERPRISE" : input.plan === "PRO" ? "PRO" : "FREE",
        }),
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const body = await response.text();
      aiLabLogger.error("Falha ao criar key no AI Lab.", { userId: input.userId, status: response.status, body });
      return null;
    }

    const data = (await response.json()) as { apiKey?: string };
    return data.apiKey ?? null;
  } catch (err) {
    aiLabLogger.error("Erro ao provisionar key no AI Lab.", { userId: input.userId, err });
    return null;
  }
}

/**
 * Busca ou cria a API key do AI Lab para um usuário.
 * Se o usuário ainda não tem key, cria uma e salva no banco.
 */
export async function getOrProvisionAiLabKey(input: {
  userId: string;
  userName: string;
  userEmail: string;
  plan: string;
  currentKey: string | null;
}): Promise<string | null> {
  if (input.currentKey) return input.currentKey;

  const newKey = await provisionAiLabKey({
    userId: input.userId,
    userName: input.userName,
    userEmail: input.userEmail,
    plan: input.plan,
  });

  if (newKey) {
    // Salva no banco para uso futuro
    const { prisma } = await import("@/server/db");
    await prisma.user.update({
      where: { id: input.userId },
      data: { aiLabApiKey: newKey },
    });
  }

  return newKey;
}

// ---------------------------------------------------------------------------
// Análise de edital
// ---------------------------------------------------------------------------

type PreparedAiLabUpload = {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  originalDocumentCount: number;
  manifest: Array<{
    documentId: string | null;
    filename: string;
    mimeType: string | null;
    bucket: string | null;
    category: string | null;
    sizeBytes: number;
  }>;
};

function sanitizeZipEntryName(filename: string, index: number) {
  const normalized = filename
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  return normalized || `documento-${index + 1}`;
}

function prepareAiLabDocumentUpload(input: {
  analysisId: string;
  documents: AiLabDocumentUpload[];
}): PreparedAiLabUpload | null {
  const documents = input.documents.filter((document) => document.buffer.length > 0);

  if (documents.length === 0) {
    return null;
  }

  const manifest = documents.map((document) => ({
    documentId: document.documentId ?? null,
    filename: document.filename,
    mimeType: document.mimeType ?? null,
    bucket: document.bucket ?? null,
    category: document.category ?? null,
    sizeBytes: document.buffer.length,
  }));

  if (documents.length === 1) {
    const [document] = documents;
    return {
      buffer: document.buffer,
      filename: document.filename,
      mimeType: document.mimeType || "application/octet-stream",
      originalDocumentCount: 1,
      manifest,
    };
  }

  const AdmZip = require("adm-zip") as new () => {
    addFile(name: string, data: Buffer): void;
    toBuffer(): Buffer;
  };
  const zip = new AdmZip();

  documents.forEach((document, index) => {
    zip.addFile(`${String(index + 1).padStart(2, "0")}-${sanitizeZipEntryName(document.filename, index)}`, document.buffer);
  });
  zip.addFile(
    "manifesto-licitacheck.json",
    Buffer.from(JSON.stringify({ analysisId: input.analysisId, documents: manifest }, null, 2), "utf8")
  );

  return {
    buffer: zip.toBuffer(),
    filename: `documentos-licitacao-${input.analysisId}.zip`,
    mimeType: "application/zip",
    originalDocumentCount: documents.length,
    manifest,
  };
}

/**
 * Envia documentos da licitação para análise no AI Lab.
 *
 * Quando há mais de um documento oficial, o LicitaCheck envia um ZIP único no
 * campo `edital`. Assim mantemos compatibilidade com o endpoint atual e
 * deixamos o AI Lab decidir qual arquivo é edital, termo, anexo ou complemento.
 */
export async function analyzeEditalWithAiLab(input: {
  apiKey: string;
  editalBuffer?: Buffer;
  editalFilename?: string;
  editalMimeType?: string | null;
  documents?: AiLabDocumentUpload[];
  analysisId: string;
}): Promise<AiLabEditalAnalysis | null> {
  try {
    const documents =
      input.documents && input.documents.length > 0
        ? input.documents
        : input.editalBuffer && input.editalFilename
          ? [
              {
                buffer: input.editalBuffer,
                filename: input.editalFilename,
                mimeType: input.editalMimeType ?? "application/octet-stream",
              },
            ]
          : [];
    const preparedUpload = prepareAiLabDocumentUpload({
      analysisId: input.analysisId,
      documents,
    });

    if (!preparedUpload) {
      aiLabLogger.error("Nenhum documento válido informado para análise de edital no AI Lab.", {
        analysisId: input.analysisId,
      });
      return null;
    }

    const formData = new FormData();
    formData.append(
      "edital",
      new Blob([new Uint8Array(preparedUpload.buffer)], { type: preparedUpload.mimeType }),
      preparedUpload.filename
    );
    formData.append("documentManifest", JSON.stringify(preparedUpload.manifest));
    formData.append("documentCount", String(preparedUpload.originalDocumentCount));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_LAB_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${AI_LAB_BASE_URL}/api/analyze-edital`, {
        method: "POST",
        headers: { "X-API-Key": input.apiKey },
        signal: controller.signal,
        body: formData,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const body = await response.text();
      aiLabLogger.error("AI Lab retornou erro na análise de edital.", {
        analysisId: input.analysisId,
        status: response.status,
        body,
      });
      return null;
    }

    const data = (await response.json()) as AiLabEditalAnalysis;
    aiLabLogger.info("AI Lab análise de edital concluída.", {
      analysisId: input.analysisId,
      decision: data.decision,
      confidence: data.confidence,
      documentCount: preparedUpload.originalDocumentCount,
      uploadedFilename: preparedUpload.filename,
    });
    return data;
  } catch (err) {
    aiLabLogger.error("Erro ao chamar AI Lab para análise de edital.", { analysisId: input.analysisId, err });
    return null;
  }
}

// ---------------------------------------------------------------------------
// Análise de recurso
// ---------------------------------------------------------------------------

/**
 * Envia documentos do concorrente + edital para análise de recurso no AI Lab.
 */
export async function analyzeRecursoWithAiLab(input: {
  apiKey: string;
  editalBuffer?: Buffer;
  editalFilename?: string;
  editalMimeType?: string | null;
  editalDocuments?: AiLabDocumentUpload[];
  concorrenteZipBuffer: Buffer;
  concorrenteZipFilename: string;
  analysisId: string;
  dadosEmpresa?: {
    razaoSocial: string;
    cnpj: string;
    representanteLegal?: string;
  };
}): Promise<AiLabRecursoAnalysis | null> {
  try {
    const editalDocuments =
      input.editalDocuments && input.editalDocuments.length > 0
        ? input.editalDocuments
        : input.editalBuffer && input.editalFilename
          ? [
              {
                buffer: input.editalBuffer,
                filename: input.editalFilename,
                mimeType: input.editalMimeType ?? "application/octet-stream",
              },
            ]
          : [];
    const preparedEditalUpload = prepareAiLabDocumentUpload({
      analysisId: input.analysisId,
      documents: editalDocuments,
    });

    if (!preparedEditalUpload) {
      aiLabLogger.error("Nenhum documento de edital válido informado para análise de recurso no AI Lab.", {
        analysisId: input.analysisId,
      });
      return null;
    }

    const formData = new FormData();
    formData.append(
      "edital",
      new Blob([new Uint8Array(preparedEditalUpload.buffer)], { type: preparedEditalUpload.mimeType }),
      preparedEditalUpload.filename
    );
    formData.append("documentManifest", JSON.stringify(preparedEditalUpload.manifest));
    formData.append("documentCount", String(preparedEditalUpload.originalDocumentCount));
    formData.append(
      "concorrente",
      new Blob([new Uint8Array(input.concorrenteZipBuffer)], { type: "application/octet-stream" }),
      input.concorrenteZipFilename
    );
    if (input.dadosEmpresa) {
      formData.append("dadosEmpresa", JSON.stringify(input.dadosEmpresa));
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_LAB_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${AI_LAB_BASE_URL}/api/analyze-recurso`, {
        method: "POST",
        headers: { "X-API-Key": input.apiKey },
        signal: controller.signal,
        body: formData,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const body = await response.text();
      aiLabLogger.error("AI Lab retornou erro na análise de recurso.", {
        analysisId: input.analysisId,
        status: response.status,
        body,
      });
      return null;
    }

    const data = (await response.json()) as AiLabRecursoAnalysis;
    aiLabLogger.info("AI Lab análise de recurso concluída.", {
      analysisId: input.analysisId,
      decision: data.decision,
      irregularidades: data.irregularidades?.length,
      editalDocumentCount: preparedEditalUpload.originalDocumentCount,
    });
    return data;
  } catch (err) {
    aiLabLogger.error("Erro ao chamar AI Lab para análise de recurso.", { analysisId: input.analysisId, err });
    return null;
  }
}

/**
 * Verifica se o AI Lab está disponível.
 */
export async function checkAiLabHealth(apiKey: string): Promise<boolean> {
  try {
    const response = await fetch(`${AI_LAB_BASE_URL}/api/health`, {
      headers: { "X-API-Key": apiKey },
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Chat — proxy para o endpoint /api/chat do AI LAB externo
// ---------------------------------------------------------------------------

export interface AiLabChatPayload {
  message: string;
  quickActionId?: string | null;
  analysisMode: "quick" | "deep";
  context: {
    sourceApp: string;
    currentRoute: string;
    currentPageType: string;
    opportunity?: {
      id?: string;
      pncpId?: string;
      object?: string;
    } | null;
  };
  userId: string;
}

export interface AiLabChatRawResponse {
  answer: string;
  confidence?: "low" | "medium" | "high";
  limitations?: string[];
  sources?: string[];
  provider?: string;
  analysisId?: string;
  warning?: string;
}

/**
 * Envia uma mensagem de chat para o AI LAB externo no Railway.
 * Usa AI_LAB_ADMIN_KEY como autenticação server-to-server.
 * Retorna null se o serviço estiver indisponível ou não configurado.
 */
export async function chatWithAiLab(payload: AiLabChatPayload): Promise<AiLabChatRawResponse | null> {
  if (!AI_LAB_ADMIN_KEY) {
    aiLabLogger.warn("AI_LAB_ADMIN_KEY não configurado — chat externo não disponível.", {
      userId: payload.userId,
    });
    return null;
  }

  try {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), AI_LAB_CHAT_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${AI_LAB_BASE_URL}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${AI_LAB_ADMIN_KEY}`,
        },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });
    } finally {
      clearTimeout(timeoutHandle);
    }

    if (!response.ok) {
      const body = await response.text();
      aiLabLogger.error("AI Lab retornou erro no chat.", {
        userId: payload.userId,
        status: response.status,
        body,
      });
      return null;
    }

    const data = (await response.json()) as AiLabChatRawResponse;
    aiLabLogger.info("AI Lab chat respondido.", {
      userId: payload.userId,
      confidence: data.confidence,
      provider: data.provider,
    });
    return data;
  } catch (err) {
    aiLabLogger.error("Erro ao chamar AI Lab para chat.", { userId: payload.userId, err });
    return null;
  }
}

// ---------------------------------------------------------------------------
// Knowledge stats
// ---------------------------------------------------------------------------

export interface AiLabKnowledgeStats {
  totalDocuments: number;
  totalChunks: number;
  embeddingsCount: number;
}

export async function getAiLabKnowledgeStats(apiKey: string): Promise<AiLabKnowledgeStats | null> {
  try {
    const response = await fetch(`${AI_LAB_BASE_URL}/api/knowledge/stats`, {
      headers: { "X-API-Key": apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as AiLabKnowledgeStats;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Knowledge search (RAG jurídico)
// ---------------------------------------------------------------------------

export interface AiLabSearchResult {
  id?: string;
  content: string;
  source?: string;
  category?: string;
  score: number;
}

export async function searchAiLabKnowledge(input: {
  apiKey: string;
  query: string;
  limit?: number;
}): Promise<AiLabSearchResult[]> {
  try {
    const response = await fetch(`${AI_LAB_BASE_URL}/api/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": input.apiKey,
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ query: input.query, limit: input.limit ?? 5 }),
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { results?: AiLabSearchResult[] } | AiLabSearchResult[];
    return Array.isArray(data) ? data : (data.results ?? []);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Analysis history
// ---------------------------------------------------------------------------

export interface AiLabAnalysisHistoryEntry {
  id?: string;
  decision?: string;
  confidence?: number;
  createdAt?: string;
  filename?: string;
  warning?: string;
}

export async function getAiLabAnalysisHistory(apiKey: string): Promise<AiLabAnalysisHistoryEntry[]> {
  try {
    const response = await fetch(`${AI_LAB_BASE_URL}/api/analyze-edital/history`, {
      headers: { "X-API-Key": apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { runs?: AiLabAnalysisHistoryEntry[] } | AiLabAnalysisHistoryEntry[];
    return Array.isArray(data) ? data : (data.runs ?? []);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Knowledge upload
// ---------------------------------------------------------------------------

export async function uploadAiLabDocument(input: {
  apiKey: string;
  buffer: Buffer;
  filename: string;
  mimeType: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const formData = new FormData();
    formData.append(
      "document",
      new Blob([new Uint8Array(input.buffer)], { type: input.mimeType }),
      input.filename
    );
    const response = await fetch(`${AI_LAB_BASE_URL}/api/knowledge/upload`, {
      method: "POST",
      headers: { "X-API-Key": input.apiKey },
      signal: AbortSignal.timeout(60_000),
      body: formData,
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      return { ok: false, error: body || "Falha no upload." };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro desconhecido." };
  }
}

// ---------------------------------------------------------------------------
// Adapter: AiLabEditalAnalysis → AiReportInsight
// ---------------------------------------------------------------------------

/**
 * Converte a resposta do AI Lab para o formato AiReportInsight usado
 * internamente pelo pipeline de relatório do LicitaCheck.
 */
export function adaptAiLabToReportInsight(
  result: AiLabEditalAnalysis,
  analysisId: string
): AiReportInsight {
  const decisionMap: Record<AiLabEditalAnalysis["decision"], "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR"> = {
    PARTICIPAR: "PRIORIZAR",
    PARTICIPAR_COM_ATENCAO: "ENTRAR_COM_CAUTELA",
    NAO_PARTICIPAR: "NAO_PRIORIZAR",
    PEDIR_ESCLARECIMENTO: "ENTRAR_COM_CAUTELA",
    IMPUGNAR: "NAO_PRIORIZAR",
    ANALISE_INSUFICIENTE: "NAO_PRIORIZAR",
  };

  const riskMap: Record<AiLabEditalAnalysis["nivelRisco"], "BAIXO" | "MEDIO" | "ALTO"> = {
    BAIXO: "BAIXO",
    MODERADO: "MEDIO",
    ALTO: "ALTO",
    "CRÍTICO": "ALTO",
  };

  const executiveStatus = decisionMap[result.decision];
  const finalDecision = executiveStatusToFinalDecision(executiveStatus);
  const fullReport = buildAiLabFullReport(result);
  const criticalFindings = compactAiLabTexts([
    result.condicaoCritica,
    result.riscoCentral,
    result.descricaoRiscoCentral,
    ...formatRiskItems(result.matrizRiscos),
    ...(result.legalRisks ?? []),
    ...(result.operationalRisks ?? []),
    ...(result.commercialRisks ?? [])
  ]);
  const habilitationFocus = compactAiLabTexts([
    ...formatHabilitationItems(result.tabelaHabilitacao),
    ...(result.requiredDocuments ?? []),
  ]);
  const deadlineFocus = compactAiLabTexts([
    result.metadata?.dataAbertura ? `Abertura: ${result.metadata.dataAbertura}` : null,
    result.metadata?.dataLimitePropostas ? `Limite de propostas: ${result.metadata.dataLimitePropostas}` : null,
    result.metadata?.dataImpugnacao ? `Prazo de impugnação: ${result.metadata.dataImpugnacao}` : null,
    ...(result.orientacoesPrazos ?? []),
  ]);
  const formalIssues = formatInconsistencyItems(result.inconsistencias);
  const favorPoints = compactAiLabTexts([
    result.atratividade,
    result.viabilidadeTecnica,
    result.analiseComercial,
    ...formatCommercialScenarioItems(result.cenariosComerciais)
  ]);
  const appealSupportPoints = compactAiLabTexts([
    result.enquadramentoLegal,
    ...(result.legalGrounding ?? []),
    ...(result.restrictiveClauses ?? []),
    ...formalIssues
  ]);
  const nextSteps = compactAiLabTexts([
    ...(result.estrategiaParticipacao ?? []),
    ...(result.recommendedActions ?? []),
    result.faixaRecomendadaProposta,
    result.recomendacaoFinal,
    result.parecerFinal
  ]);
  const executiveSummary =
    result.conclusaoExecutiva?.trim() ||
    result.executiveSummary?.trim() ||
    result.summary?.trim() ||
    result.parecerFinal?.trim() ||
    "Análise consultiva do AI Lab concluída para apoiar a decisão sobre participação.";
  const finalConclusion = result.recomendacaoFinal?.trim() || result.parecerFinal?.trim() || executiveSummary;
  const riskOutlook = compactAiLabTexts([result.riscoCentral, result.descricaoRiscoCentral]).join(" ");
  const strategy = compactAiLabTexts([
    result.faixaRecomendadaProposta,
    ...(result.estrategiaParticipacao ?? [])
  ]).join("\n");
  const cautionNote =
    result.warning?.trim() ||
    "Leitura assistiva gerada pelo AI Lab. Valide os pontos críticos no edital oficial, anexos e documentos internos antes de protocolar proposta.";

  return {
    provider: "openai",
    model: "ai-lab",
    generatedAt: new Date().toISOString(),
    executiveSummary,
    fullReport,
    finalConclusion,
    technicalAnalysis: compactAiLabTexts([
      result.escopoReal,
      ...(result.itensEscopo ?? []),
      result.viabilidadeTecnica,
      ...formatTechnicalRequirementItems(result.requisitosTecnicos)
    ]).join("\n"),
    commercialViability: compactAiLabTexts([
      result.analiseComercial,
      ...formatCommercialScenarioItems(result.cenariosComerciais),
      result.faixaRecomendadaProposta
    ]).join("\n"),
    riskOutlook: riskOutlook || undefined,
    strategy: strategy || undefined,
    difficultyLevel: riskMap[result.nivelRisco],
    evidenceHighlights: favorPoints,
    criticalFindings,
    criticalAlerts: criticalFindings,
    pointsOfAttention: compactAiLabTexts([
      result.condicaoCritica,
      result.descricaoRiscoCentral,
      ...habilitationFocus,
      ...deadlineFocus,
      ...formalIssues
    ]),
    manualReviewFocus: compactAiLabTexts([
      ...criticalFindings,
      ...habilitationFocus,
      ...deadlineFocus,
      ...formalIssues
    ]),
    appealSupportPoints,
    nextSteps,
    cautionNote,
    finalDecision: {
      decision: finalDecision,
      summary: executiveSummary,
      favorPoints,
      attentionPoints: criticalFindings,
      basicInfo: {
        objeto: cleanAiLabText(result.metadata?.objeto) ?? null,
        orgao: cleanAiLabText(result.metadata?.orgao) ?? null,
        dataSessao: cleanAiLabText(result.metadata?.dataAbertura) ?? null,
        valorEstimado: cleanAiLabText(result.metadata?.valorEstimado) ?? null,
      },
      sourceVersion: "v2",
    },
    extractedSignals: {
      objectSummary:
        cleanAiLabText(result.metadata?.objeto) ??
        cleanAiLabText(result.escopoReal) ??
        cleanAiLabText(result.atratividade) ??
        "Objeto não identificado pelo AI Lab.",
      technicalComplexity: result.nivelRisco === "BAIXO" ? "low" : result.nivelRisco === "MODERADO" ? "medium" : "high",
      criticalRequirements: compactAiLabTexts([
        ...criticalFindings,
        ...formatTechnicalRequirementItems(result.requisitosTecnicos),
        ...habilitationFocus
      ]),
      deadlines: deadlineFocus,
      qualificationRisks: habilitationFocus,
      operationalRisks: compactAiLabTexts([
        ...(result.operationalRisks ?? []),
        ...(result.obrigacoesExecucao ?? [])
      ]),
      legalRisks: compactAiLabTexts([
        ...(result.legalRisks ?? []),
        ...appealSupportPoints,
        ...criticalFindings
      ]),
      targetingSignals: compactAiLabTexts(result.restrictiveClauses ?? []),
      estimatedMargin: "medium",
      estimatedCompetition: "medium",
    },
  };
}

function cleanAiLabText(item: string | null | undefined) {
  const cleaned = item
    ?.replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned || cleaned.toLowerCase() === "não informado") {
    return null;
  }

  return cleaned;
}

function compactAiLabTexts(items: Array<string | null | undefined>) {
  const seen = new Set<string>();

  return items
    .map((item) => cleanAiLabText(item))
    .filter((item): item is string => Boolean(item))
    .filter((item) => {
      const key = item.toLowerCase();

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });
}

function joinAiLabParagraphs(items: Array<string | null | undefined>) {
  return compactAiLabTexts(items).join("\n");
}

function formatMetadata(metadata?: AiLabEditalMetadata) {
  if (!metadata) {
    return "";
  }

  const rows: Array<[string, string | undefined]> = [
    ["Órgão", metadata.orgao],
    ["Unidade demandante", metadata.unidadeDemandante],
    ["Modalidade", metadata.modalidade],
    ["Objeto", metadata.objeto],
    ["Critério de julgamento", metadata.criterioJulgamento],
    ["Local da disputa", metadata.localDisputa],
    ["Vigência", metadata.vigencia],
    ["Valor estimado", metadata.valorEstimado],
    ["Abertura", metadata.dataAbertura],
    ["Limite de propostas", metadata.dataLimitePropostas],
    ["Impugnação", metadata.dataImpugnacao],
    ["Processo", metadata.numeroProcesso],
  ];

  return rows
    .map(([label, value]) => {
      const cleaned = cleanAiLabText(value);

      return cleaned ? `${label}: ${cleaned}` : null;
    })
    .filter((item): item is string => Boolean(item))
    .join("\n");
}

function formatAiLabList(items?: string[]) {
  return compactAiLabTexts(items ?? []).map((item) => `- ${item}`).join("\n");
}

function formatTechnicalRequirementItems(items?: AiLabRequisitoParecer[]) {
  return (items ?? [])
    .map((item) =>
      joinAiLabParagraphs([
        item.requisito,
        item.obrigatoriedade ? `Obrigatoriedade: ${item.obrigatoriedade}` : null,
        item.parecer
      ])
    )
    .filter(Boolean);
}

function formatHabilitationItems(items?: AiLabDocumentoHabilitacao[]) {
  return (items ?? [])
    .map((item) =>
      joinAiLabParagraphs([
        item.documento,
        item.exigencia ? `Exigência: ${item.exigencia}` : null,
        item.observacao
      ])
    )
    .filter(Boolean);
}

function formatRiskItems(items?: AiLabItemMatrizRisco[]) {
  return (items ?? [])
    .map((item) =>
      joinAiLabParagraphs([
        item.risco,
        item.grau ? `Grau: ${item.grau}` : null,
        item.impacto ? `Impacto: ${item.impacto}` : null,
        item.mitigacao ? `Mitigação: ${item.mitigacao}` : null
      ])
    )
    .filter(Boolean);
}

function formatCommercialScenarioItems(items?: AiLabCenarioComercial[]) {
  return (items ?? [])
    .map((item) =>
      joinAiLabParagraphs([
        item.cenario,
        item.avaliacao ? `Avaliação: ${item.avaliacao}` : null,
        item.recomendacao ? `Recomendação: ${item.recomendacao}` : null
      ])
    )
    .filter(Boolean);
}

function formatInconsistencyItems(items?: AiLabInconsistenciaEdital[]) {
  return (items ?? [])
    .map((item) =>
      joinAiLabParagraphs([
        item.tipo,
        item.descricao,
        item.impacto ? `Impacto: ${item.impacto}` : null,
        item.acao ? `Ação recomendada: ${item.acao}` : null
      ])
    )
    .filter(Boolean);
}

function buildAiLabFullReport(result: AiLabEditalAnalysis) {
  const sections = [
    ["1. Parecer executivo", result.conclusaoExecutiva],
    ["2. Dados principais do edital", formatMetadata(result.metadata)],
    ["3. Enquadramento legal", joinAiLabParagraphs([result.enquadramentoLegal, ...(result.legalGrounding ?? [])])],
    ["4. Escopo real e entregas", joinAiLabParagraphs([result.escopoReal, formatAiLabList(result.itensEscopo)])],
    [
      "5. Viabilidade técnica e requisitos",
      joinAiLabParagraphs([
        result.viabilidadeTecnica,
        formatAiLabList(formatTechnicalRequirementItems(result.requisitosTecnicos))
      ])
    ],
    [
      "6. Habilitação e documentos",
      joinAiLabParagraphs([
        formatAiLabList(formatHabilitationItems(result.tabelaHabilitacao)),
        formatAiLabList(result.requiredDocuments)
      ])
    ],
    [
      "7. Risco central e matriz de riscos",
      joinAiLabParagraphs([
        result.riscoCentral,
        result.descricaoRiscoCentral,
        formatAiLabList(formatRiskItems(result.matrizRiscos)),
        formatAiLabList(result.operationalRisks),
        formatAiLabList(result.legalRisks),
        formatAiLabList(result.commercialRisks)
      ])
    ],
    [
      "8. Valor estimado e atratividade comercial",
      joinAiLabParagraphs([
        result.analiseComercial,
        result.atratividade,
        formatAiLabList(formatCommercialScenarioItems(result.cenariosComerciais)),
        result.faixaRecomendadaProposta
      ])
    ],
    [
      "9. Prazos, inconsistências e pontos formais",
      joinAiLabParagraphs([
        formatAiLabList(result.orientacoesPrazos),
        formatAiLabList(formatInconsistencyItems(result.inconsistencias)),
        formatAiLabList(result.restrictiveClauses)
      ])
    ],
    [
      "10. Obrigações de execução, LGPD e segurança",
      joinAiLabParagraphs([
        formatAiLabList(result.obrigacoesExecucao),
        formatAiLabList(result.lgpdSeguranca)
      ])
    ],
    [
      "11. Estratégia recomendada",
      joinAiLabParagraphs([
        formatAiLabList(result.estrategiaParticipacao),
        formatAiLabList(result.recommendedActions),
        result.faixaRecomendadaProposta
      ])
    ],
    ["12. Minuta-base de proposta", result.minutaProposta],
    ["13. Parecer final", joinAiLabParagraphs([result.parecerFinal, result.recomendacaoFinal])]
  ] as const;

  return sections
    .map(([title, text]) => {
      const content = text?.trim();

      return content ? `${title}\n${content}` : null;
    })
    .filter((item): item is string => Boolean(item))
    .join("\n\n");
}
