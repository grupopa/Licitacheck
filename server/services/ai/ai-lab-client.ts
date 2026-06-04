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
const AI_LAB_API_KEY = serverEnv.AI_LAB_API_KEY ?? "";
const AI_LAB_ADMIN_KEY = serverEnv.AI_LAB_ADMIN_KEY ?? "";
const AI_LAB_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutos — polling de job assíncrono
const AI_LAB_CHAT_TIMEOUT_MS = serverEnv.AI_LAB_CHAT_TIMEOUT_MS ?? 30_000;
const AI_LAB_JOB_POLL_INTERVAL_MS = 3_000; // Poll a cada 3 segundos
const AI_LAB_JOB_MAX_WAIT_MS = 10 * 60 * 1000; // Máximo 10 minutos esperando job
let hasLoggedProvisioningDisabledWarning = false;

export type AiLabDocumentUpload = {
  buffer: Buffer;
  filename: string;
  mimeType?: string | null;
  documentId?: string | null;
  bucket?: string | null;
  category?: string | null;
};

// ---------------------------------------------------------------------------
// Job polling — suporte ao processamento assíncrono do AI Lab
// ---------------------------------------------------------------------------

interface AiLabJobResponse {
  jobId: string;
  status: "queued" | "active" | "completed" | "failed" | "delayed" | "waiting";
  progress?: { stage?: string; percent?: number; message?: string };
  result?: Record<string, unknown>;
  error?: string;
  createdAt?: number;
}

/**
 * Faz polling no status de um job assíncrono do AI Lab até completar ou falhar.
 * Retorna o resultado do job ou null se falhar/timeout.
 */
