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

export interface AiLabEditalAnalysis extends AiLabDecision {
  conclusaoExecutiva: string;
  condicaoCritica: string;
  atratividade: string;
  escopoReal: string;
  riscoCentral: string;
  descricaoRiscoCentral: string;
  analiseComercial: string;
  faixaRecomendadaProposta: string;
  parecerFinal: string;
  recomendacaoFinal: string;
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
  decision: "RECORRER" | "NAO_RECORRER" | "ANALISE_INSUFICIENTE";
  confidence: number;
  resumo: string;
  irregularidades: AiLabIrregularidade[];
  minutaRecurso: string;
  prazoRecurso: string | null;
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

/**
 * Envia um edital (PDF/DOCX) para análise no AI Lab.
 */
export async function analyzeEditalWithAiLab(input: {
  apiKey: string;
  editalBuffer: Buffer;
  editalFilename: string;
  analysisId: string;
}): Promise<AiLabEditalAnalysis | null> {
  try {
    const formData = new FormData();
    formData.append(
      "edital",
      new Blob([new Uint8Array(input.editalBuffer)], { type: "application/octet-stream" }),
      input.editalFilename
    );

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_LAB_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${AI_LAB_BASE_URL}/api/analyze`, {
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
  editalBuffer: Buffer;
  editalFilename: string;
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
    const formData = new FormData();
    formData.append(
      "edital",
      new Blob([new Uint8Array(input.editalBuffer)], { type: "application/octet-stream" }),
      input.editalFilename
    );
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

  return {
    provider: "openai",
    model: "ai-lab",
    generatedAt: new Date().toISOString(),
    executiveSummary: result.conclusaoExecutiva,
    fullReport: result.parecerFinal,
    finalConclusion: result.recomendacaoFinal,
    technicalAnalysis: result.escopoReal,
    commercialViability: result.analiseComercial,
    riskOutlook: result.riscoCentral,
    strategy: result.faixaRecomendadaProposta,
    difficultyLevel: riskMap[result.nivelRisco],
    criticalFindings: result.condicaoCritica ? [result.condicaoCritica] : [],
    manualReviewFocus: [],
    appealSupportPoints: [],
    nextSteps: [],
    cautionNote: result.warning ?? "",
    finalDecision: {
      decision: finalDecision,
      summary: result.conclusaoExecutiva,
      favorPoints: result.atratividade ? [result.atratividade] : [],
      attentionPoints: result.condicaoCritica ? [result.condicaoCritica] : [],
      basicInfo: {
        objeto: null,
        orgao: null,
        dataSessao: null,
        valorEstimado: null,
      },
      sourceVersion: "v2",
    },
    extractedSignals: {
      objectSummary: result.atratividade,
      technicalComplexity: result.nivelRisco === "BAIXO" ? "low" : result.nivelRisco === "MODERADO" ? "medium" : "high",
      criticalRequirements: result.condicaoCritica ? [result.condicaoCritica] : [],
      deadlines: [],
      qualificationRisks: [],
      operationalRisks: [],
      legalRisks: [],
      targetingSignals: [],
      estimatedMargin: "medium",
      estimatedCompetition: "medium",
    },
  };
}