async function pollAiLabJob<T>(input: {
  jobId: string;
  endpoint: string; // ex: "/api/analyze-edital/job"
  apiKey: string;
  analysisId: string;
  maxWaitMs?: number;
  onProgress?: (progress: AiLabJobResponse["progress"]) => void;
}): Promise<T | null> {
  const startTime = Date.now();
  const maxWaitMs = input.maxWaitMs ?? AI_LAB_JOB_MAX_WAIT_MS;

  while (Date.now() - startTime < maxWaitMs) {
    try {
      const response = await fetch(`${AI_LAB_BASE_URL}${input.endpoint}/${input.jobId}`, {
        headers: { "X-API-Key": input.apiKey },
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        aiLabLogger.warn("Erro ao consultar status do job.", {
          analysisId: input.analysisId,
          jobId: input.jobId,
          status: response.status,
        });
        // Retry on transient errors
        await sleep(AI_LAB_JOB_POLL_INTERVAL_MS);
        continue;
      }

      const data = (await response.json()) as AiLabJobResponse;

      if (data.progress && input.onProgress) {
        input.onProgress(data.progress);
      }

      if (data.status === "completed" && data.result) {
        aiLabLogger.info("Job do AI Lab concluído.", {
          analysisId: input.analysisId,
          jobId: input.jobId,
          elapsed: Date.now() - startTime,
        });
        return data.result as T;
      }

      if (data.status === "failed") {
        aiLabLogger.error("Job do AI Lab falhou.", {
          analysisId: input.analysisId,
          jobId: input.jobId,
          error: data.error,
        });
        return null;
      }

      // Still processing — wait and poll again
      await sleep(AI_LAB_JOB_POLL_INTERVAL_MS);
    } catch (err) {
      aiLabLogger.warn("Erro de rede ao consultar job.", {
        analysisId: input.analysisId,
        jobId: input.jobId,
        err,
      });
      await sleep(AI_LAB_JOB_POLL_INTERVAL_MS);
    }
  }

  aiLabLogger.error("Timeout esperando job do AI Lab.", {
    analysisId: input.analysisId,
    jobId: input.jobId,
    elapsed: Date.now() - startTime,
  });
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

export interface AiLabDocumentSelection {
  status?: string;
  primaryDocument?: unknown | null;
  supportingDocuments?: unknown[];
  ignoredDocuments?: unknown[];
  classifiedDocuments?: unknown[];
  warnings?: string[];
}

export interface AiLabProfessionalSource {
  section?: string;
  origin?: string;
  fileName?: string;
  page?: string | number;
  excerpt?: string;
}

export interface AiLabProfessionalReport {
  titulo_relatorio?: string;
  cabecalho?: unknown;
  conclusao_executiva?: string;
  dados_principais?: unknown;
  objeto_escopo_tecnico?: unknown;
  entregas_esperadas?: unknown;
  condicoes_para_participar?: unknown;
  habilitacao_exigida?: unknown;
  analise_tecnica_especifica?: unknown;
  taxas_custos_emolumentos?: unknown;
  pagamento_recebimento_execucao?: unknown;
  inconsistencias_saneamento?: unknown;
  checklist_operacional?: unknown;
  estrategia_preco?: unknown;
  sancoes_riscos_contratuais?: unknown;
  minuta_pedido_esclarecimento?: unknown;
  conclusao_final?: unknown;
  fontes_utilizadas?: AiLabProfessionalSource[];
  alertas_de_qualidade?: string[];
  [key: string]: unknown;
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
  datasImportantes?: string[];
  valoresEConceitosFinanceiros?: string[];
  documentosHabilitacao?: string[];
  declaracoesObrigatorias?: string[];
  riscosPrincipais?: string[];
  recomendacoes?: string[];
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

export interface AiLabEditalAnalysisResponse {
  analysisId?: string;
  analysisRunId?: string | null;
  pdfAvailable?: boolean;
  documentSelection?: AiLabDocumentSelection;
  professionalReport?: AiLabProfessionalReport;
  result?: AiLabEditalAnalysis;
  [key: string]: unknown;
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
  const serverToServerKey = AI_LAB_API_KEY.trim();

  if (serverToServerKey) {
    if (!hasLoggedProvisioningDisabledWarning) {
      aiLabLogger.warn(
        "Provisionamento automático por usuário está desativado: usando chave server-to-server em vez de chave salva no usuário.",
        {
          userId: input.userId,
          keySource: "AI_LAB_API_KEY",
          ignoredUserKey: Boolean(input.currentKey),
        }
      );
      hasLoggedProvisioningDisabledWarning = true;
    }

    // Futuro: reativar provisionamento por usuário quando o AI LAB expuser /api/keys.
    // Por enquanto, chaves antigas salvas no usuário podem ter sido revogadas e
    // causam "Erro ao validar API key" no AI Lab. A chave global é a fonte válida.
    return serverToServerKey;
  }

  if (input.currentKey) return input.currentKey;

  aiLabLogger.warn("Nenhuma chave de análise do AI LAB configurada.", {
    userId: input.userId,
    hasAdminKey: Boolean(AI_LAB_ADMIN_KEY),
  });

  return null;
}

export function resolveAiLabServerApiKey() {
  if (AI_LAB_API_KEY) {
    return AI_LAB_API_KEY;
  }

  if (AI_LAB_ADMIN_KEY) {
    return AI_LAB_ADMIN_KEY;
  }

  return null;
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
    originalFilename: string;
    relativePath: string;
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

  if (documents.length === 1) {
    const [document] = documents;
    const manifest = [
      {
        documentId: document.documentId ?? null,
        filename: document.filename,
        originalFilename: document.filename,
        relativePath: document.filename,
        mimeType: document.mimeType ?? null,
        bucket: document.bucket ?? null,
        category: document.category ?? null,
        sizeBytes: document.buffer.length,
      },
    ];

    return {
      buffer: document.buffer,
      filename: document.filename,
      mimeType: document.mimeType || "application/octet-stream",
      originalDocumentCount: 1,
      manifest,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const AdmZip = require("adm-zip") as new () => {
    addFile(name: string, data: Buffer): void;
    toBuffer(): Buffer;
  };
  const zip = new AdmZip();
  const manifest: PreparedAiLabUpload["manifest"] = [];

  documents.forEach((document, index) => {
    const zipEntryName = `${String(index + 1).padStart(2, "0")}-${sanitizeZipEntryName(document.filename, index)}`;
    zip.addFile(zipEntryName, document.buffer);

    manifest.push({
      documentId: document.documentId ?? null,
      filename: zipEntryName,
      originalFilename: document.filename,
      relativePath: zipEntryName,
      mimeType: document.mimeType ?? null,
      bucket: document.bucket ?? null,
      category: document.category ?? null,
      sizeBytes: document.buffer.length,
    });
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
  /** Override the polling max-wait. Use a value < Railway HTTP timeout when
   *  called from a synchronous HTTP request handler. Default: AI_LAB_JOB_MAX_WAIT_MS. */
  maxPollWaitMs?: number;
}): Promise<AiLabEditalAnalysisResponse | null> {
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

    const uploadArrayBuffer = preparedUpload.buffer.buffer.slice(
      preparedUpload.buffer.byteOffset,
      preparedUpload.buffer.byteOffset + preparedUpload.buffer.byteLength
    ) as ArrayBuffer;
    const formData = new FormData();
    formData.append(
      "edital",
      new Blob([uploadArrayBuffer], { type: preparedUpload.mimeType }),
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

    const responseData = await response.json();

    // Async mode: AI Lab retorna 202 com jobId — fazer polling
    if (response.status === 202 && responseData.jobId) {
      aiLabLogger.info("AI Lab enfileirou análise de edital (async).", {
        analysisId: input.analysisId,
        jobId: responseData.jobId,
      });

      const result = await pollAiLabJob<AiLabEditalAnalysisResponse>({
        jobId: responseData.jobId,
        endpoint: "/api/analyze-edital/job",
        apiKey: input.apiKey,
        analysisId: input.analysisId,
        maxWaitMs: input.maxPollWaitMs,
      });

      if (result) {
        const legacyResult = extractLegacyEditalAnalysisPayload(result);
        aiLabLogger.info("AI Lab análise de edital concluída (async).", {
          analysisId: input.analysisId,
          decision: legacyResult?.decision,
          confidence: legacyResult?.confidence,
          documentCount: preparedUpload.originalDocumentCount,
        });
      }
      return result;
    }

    // Sync mode (fallback): AI Lab retorna 200 com resultado direto
    const data = responseData as AiLabEditalAnalysisResponse;
    const legacyResult = extractLegacyEditalAnalysisPayload(data);
    const primaryDocumentFilename = extractPrimaryDocumentFilename(data.documentSelection?.primaryDocument);

    aiLabLogger.info("AI Lab análise de edital concluída.", {
      analysisId: input.analysisId,
      decision: legacyResult?.decision,
      confidence: legacyResult?.confidence,
      analysisRunId: data.analysisRunId ?? null,
      pdfAvailable: data.pdfAvailable ?? false,
      documentSelectionStatus: data.documentSelection?.status ?? null,
      primaryDocumentFilename,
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

    const responseData = await response.json();

    // Async mode: AI Lab retorna 202 com jobId — fazer polling
    if (response.status === 202 && responseData.jobId) {
      aiLabLogger.info("AI Lab enfileirou análise de recurso (async).", {
        analysisId: input.analysisId,
        jobId: responseData.jobId,
      });

      const result = await pollAiLabJob<AiLabRecursoAnalysis>({
        jobId: responseData.jobId,
        endpoint: "/api/analyze-recurso/job",
        apiKey: input.apiKey,
        analysisId: input.analysisId,
      });

      if (result) {
        aiLabLogger.info("AI Lab análise de recurso concluída (async).", {
          analysisId: input.analysisId,
          decision: result.decision,
          irregularidades: result.irregularidades?.length,
        });
      }
      return result;
    }

    // Sync mode (fallback): AI Lab retorna 200 com resultado direto
    const data = responseData as AiLabRecursoAnalysis;
    aiLabLogger.info("AI Lab análise de recurso concluída (sync).", {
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
  apiKey?: string | null;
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
 * Usa chave server-to-server (AI_LAB_API_KEY com fallback para AI_LAB_ADMIN_KEY).
 * Retorna null se o serviço estiver indisponível ou não configurado.
 */
export async function chatWithAiLab(payload: AiLabChatPayload): Promise<AiLabChatRawResponse | null> {
  const apiKey = payload.apiKey?.trim() || resolveAiLabServerApiKey();

  if (!apiKey) {
    aiLabLogger.warn("Chave server-to-server do AI LAB não configurada — chat externo indisponível.", {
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
          "X-API-Key": apiKey,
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
    if (!data || typeof data.answer !== "string" || data.answer.trim().length === 0) {
      aiLabLogger.warn("AI Lab chat retornou payload sem resposta utilizável.", {
        userId: payload.userId,
        provider: data?.provider,
      });
      return null;
    }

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

function isPdfBuffer(buffer: Buffer) {
  return buffer.length > 4 && buffer.subarray(0, 4).toString("utf8") === "%PDF";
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

export async function downloadAiLabEditalReportPdf(input: {
  apiKey: string;
  analysisId: string;
  analysisRunId?: string | null;
  professionalReport?: AiLabProfessionalReport | null;
  documentSelection?: AiLabDocumentSelection | null;
  rawResponse?: Record<string, unknown> | null;
}): Promise<{ filename: string; content: Buffer } | null> {
  const filename = `relatorio-analise-edital-${input.analysisId}.pdf`;

  if (input.analysisRunId) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), AI_LAB_TIMEOUT_MS);

      let response: Response;
      try {
        response = await fetch(
          `${AI_LAB_BASE_URL}/api/analyze-edital/history/${encodeURIComponent(input.analysisRunId)}/report.pdf`,
          {
            method: "GET",
            headers: { "X-API-Key": input.apiKey },
            signal: controller.signal,
          }
        );
      } finally {
        clearTimeout(timeout);
      }

      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer();
        const content = Buffer.from(arrayBuffer);
        if (!isPdfBuffer(content)) {
          aiLabLogger.warn("AI Lab GET de PDF por runId retornou conteúdo que não é PDF; tentando fallback por payload.", {
            analysisId: input.analysisId,
            analysisRunId: input.analysisRunId,
            contentType: response.headers.get("content-type")
          });
        } else {
          return {
            filename,
            content,
          };
        }
      }

      const body = await response.text().catch(() => "");
      aiLabLogger.warn("AI Lab GET de PDF por runId falhou; tentando fallback por payload.", {
        analysisId: input.analysisId,
        analysisRunId: input.analysisRunId,
        status: response.status,
        body,
      });
    } catch (err) {
      aiLabLogger.warn("Erro no GET de PDF por runId; tentando fallback por payload.", {
        analysisId: input.analysisId,
        analysisRunId: input.analysisRunId,
        err,
      });
    }
  }

  const fallbackRaw = input.rawResponse && typeof input.rawResponse === "object"
    ? input.rawResponse
    : null;
  const professionalReport =
    input.professionalReport ??
    ((fallbackRaw?.professionalReport as AiLabProfessionalReport | undefined) ?? null);
  const documentSelection =
    input.documentSelection ??
    ((fallbackRaw?.documentSelection as AiLabDocumentSelection | undefined) ?? null);
  const analysisRunId =
    input.analysisRunId ??
    (typeof fallbackRaw?.analysisRunId === "string" ? fallbackRaw.analysisRunId : null);

  if (!professionalReport) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_LAB_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${AI_LAB_BASE_URL}/api/analyze-edital/report.pdf`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": input.apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          professionalReport,
          documentSelection,
          analysisRunId,
        }),
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      aiLabLogger.error("AI Lab POST de PDF por payload falhou.", {
        analysisId: input.analysisId,
        status: response.status,
        body,
      });
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    const content = Buffer.from(arrayBuffer);
    if (!isPdfBuffer(content)) {
      aiLabLogger.error("AI Lab POST de PDF por payload retornou conteúdo que não é PDF.", {
        analysisId: input.analysisId,
        contentType: response.headers.get("content-type")
      });
      return null;
    }

    return {
      filename,
      content,
    };
  } catch (err) {
    aiLabLogger.error("Erro ao baixar PDF de relatório do AI Lab.", {
      analysisId: input.analysisId,
      err,
    });
    return null;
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
  result: AiLabEditalAnalysisResponse,
  _analysisId: string
): AiReportInsight {
  if (result.professionalReport) {
    return adaptAiLabProfessionalReportToReportInsight(result, _analysisId);
  }

  const legacyResult = extractLegacyEditalAnalysisPayload(result);

  if (!legacyResult) {
    const resultRecord = result as Record<string, unknown>;
    const rawText =
      readRecordString(resultRecord, "fullReport", "full_report", "reportText", "report_text") ||
      (typeof result.rawResponse === "string"
        ? result.rawResponse
        : result.rawResponse != null
          ? String(result.rawResponse)
          : "");
    const executiveSummary =
      readRecordString(resultRecord, "summary", "executiveSummary", "executive_summary") ||
      "A análise foi concluída, mas o retorno não trouxe os campos estruturados esperados.";
    const basicInfoRaw = resultRecord.basicInfo;
    const basicInfo =
      basicInfoRaw && typeof basicInfoRaw === "object"
        ? {
            objeto:
              readRecordString(basicInfoRaw as Record<string, unknown>, "objeto", "object", "objetoResumo") ??
              "Ver relatório completo",
            orgao: readRecordString(basicInfoRaw as Record<string, unknown>, "orgao", "agency") ?? "",
            dataSessao:
              readRecordString(basicInfoRaw as Record<string, unknown>, "dataSessao", "sessionDate") ?? "",
            valorEstimado:
              readRecordString(basicInfoRaw as Record<string, unknown>, "valorEstimado", "estimatedValue") ?? "",
          }
        : { objeto: "Ver relatório completo", orgao: "", dataSessao: "", valorEstimado: "" };

    const attentionPoints = readStringList(resultRecord, "attentionPoints", "attention_points");
    const evidenceHighlights = readStringList(resultRecord, "evidenceHighlights", "evidence_highlights");
    const criticalAlerts = readStringList(resultRecord, "criticalAlerts", "critical_alerts");
    const criticalFindings = readStringList(resultRecord, "criticalFindings", "critical_findings");
    const manualReviewFocus = readStringList(resultRecord, "manualReviewFocus", "manual_review_focus");
    const nextSteps = readStringList(resultRecord, "nextSteps", "next_steps");

    return {
      provider: "openai",
      model: "ai-lab",
      generatedAt: new Date().toISOString(),
      executiveSummary,
      fullReport: rawText.length > 0 ? rawText : undefined,
      finalDecision: {
        decision: "ANALISAR_MANUALMENTE",
        summary: executiveSummary || "Análise concluída. Revise os dados brutos no relatório completo.",
        favorPoints: [],
        attentionPoints,
        basicInfo,
        sourceVersion: "v2" as const,
      },
      evidenceHighlights,
      criticalAlerts,
      riskOutlook: readRecordString(resultRecord, "riskOutlook", "risk_outlook") || "",
      criticalFindings,
      manualReviewFocus:
        manualReviewFocus.length > 0
          ? manualReviewFocus
          : ["Confirmar dados no edital oficial antes de decidir."],
      appealSupportPoints: [],
      nextSteps:
        nextSteps.length > 0
          ? nextSteps
          : ["Reprocessar a análise para gerar relatório estruturado."],
      cautionNote:
        readRecordString(resultRecord, "cautionNote", "caution_note") ||
        "Leitura assistiva gerada pelo AI Lab. Valide os pontos críticos no edital oficial, anexos e documentos internos antes de protocolar proposta.",
      aiLabAnalysisRunId: result.analysisRunId ?? null,
      aiLabPdfAvailable: result.pdfAvailable ?? false,
      aiLabRawResponse: result as Record<string, unknown>,
    };
  }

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

  const executiveStatus = decisionMap[legacyResult.decision];
  const finalDecision = executiveStatusToFinalDecision(executiveStatus);
  const fullReport = buildAiLabFullReport(legacyResult);
  const criticalFindings = compactAiLabTexts([
    legacyResult.condicaoCritica,
    legacyResult.riscoCentral,
    legacyResult.descricaoRiscoCentral,
    ...formatRiskItems(legacyResult.matrizRiscos),
    ...(legacyResult.legalRisks ?? []),
    ...(legacyResult.operationalRisks ?? []),
    ...(legacyResult.commercialRisks ?? [])
  ]);
  const habilitationFocus = compactAiLabTexts([
    ...formatHabilitationItems(legacyResult.tabelaHabilitacao),
    ...(legacyResult.requiredDocuments ?? []),
  ]);
  const deadlineFocus = compactAiLabTexts([
    legacyResult.metadata?.dataAbertura ? `Abertura: ${legacyResult.metadata.dataAbertura}` : null,
    legacyResult.metadata?.dataLimitePropostas ? `Limite de propostas: ${legacyResult.metadata.dataLimitePropostas}` : null,
    legacyResult.metadata?.dataImpugnacao ? `Prazo de impugnação: ${legacyResult.metadata.dataImpugnacao}` : null,
    ...(legacyResult.orientacoesPrazos ?? []),
  ]);
  const formalIssues = formatInconsistencyItems(legacyResult.inconsistencias);
  const favorPoints = compactAiLabTexts([
    legacyResult.atratividade,
    legacyResult.viabilidadeTecnica,
    legacyResult.analiseComercial,
    ...formatCommercialScenarioItems(legacyResult.cenariosComerciais)
  ]);
  const appealSupportPoints = compactAiLabTexts([
    legacyResult.enquadramentoLegal,
    ...(legacyResult.legalGrounding ?? []),
    ...(legacyResult.restrictiveClauses ?? []),
    ...formalIssues
  ]);
  const nextSteps = compactAiLabTexts([
    ...(legacyResult.estrategiaParticipacao ?? []),
    ...(legacyResult.recommendedActions ?? []),
    legacyResult.faixaRecomendadaProposta,
    legacyResult.recomendacaoFinal,
    legacyResult.parecerFinal
  ]);
  const executiveSummary =
    legacyResult.conclusaoExecutiva?.trim() ||
    legacyResult.executiveSummary?.trim() ||
    legacyResult.summary?.trim() ||
    legacyResult.parecerFinal?.trim() ||
    "Análise consultiva do AI Lab concluída para apoiar a decisão sobre participação.";
  const finalConclusion =
    legacyResult.recomendacaoFinal?.trim() || legacyResult.parecerFinal?.trim() || executiveSummary;
  const riskOutlook = compactAiLabTexts([legacyResult.riscoCentral, legacyResult.descricaoRiscoCentral]).join(" ");
  const strategy = compactAiLabTexts([
    legacyResult.faixaRecomendadaProposta,
    ...(legacyResult.estrategiaParticipacao ?? [])
  ]).join("\n");
  const cautionNote =
    legacyResult.warning?.trim() ||
    "Leitura assistiva gerada pelo AI Lab. Valide os pontos críticos no edital oficial, anexos e documentos internos antes de protocolar proposta.";

  return {
    provider: "openai",
    model: "ai-lab",
    generatedAt: new Date().toISOString(),
    executiveSummary,
    fullReport,
    finalConclusion,
    technicalAnalysis: compactAiLabTexts([
      legacyResult.escopoReal,
      ...(legacyResult.itensEscopo ?? []),
      legacyResult.viabilidadeTecnica,
      ...formatTechnicalRequirementItems(legacyResult.requisitosTecnicos)
    ]).join("\n"),
    commercialViability: compactAiLabTexts([
      legacyResult.analiseComercial,
      ...formatCommercialScenarioItems(legacyResult.cenariosComerciais),
      legacyResult.faixaRecomendadaProposta
    ]).join("\n"),
    riskOutlook: riskOutlook || undefined,
    strategy: strategy || undefined,
    difficultyLevel: riskMap[legacyResult.nivelRisco],
    evidenceHighlights: favorPoints,
    criticalFindings,
    criticalAlerts: criticalFindings,
    pointsOfAttention: compactAiLabTexts([
      legacyResult.condicaoCritica,
      legacyResult.descricaoRiscoCentral,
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
        objeto: cleanAiLabText(legacyResult.metadata?.objeto) ?? null,
        orgao: cleanAiLabText(legacyResult.metadata?.orgao) ?? null,
        dataSessao: cleanAiLabText(legacyResult.metadata?.dataAbertura) ?? null,
        valorEstimado: cleanAiLabText(legacyResult.metadata?.valorEstimado) ?? null,
      },
      sourceVersion: "v2",
    },
    extractedSignals: {
      objectSummary:
        cleanAiLabText(legacyResult.metadata?.objeto) ??
        cleanAiLabText(legacyResult.escopoReal) ??
        cleanAiLabText(legacyResult.atratividade) ??
        "Objeto não identificado pelo AI Lab.",
      technicalComplexity:
        legacyResult.nivelRisco === "BAIXO"
          ? "low"
          : legacyResult.nivelRisco === "MODERADO"
            ? "medium"
            : "high",
      criticalRequirements: compactAiLabTexts([
        ...criticalFindings,
        ...formatTechnicalRequirementItems(legacyResult.requisitosTecnicos),
        ...habilitationFocus
      ]),
      deadlines: deadlineFocus,
      qualificationRisks: habilitationFocus,
      operationalRisks: compactAiLabTexts([
        ...(legacyResult.operationalRisks ?? []),
        ...(legacyResult.obrigacoesExecucao ?? [])
      ]),
      legalRisks: compactAiLabTexts([
        ...(legacyResult.legalRisks ?? []),
        ...appealSupportPoints,
        ...criticalFindings
      ]),
      targetingSignals: compactAiLabTexts(legacyResult.restrictiveClauses ?? []),
      estimatedMargin: "medium",
      estimatedCompetition: "medium",
    },
    datasImportantes: legacyResult.datasImportantes,
    valoresEConceitosFinanceiros: legacyResult.valoresEConceitosFinanceiros,
    documentosHabilitacao: legacyResult.documentosHabilitacao,
    declaracoesObrigatorias: legacyResult.declaracoesObrigatorias,
    riscosPrincipais: legacyResult.riscosPrincipais,
    recomendacoes: legacyResult.recomendacoes,
    aiLabAnalysisRunId: result.analysisRunId ?? null,
    aiLabPdfAvailable: result.pdfAvailable ?? false,
    aiLabDocumentSelection: result.documentSelection as unknown as Record<string, unknown> | undefined,
    aiLabProfessionalReport: result.professionalReport,
    aiLabRawResponse: result as Record<string, unknown>,
  };
}

/**
 * Converte um AiLabProfessionalReport estruturado em texto narrativo legível,
 * compatível com o componente NarrativeText do LicitaCheck.
 * Evita exibir JSON bruto quando os campos especializados (markdown, fullReport, etc.) não existem.
 */
function buildNarrativeFromProfessionalReport(report: AiLabProfessionalReport | undefined | null): string {
  if (!report) return "";

  const lines: string[] = [];

  function txt(val: unknown): string {
    if (!val) return "";
    if (typeof val === "string") return val.trim();
    if (typeof val === "number" || typeof val === "boolean") return String(val);
    return "";
  }

  function cleanVal(val: unknown): string {
    const t = txt(val);
    return t && t !== "O edital não informa expressamente" && t !== "Não informado" && t !== "null" ? t : "";
  }

  function labelize(key: string): string {
    return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function valueToText(val: unknown): string {
    const primitive = cleanVal(val);
    if (primitive) return primitive;

    if (Array.isArray(val)) {
      return val
        .map((item) => valueToText(item))
        .filter(Boolean)
        .join("; ");
    }

    if (val && typeof val === "object") {
      return Object.entries(val as Record<string, unknown>)
        .map(([k, v]) => {
          const value = valueToText(v);
          return value ? `${labelize(k)}: ${value}` : null;
        })
        .filter(Boolean)
        .join(" | ");
    }

    return "";
  }

  let sectionCounter = 1;
  function addSection(title: string, body: string) {
    const bodyClean = body.trim();
    if (!bodyClean) return;
    lines.push(`${sectionCounter++}. ${title}`);
    lines.push(bodyClean);
    lines.push("");
  }

  function objToLines(obj: unknown): string {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
    return Object.entries(obj as Record<string, unknown>)
      .map(([k, v]) => {
        const label = labelize(k);
        const value = valueToText(v);
        return value ? `${label}: ${value}` : null;
      })
      .filter(Boolean)
      .join("\n");
  }

  function arrToLines(arr: unknown): string {
    if (!Array.isArray(arr) || arr.length === 0) return "";
    return arr
      .map((item) => {
        const t = valueToText(item);
        return t ? `- ${t}` : null;
      })
      .filter(Boolean)
      .join("\n");
  }

  // Título
  const titulo = cleanVal(report.titulo_relatorio);
  if (titulo) {
    lines.push(titulo);
    lines.push("");
  }

  // Conclusão executiva
  const conclusao = report.conclusao_executiva as Record<string, unknown> | undefined;
  if (conclusao && typeof conclusao === "object") {
    const parts: string[] = [];
    const resumo = cleanVal(conclusao["resumo"]);
    if (resumo) parts.push(resumo);
    const rec = cleanVal(conclusao["recomendacao"]);
    if (rec) parts.push(`Recomendação: ${rec}`);
    const rf = cleanVal(conclusao["risco_financeiro"]);
    if (rf) parts.push(`Risco financeiro: ${rf}`);
    const rd = cleanVal(conclusao["risco_documental"] ?? conclusao["risco_inabilitacao"]);
    if (rd) parts.push(`Risco documental: ${rd}`);
    if (parts.length > 0) addSection("Conclusão Executiva", parts.join("\n"));
  } else if (typeof report.conclusao_executiva === "string") {
    const t = cleanVal(report.conclusao_executiva);
    if (t) addSection("Conclusão Executiva", t);
  }

  // Dados principais
  const dados = report.dados_principais as Record<string, unknown> | undefined;
  if (dados && typeof dados === "object") {
    const dadoLines = objToLines(dados);
    if (dadoLines) addSection("Dados do Certame", dadoLines);
  }

  // Objeto e escopo técnico
  const objeto = report.objeto_escopo_tecnico as Record<string, unknown> | undefined;
  if (objeto && typeof objeto === "object") {
    const obj = cleanVal(objeto["objeto"] ?? objeto["descricao"]);
    const resto = objToLines(
      Object.fromEntries(Object.entries(objeto).filter(([k]) => k !== "objeto" && k !== "descricao"))
    );
    const body = [obj, resto].filter(Boolean).join("\n");
    if (body) addSection("Objeto e Escopo Técnico", body);
  }

  // Entregas esperadas
  if (Array.isArray(report.entregas_esperadas)) {
    const body = arrToLines(report.entregas_esperadas);
    if (body) addSection("Entregas Esperadas", body);
  }

  // Condições para participar
  const conds = report.condicoes_para_participar;
  if (conds && typeof conds === "object" && !Array.isArray(conds)) {
    const body = objToLines(conds);
    if (body) addSection("Condições para Participar", body);
  }

  // Habilitação exigida
  if (Array.isArray(report.habilitacao_exigida)) {
    const body = arrToLines(report.habilitacao_exigida);
    if (body) addSection("Habilitação Exigida", body);
  }

  // Análise técnica específica
  if (report.analise_tecnica_especifica && typeof report.analise_tecnica_especifica === "object") {
    const body = objToLines(report.analise_tecnica_especifica);
    if (body) addSection("Análise Técnica Específica", body);
  }

  // Taxas e custos
  if (report.taxas_custos_emolumentos && typeof report.taxas_custos_emolumentos === "object") {
    const body = objToLines(report.taxas_custos_emolumentos);
    if (body) addSection("Taxas e Custos", body);
  }

  // Pagamento, recebimento e execução
  if (report.pagamento_recebimento_execucao && typeof report.pagamento_recebimento_execucao === "object") {
    const body = objToLines(report.pagamento_recebimento_execucao);
    if (body) addSection("Pagamento e Execução", body);
  }

  // Inconsistências
  if (Array.isArray(report.inconsistencias_saneamento)) {
    const body = arrToLines(report.inconsistencias_saneamento);
    if (body) addSection("Inconsistências e Pontos de Atenção", body);
  }

  // Checklist operacional
  if (Array.isArray(report.checklist_operacional)) {
    const body = arrToLines(report.checklist_operacional);
    if (body) addSection("Checklist Operacional", body);
  }

  // Estratégia de preço
  if (report.estrategia_preco && typeof report.estrategia_preco === "object") {
    const body = objToLines(report.estrategia_preco);
    if (body) addSection("Estratégia de Preço", body);
  }

  // Sanções e riscos contratuais
  if (report.sancoes_riscos_contratuais && typeof report.sancoes_riscos_contratuais === "object") {
    const body = objToLines(report.sancoes_riscos_contratuais);
    if (body) addSection("Sanções e Riscos Contratuais", body);
  }

  // Conclusão final
  const conclusaoFinal = report.conclusao_final as Record<string, unknown> | undefined;
  if (conclusaoFinal && typeof conclusaoFinal === "object") {
    const body = objToLines(conclusaoFinal);
    if (body) addSection("Conclusão Final", body);
  }

  // Alertas de qualidade
  if (Array.isArray(report.alertas_de_qualidade)) {
    const body = arrToLines(report.alertas_de_qualidade);
    if (body) addSection("Alertas de Qualidade", body);
  }

  return lines.join("\n").trim();
}

export function adaptAiLabProfessionalReportToReportInsight(
  result: AiLabEditalAnalysisResponse,
  _analysisId: string
): AiReportInsight {
  const report = (result.professionalReport ?? {}) as Record<string, unknown>;
  const reportRecord = result.professionalReport
    ? (result.professionalReport as Record<string, unknown>)
    : null;

  const executiveSummary =
    readNestedString(
      report,
      ["conclusao_executiva", "resumo"],
      ["conclusao_executiva", "recomendacao"],
      ["conclusaoExecutiva", "resumo"],
      ["conclusaoExecutiva", "recomendacao"],
      ["conclusao_final", "resumo"],
      ["conclusao_final", "recomendacao"]
    ) ??
    readRecordString(report, "conclusaoExecutiva", "conclusao_executiva", "resumo_executivo") ??
    readRecordString(report, "parecerFinal", "parecer_final", "recomendacao_final") ??
    "Análise profissional do AI Lab concluída para apoiar a decisão sobre participação.";

  const decisionToken =
    readNestedString(
      report,
      ["decisaoFinal", "decisao"],
      ["decisao_final", "decisao"],
      ["recomendacaoFinal", "decisao"],
      ["recomendacao_final", "decisao"],
      ["conclusao_final", "decisao"],
      ["conclusao_final", "recomendacao"],
      ["conclusao_executiva", "recomendacao"]
    ) ??
    readRecordString(report, "recomendacaoFinal", "recomendacao_final");
  const executiveStatus = inferExecutiveStatusFromTexts([
    decisionToken,
    executiveSummary,
    readRecordString(report, "parecerFinal", "parecer_final")
  ]);
  const finalDecision = executiveStatusToFinalDecision(executiveStatus);

  const favorPoints = compactAiLabTexts([
    ...readStringList(report, "pontosFavoraveis", "pontos_favoraveis"),
    ...readStringList(report, "evidenciasFavoraveis", "evidencias_favoraveis")
  ]);
  const attentionPoints = compactAiLabTexts([
    ...readStringList(report, "pontosCriticos", "pontos_criticos"),
    ...readStringList(report, "riscos", "riscos_principais"),
    ...readStringList(report, "lacunas", "gaps")
  ]);
  const nextSteps = compactAiLabTexts([
    ...readStringList(report, "proximosPassos", "proximos_passos"),
    ...readStringList(report, "acoesRecomendadas", "acoes_recomendadas"),
    readRecordString(report, "recomendacaoFinal", "recomendacao_final")
  ]);

  const cautionNote =
    readRecordString(report, "cautionNote", "nota_cautela") ??
    "Leitura assistiva gerada pelo AI Lab. Valide os pontos críticos no edital oficial, anexos e documentos internos antes de protocolar proposta.";

  const narrativeFullReport = buildNarrativeFromProfessionalReport(
    result.professionalReport as AiLabProfessionalReport
  );
  const fullReport =
    (readRecordString(report, "markdown", "fullReport", "full_report", "textoCompleto", "texto_completo") ??
      narrativeFullReport) ||
    executiveSummary;

  return {
    provider: "openai",
    model: "ai-lab",
    generatedAt: new Date().toISOString(),
    executiveSummary,
    fullReport,
    criticalFindings: attentionPoints,
    criticalAlerts: attentionPoints,
    pointsOfAttention: attentionPoints,
    manualReviewFocus: attentionPoints,
    evidenceHighlights: favorPoints,
    appealSupportPoints: compactAiLabTexts([
      ...readStringList(report, "fundamentosLegais", "fundamentos_legais")
    ]),
    nextSteps,
    cautionNote,
    finalDecision: {
      decision: finalDecision,
      summary: executiveSummary,
      favorPoints,
      attentionPoints,
      basicInfo: {
        objeto:
          readNestedString(report, ["objeto_escopo_tecnico", "objeto"], ["dados_principais", "objeto"]) ??
          readRecordString(report, "objeto") ??
          null,
        orgao:
          readNestedString(report, ["dados_principais", "orgao"], ["cabecalho", "orgao"]) ??
          readRecordString(report, "orgao") ??
          null,
        dataSessao:
          readNestedString(report, ["dados_principais", "data_sessao"], ["dados_principais", "dataSessao"]) ??
          readRecordString(report, "dataSessao", "data_sessao") ??
          null,
        valorEstimado:
          readNestedString(report, ["dados_principais", "valor_estimado"], ["dados_principais", "valorEstimado"]) ??
          readRecordString(report, "valorEstimado", "valor_estimado") ??
          null,
      },
      sourceVersion: "v2",
    },
    aiLabAnalysisRunId: result.analysisRunId ?? null,
    aiLabPdfAvailable: result.pdfAvailable ?? false,
    aiLabDocumentSelection: result.documentSelection as unknown as Record<string, unknown> | undefined,
    aiLabProfessionalReport: reportRecord ?? undefined,
    aiLabRawResponse: result as Record<string, unknown>,
    extractedSignals: {
      objectSummary:
        readNestedString(report, ["objeto_escopo_tecnico", "objeto"], ["dados_principais", "objeto"]) ??
        readRecordString(report, "objeto") ??
        readRecordString(report, "resumo_objeto") ??
        "Objeto não identificado pelo AI Lab.",
      technicalComplexity: "medium",
      criticalRequirements: attentionPoints,
      deadlines: readStringList(report, "prazos", "orientacoesPrazos", "orientacoes_prazos"),
      qualificationRisks: readStringList(
        report,
        "riscosHabilitacao",
        "riscos_habilitacao",
        "documentosCriticos",
        "documentos_criticos"
      ),
      operationalRisks: readStringList(report, "riscosOperacionais", "riscos_operacionais"),
      legalRisks: readStringList(report, "riscosLegais", "riscos_legais"),
      targetingSignals: readStringList(report, "sinaisDirecionamento", "sinais_direcionamento"),
      estimatedMargin: "medium",
      estimatedCompetition: "medium",
    },
  };
}

function extractLegacyEditalAnalysisPayload(
  payload: AiLabEditalAnalysisResponse
): AiLabEditalAnalysis | null {
  if (payload.result && typeof payload.result === "object") {
    return payload.result;
  }

  const asLegacy = payload as Partial<AiLabEditalAnalysis>;

  if (typeof asLegacy.decision !== "string") {
    return null;
  }

  return asLegacy as AiLabEditalAnalysis;
}

function extractPrimaryDocumentFilename(primaryDocument: unknown) {
  if (!primaryDocument || typeof primaryDocument !== "object") {
    return null;
  }

  const asRecord = primaryDocument as Record<string, unknown>;
  const candidates = [
    asRecord.filename,
    asRecord.fileName,
    asRecord.originalFilename,
    asRecord.originalFileName,
    asRecord.name,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return null;
}

function normalizeTextToken(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function inferExecutiveStatusFromTexts(texts: Array<string | null | undefined>) {
  const content = normalizeTextToken(texts.filter((item): item is string => Boolean(item)).join(" "));

  if (!content) {
    return "ENTRAR_COM_CAUTELA" as const;
  }

  if (
    content.includes("nao participar") ||
    content.includes("não participar") ||
    content.includes("descartar") ||
    content.includes("nao priorizar") ||
    content.includes("não priorizar") ||
    content.includes("impugnar") ||
    content.includes("inviavel")
  ) {
    return "NAO_PRIORIZAR" as const;
  }

  if (
    content.includes("cautela") ||
    content.includes("analisar") ||
    content.includes("atencao") ||
    content.includes("atenção") ||
    content.includes("esclarecimento") ||
    content.includes("condicionado")
  ) {
    return "ENTRAR_COM_CAUTELA" as const;
  }

  if (
    content.includes("participar") ||
    content.includes("priorizar") ||
    content.includes("prosseguir") ||
    content.includes("viavel") ||
    content.includes("favoravel")
  ) {
    return "PRIORIZAR" as const;
  }

  return "ENTRAR_COM_CAUTELA" as const;
}

function readRecordString(record: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") {
      const cleaned = cleanAiLabText(value);
      if (cleaned) {
        return cleaned;
      }
    }
  }

  return null;
}

function readNestedString(record: Record<string, unknown>, ...paths: string[][]) {
  for (const path of paths) {
    let current: unknown = record;

    for (const segment of path) {
      if (!current || typeof current !== "object") {
        current = null;
        break;
      }

      current = (current as Record<string, unknown>)[segment];
    }

    if (typeof current === "string") {
      const cleaned = cleanAiLabText(current);
      if (cleaned) {
        return cleaned;
      }
    }
  }

  return null;
}

function readStringList(record: Record<string, unknown>, ...keys: string[]) {
  const items: string[] = [];

  for (const key of keys) {
    const value = record[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const item of value) {
      if (typeof item === "string") {
        items.push(item);
        continue;
      }

      if (item && typeof item === "object") {
        const asRecord = item as Record<string, unknown>;
        const summarized = readRecordString(
          asRecord,
          "descricao",
          "description",
          "texto",
          "text",
          "resumo",
          "summary"
        );
        if (summarized) {
          items.push(summarized);
          continue;
        }

        const fallbackSummary = Object.entries(asRecord)
          .map(([key, value]) => {
            const cleaned =
              typeof value === "string" || typeof value === "number" || typeof value === "boolean"
                ? cleanAiLabText(String(value))
                : null;

            return cleaned ? `${key.replace(/_/g, " ")}: ${cleaned}` : null;
          })
          .filter((value): value is string => Boolean(value))
          .slice(0, 6)
          .join(" | ");

        if (fallbackSummary) {
          items.push(fallbackSummary);
        }
      }
    }
  }

  return compactAiLabTexts(items);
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

// ---------------------------------------------------------------------------
// PNCP Monitoring — busca e monitoramento de editais via AI Lab
// ---------------------------------------------------------------------------

export interface AiLabPncpEdital {
  id: string;
  numeroControlePNCP: string;
  cnpjOrgao: string;
  razaoSocialOrgao: string;
  uf: string;
  municipio?: string;
  modalidade: string;
  objetoCompra: string;
  valorEstimado?: number;
  dataPublicacao?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  linkSistemaOrigem?: string;
  relevanceScore?: number;
  analyzed: boolean;
}

export interface AiLabPncpSearchResult {
  totalRegistros: number;
  totalPaginas: number;
  data: Array<{
    numeroControlePNCP: string;
    objetoCompra: string;
    orgaoEntidade: { cnpj: string; razaoSocial: string };
    unidadeOrgao: { ufSigla: string; municipioNome?: string };
    valorTotalEstimado?: number;
    modalidadeNome: string;
    dataPublicacaoPncp?: string;
    dataAberturaProposta?: string;
    linkSistemaOrigem?: string;
  }>;
}

/**
 * Busca editais diretamente no PNCP via proxy do AI Lab.
 */
export async function searchPncpViaAiLab(input: {
  apiKey: string;
  dataInicial: string;
  dataFinal: string;
  modalidade?: number;
  pagina?: number;
  tamanhoPagina?: number;
}): Promise<AiLabPncpSearchResult | null> {
  try {
    const params = new URLSearchParams({
      dataInicial: input.dataInicial,
      dataFinal: input.dataFinal,
    });
    if (input.modalidade) params.set("modalidade", String(input.modalidade));
    if (input.pagina) params.set("pagina", String(input.pagina));
    if (input.tamanhoPagina) params.set("tamanhoPagina", String(input.tamanhoPagina));

    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/pncp/search?${params}`, {
      headers: { "X-API-Key": input.apiKey },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as AiLabPncpSearchResult;
  } catch {
    return null;
  }
}

/**
 * Lista editais monitorados pelo AI Lab para o cliente.
 */
export async function getMonitoredEditais(input: {
  apiKey: string;
  limit?: number;
  offset?: number;
  uf?: string;
  minRelevance?: number;
}): Promise<AiLabPncpEdital[]> {
  try {
    const params = new URLSearchParams();
    if (input.limit) params.set("limit", String(input.limit));
    if (input.offset) params.set("offset", String(input.offset));
    if (input.uf) params.set("uf", input.uf);
    if (input.minRelevance) params.set("minRelevance", String(input.minRelevance));

    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/pncp/editais?${params}`, {
      headers: { "X-API-Key": input.apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return [];
    const data = (await response.json()) as { editais?: AiLabPncpEdital[] };
    return data.editais ?? [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Price History — referência de preços para precificação
// ---------------------------------------------------------------------------

export interface AiLabPriceStats {
  count: number;
  min: number | null;
  max: number | null;
  avg: number | null;
  median: number | null;
  stdDev: number | null;
}

/**
 * Busca estatísticas de preço para um item/serviço.
 */
export async function getAiLabPriceStats(input: {
  apiKey: string;
  query: string;
  uf?: string;
}): Promise<AiLabPriceStats | null> {
  try {
    const params = new URLSearchParams({ query: input.query });
    if (input.uf) params.set("uf", input.uf);

    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/prices/stats?${params}`, {
      headers: { "X-API-Key": input.apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as AiLabPriceStats;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Integrations — CNPJ e CEP via AI Lab (BrasilAPI proxy com cache)
// ---------------------------------------------------------------------------

export interface AiLabCnpjData {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string | null;
  situacao_cadastral: string;
  cnae_fiscal: number;
  cnae_fiscal_descricao: string;
  logradouro: string;
  numero: string;
  municipio: string;
  uf: string;
  cep: string;
  capital_social: number;
  [key: string]: unknown;
}

/**
 * Consulta CNPJ via AI Lab (com cache de 24h no Redis do AI Lab).
 */
export async function queryCnpjViaAiLab(input: {
  apiKey: string;
  cnpj: string;
}): Promise<AiLabCnpjData | null> {
  try {
    const cleanCnpj = input.cnpj.replace(/[^\d]/g, "");
    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/integrations/cnpj/${cleanCnpj}`, {
      headers: { "X-API-Key": input.apiKey },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as AiLabCnpjData;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Metrics — uso e consumo
// ---------------------------------------------------------------------------

export interface AiLabUsageMetrics {
  period: { days: number; since: string };
  usage: {
    totalAnalyses: number;
    recentAnalyses: number;
    recursoAnalyses: number;
    totalThisPeriod: number;
  };
  plan: {
    name: string;
    monthlyLimit: number;
    usedThisMonth: number;
    remaining: number;
  } | null;
  decisions: Array<{ decision: string; count: number }>;
}

/**
 * Busca métricas de uso do AI Lab para o cliente.
 */
export async function getAiLabUsageMetrics(input: {
  apiKey: string;
  days?: number;
}): Promise<AiLabUsageMetrics | null> {
  try {
    const params = input.days ? `?days=${input.days}` : "";
    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/metrics/usage${params}`, {
      headers: { "X-API-Key": input.apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as AiLabUsageMetrics;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Deep Health — status detalhado do AI Lab
// ---------------------------------------------------------------------------

export interface AiLabDeepHealth {
  status: "ok" | "degraded";
  services: Record<string, unknown>;
  queues: Record<string, unknown>;
  scheduler: Array<{ name: string; schedule: string; lastRun?: string }>;
  uptime: number;
}

/**
 * Health check detalhado do AI Lab (Redis, filas, scheduler).
 */
export async function getAiLabDeepHealth(apiKey: string): Promise<AiLabDeepHealth | null> {
  try {
    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/health/deep`, {
      headers: { "X-API-Key": apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    return (await response.json()) as AiLabDeepHealth;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// PNCP Direct Analysis — AI Lab baixa e analisa direto do PNCP
// ---------------------------------------------------------------------------

export interface AiLabPncpAnalysisResult {
  jobId?: string;
  status: "queued" | "completed";
  pncpDetail?: {
    objeto: string;
    orgao: string;
    modalidade: string;
    valorEstimado?: number;
    uf: string;
    dataAbertura?: string;
  };
  file?: { filename: string; size: number };
  result?: AiLabEditalAnalysisResponse;
}

/**
 * Envia apenas o numeroControlePNCP para o AI Lab.
 * O AI Lab baixa o edital direto do PNCP e analisa internamente.
 * Elimina o overhead de download + upload pelo LicitaCheck.
 */
export async function analyzePncpDirectly(input: {
  apiKey: string;
  numeroControlePNCP: string;
  pncpId?: string;
  ano?: number;
  sequencialCompra?: number;
  sequencialArquivo?: number;
  analysisId?: string;
  /** Override the polling max-wait. Use a value < Railway HTTP timeout when called
   *  from a synchronous HTTP request handler. Default: AI_LAB_JOB_MAX_WAIT_MS. */
  maxPollWaitMs?: number;
}): Promise<AiLabPncpAnalysisResult | null> {
  try {
    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/analyze-pncp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": input.apiKey,
      },
      signal: AbortSignal.timeout(60_000), // 60s para download + enqueue
      body: JSON.stringify({
        numeroControlePNCP: input.numeroControlePNCP,
        pncpId: input.pncpId,
        ano: input.ano,
        sequencialCompra: input.sequencialCompra,
        sequencialArquivo: input.sequencialArquivo,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      aiLabLogger.error("AI Lab analyze-pncp retornou erro.", {
        numeroControlePNCP: input.numeroControlePNCP,
        analysisId: input.analysisId,
        status: response.status,
        body,
      });
      return null;
    }

    const data = (await response.json()) as AiLabPncpAnalysisResult;

    // If async (202 + jobId), poll for result
    if (response.status === 202 && data.jobId) {
      aiLabLogger.info("AI Lab analyze-pncp enfileirado.", {
        numeroControlePNCP: input.numeroControlePNCP,
        jobId: data.jobId,
        objeto: data.pncpDetail?.objeto,
      });

      const result = await pollAiLabJob<AiLabEditalAnalysisResponse>({
        jobId: data.jobId,
        endpoint: "/api/analyze-edital/job",
        apiKey: input.apiKey,
        analysisId: input.analysisId ?? input.numeroControlePNCP,
        maxWaitMs: input.maxPollWaitMs,
      });

      return {
        ...data,
        status: "completed",
        result: result ?? undefined,
      };
    }

    // Sync response
    return { ...data, status: "completed" };
  } catch (err) {
    aiLabLogger.error("Erro ao chamar AI Lab analyze-pncp.", {
      numeroControlePNCP: input.numeroControlePNCP,
      err,
    });
    return null;
  }
}

/**
 * Envia batch de editais PNCP para análise direta no AI Lab.
 * Máximo 10 por batch.
 */
export async function analyzePncpBatch(input: {
  apiKey: string;
  items: Array<{ numeroControlePNCP: string }>;
}): Promise<Array<{ numeroControlePNCP: string; status: string; jobId?: string; error?: string }>> {
  try {
    const response = await fetch(`${AI_LAB_BASE_URL}/api/v1/analyze-pncp/batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": input.apiKey,
      },
      signal: AbortSignal.timeout(120_000), // 2 min para batch de 10
      body: JSON.stringify({ items: input.items }),
    });

    if (!response.ok) return [];
    const data = (await response.json()) as { results: Array<{ numeroControlePNCP: string; status: string; jobId?: string; error?: string }> };
    return data.results ?? [];
  } catch {
    return [];
  }
}
