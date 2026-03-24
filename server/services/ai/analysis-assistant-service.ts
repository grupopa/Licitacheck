import { Prisma } from "@prisma/client";
import { z } from "zod";

import { parseReportSnapshot } from "@/lib/report-snapshot";
import type {
  AnalysisAssistantHistoryItem,
  AnalysisAssistantResponse,
  AnalysisAssistantResult
} from "@/types/assistant";
import type { AnalysisDetail } from "@/types/domain";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import { generateOllamaJson } from "@/server/services/ai/ollama-client";

const assistantLogger = logger.child({
  scope: "analysis-assistant-service"
});

const assistantPayloadSchema = z.object({
  headline: z.string().min(1).max(180),
  summary: z.string().min(1).max(1800),
  required_documents: z.array(z.string().min(1).max(220)).max(30),
  missing_or_unclear: z.array(z.string().min(1).max(280)).max(25),
  deadlines: z.array(z.string().min(1).max(260)).max(20),
  risks: z.array(z.string().min(1).max(280)).max(20),
  recommended_actions: z.array(z.string().min(1).max(280)).max(20),
  evidence: z.array(z.string().min(1).max(320)).max(20),
  confidence_note: z.string().min(1).max(360)
});

const assistantResponseSchema = z.object({
  headline: z.string().min(1),
  summary: z.string().min(1),
  requiredDocuments: z.array(z.string()),
  missingOrUnclear: z.array(z.string()),
  deadlines: z.array(z.string()),
  risks: z.array(z.string()),
  recommendedActions: z.array(z.string()),
  evidence: z.array(z.string()),
  confidenceNote: z.string().min(1)
});

function isAssistantStorageUnavailable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function limitText(value: string | null | undefined, maxLength: number) {
  if (!value) {
    return "";
  }

  const normalized = normalizeWhitespace(value);
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function normalizeList(items: string[], maxItems: number) {
  return [...new Set(items.map((item) => normalizeWhitespace(item)).filter(Boolean))].slice(
    0,
    maxItems
  );
}

function readJsonStringArray(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => (typeof item === "string" ? normalizeWhitespace(item) : ""))
    .filter(Boolean);
}

function readJsonFindingTitles(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (typeof item === "string") {
        return normalizeWhitespace(item);
      }

      if (item && typeof item === "object" && "title" in item) {
        return normalizeWhitespace(String(item.title));
      }

      return "";
    })
    .filter(Boolean);
}

function readWarnings(value: Prisma.JsonValue | null | undefined) {
  return readJsonStringArray(value).slice(0, 4);
}

function formatDateLabel(value: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short"
  }).format(value);
}

function mapStatusLabel(status: string | null | undefined) {
  if (status === "COMPLIANT") return "conforme";
  if (status === "PARTIALLY_COMPLIANT") return "parcial";
  if (status === "NON_COMPLIANT") return "nao conforme";
  if (status === "MANUAL_REVIEW") return "revisao manual";
  return "sem avaliacao";
}

function buildAssistantContext(analysis: AnalysisDetail, question: string) {
  const latestReport = analysis.generatedReports[0];
  const latestSnapshot = parseReportSnapshot(latestReport?.contentSnapshot ?? null);
  const opportunity = analysis.opportunityAssessment;
  const extractedDocumentExcerpts = analysis.uploadedDocuments
    .filter((document) => Boolean(document.extractedText))
    .slice(0, 4)
    .map((document) => ({
      name: document.originalName,
      bucket: document.bucket,
      category: document.category,
      excerpt: limitText(document.extractedText, 1800)
    }));

  const requirements = analysis.extractedRequirements.slice(0, 40).map((requirement) => ({
    category: requirement.category,
    title: requirement.title,
    description: limitText(requirement.description, 320),
    sourceSection: requirement.sourceSection,
    sourceExcerpt: limitText(requirement.sourceExcerpt, 280),
    required: requirement.isRequired,
    status: mapStatusLabel(requirement.requirementMatch?.status),
    explanation: limitText(requirement.requirementMatch?.explanation, 280),
    warnings: readWarnings(requirement.requirementMatch?.warnings ?? null)
  }));

  const publicChecks = analysis.publicSourceChecks.slice(0, 12).map((check) => ({
    source: check.source,
    status: check.status,
    summary: limitText(check.summary, 220),
    findings: readJsonStringArray(check.findings).slice(0, 4)
  }));

  return {
    question,
    case: {
      id: analysis.id,
      kind: analysis.kind,
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: analysis.editalNumber,
      sessionDate: analysis.sessionDate.toISOString(),
      status: analysis.status,
      overallRisk: analysis.overallRisk,
      competitorCnpj: analysis.competitorCnpj
    },
    company: analysis.companyCheck
      ? {
          companyName: analysis.companyCheck.companyName,
          registrationStatus: analysis.companyCheck.registrationStatus,
          primaryActivity: analysis.companyCheck.primaryActivity,
          riskSummary: analysis.companyCheck.riskSummary
        }
      : null,
    opportunity: opportunity
      ? {
          procurementObject: opportunity.procurementObject,
          procurementContext: opportunity.procurementContext,
          executiveStatus: opportunity.executiveStatus,
          competitionLevel: opportunity.competitionLevel,
          commercialRecommendation: opportunity.commercialRecommendation,
          strategyActions: readJsonStringArray(opportunity.strategyActions).slice(0, 8),
          requiredDocumentHighlights: readJsonStringArray(
            opportunity.requiredDocumentHighlights
          ).slice(0, 12),
          clarificationTitles: readJsonFindingTitles(opportunity.clarificationPoints).slice(0, 8),
          impugnationTitles: readJsonFindingTitles(opportunity.impugnationPoints).slice(0, 8)
        }
      : null,
    reportSnapshot: latestSnapshot,
    documents: analysis.uploadedDocuments.slice(0, 20).map((document) => ({
      name: document.originalName,
      bucket: document.bucket,
      category: document.category,
      extractionStatus: document.extractionStatus,
      unreadable: document.unreadable,
      issueDate: document.parsedIssueDate?.toISOString() ?? null,
      expiryDate: document.parsedExpiryDate?.toISOString() ?? null,
      notes: limitText(document.notes, 220)
    })),
    extractedDocumentExcerpts,
    requirements,
    publicChecks
  };
}

function buildPrompt(analysis: AnalysisDetail, question: string) {
  const context = JSON.stringify(buildAssistantContext(analysis, question), null, 2);

  return [
    "Voce vai responder a pergunta do usuario sobre um edital e seus anexos ja processados.",
    "Responda em portugues do Brasil, com foco pratico para a equipe comercial e documental.",
    "Nao invente fatos e nao conclua juridicamente; quando faltar dado, deixe explicito.",
    "Priorize checklist de documentos, pendencias, prazos e riscos operacionais.",
    "Use apenas os dados do contexto.",
    "Retorne SOMENTE JSON valido, sem markdown.",
    "",
    "Formato obrigatorio:",
    "{",
    '  "headline": "titulo curto",',
    '  "summary": "resumo executivo objetivo",',
    '  "required_documents": ["lista objetiva"],',
    '  "missing_or_unclear": ["pendencias ou pontos sem evidencia"],',
    '  "deadlines": ["prazos ou marcos importantes"],',
    '  "risks": ["riscos materiais para entrada"],',
    '  "recommended_actions": ["proximas acoes concretas"],',
    '  "evidence": ["evidencias usadas na resposta"],',
    '  "confidence_note": "nota curta de confianca e limites"',
    "}",
    "",
    `Pergunta do usuario: ${question}`,
    "",
    "Contexto estruturado:",
    context
  ].join("\n");
}

function buildDeterministicResponse(
  analysis: AnalysisDetail,
  question: string
): AnalysisAssistantResponse {
  const opportunity = analysis.opportunityAssessment;
  const requiredFromRequirements = analysis.extractedRequirements
    .filter((requirement) => requirement.isRequired)
    .map((requirement) => requirement.title);
  const requiredFromOpportunity = opportunity
    ? readJsonStringArray(opportunity.requiredDocumentHighlights)
    : [];
  const requiredDocuments = normalizeList(
    [...requiredFromOpportunity, ...requiredFromRequirements],
    20
  );

  const missingOrUnclear = normalizeList(
    analysis.extractedRequirements
      .filter((requirement) => {
        const status = requirement.requirementMatch?.status;
        return status === "NON_COMPLIANT" || status === "MANUAL_REVIEW" || status === "PARTIALLY_COMPLIANT";
      })
      .map((requirement) => {
        const explanation = limitText(requirement.requirementMatch?.explanation, 160);
        if (explanation) {
          return `${requirement.title}: ${explanation}`;
        }

        return `${requirement.title}: validar aderencia documental.`;
      }),
    16
  );

  const deadlines = normalizeList(
    [
      `Sessao prevista do certame: ${formatDateLabel(analysis.sessionDate)}.`,
      ...analysis.uploadedDocuments
        .filter((document) => Boolean(document.parsedExpiryDate))
        .slice(0, 6)
        .map(
          (document) =>
            `${document.originalName}: validade detectada em ${formatDateLabel(document.parsedExpiryDate as Date)}.`
        ),
      "Conferir no edital os prazos de envio, esclarecimento e eventual impugnacao."
    ],
    12
  );

  const risks = normalizeList(
    [
      ...analysis.publicSourceChecks
        .filter((check) => check.status !== "CLEAR" && check.status !== "NOT_FOUND")
        .map((check) => `${check.source}: ${limitText(check.summary, 180)}`),
      missingOrUnclear.length > 0
        ? `${missingOrUnclear.length} exigencia(s) com pendencia ou baixa clareza documental.`
        : "",
      analysis.uploadedDocuments.some((document) => document.unreadable)
        ? "Ha documento(s) com baixa legibilidade na extração."
        : ""
    ],
    12
  );

  const recommendedActions = normalizeList(
    [
      requiredDocuments.length > 0
        ? "Montar checklist interno com responsavel por cada documento requerido."
        : "Reprocessar edital/termo para estruturar melhor os documentos exigidos.",
      missingOrUnclear.length > 0
        ? "Tratar primeiro as pendencias classificadas como nao conforme ou revisao manual."
        : "Validar amostragem manual para confirmar aderencia do checklist.",
      "Conferir validade de certidoes e documentos com janela proxima da sessao.",
      opportunity?.executiveStatus
        ? `Alinhar decisao comercial ao status executivo atual (${opportunity.executiveStatus}).`
        : "Definir status executivo apos fechar checklist e riscos.",
      "Registrar evidencias (arquivo, trecho e responsavel) para auditoria da proposta."
    ],
    10
  );

  const evidence = normalizeList(
    [
      ...analysis.extractedRequirements
        .slice(0, 6)
        .map((requirement) =>
          requirement.sourceExcerpt
            ? `${requirement.title}: "${limitText(requirement.sourceExcerpt, 120)}"`
            : requirement.title
        ),
      ...analysis.uploadedDocuments
        .slice(0, 6)
        .map((document) => `Documento enviado: ${document.originalName} (${document.bucket}).`),
      ...analysis.publicSourceChecks
        .slice(0, 4)
        .map((check) => `${check.source}: ${limitText(check.summary, 100)}`)
    ],
    12
  );

  const summaryParts = [
    `Pergunta recebida: ${limitText(question, 180)}.`,
    requiredDocuments.length > 0
      ? `Foram identificados ${requiredDocuments.length} documento(s) potencialmente necessarios para a participacao.`
      : "Ainda nao ha base estruturada suficiente para listar documentos com alta confianca.",
    missingOrUnclear.length > 0
      ? `Ha ${missingOrUnclear.length} pendencia(s) que pedem revisao manual antes do envio final.`
      : "Nao foram detectadas pendencias criticas na leitura atual, mas a revisao humana continua recomendada."
  ];

  return {
    headline: "Checklist assistido de documentos do edital",
    summary: summaryParts.join(" "),
    requiredDocuments,
    missingOrUnclear,
    deadlines,
    risks,
    recommendedActions,
    evidence,
    confidenceNote:
      "Resposta gerada por leitura estruturada local. Use como apoio operacional e confirme no edital oficial antes do protocolo."
  };
}

function mapAiPayload(data: z.infer<typeof assistantPayloadSchema>): AnalysisAssistantResponse {
  return {
    headline: data.headline.trim(),
    summary: data.summary.trim(),
    requiredDocuments: normalizeList(data.required_documents, 30),
    missingOrUnclear: normalizeList(data.missing_or_unclear, 25),
    deadlines: normalizeList(data.deadlines, 20),
    risks: normalizeList(data.risks, 20),
    recommendedActions: normalizeList(data.recommended_actions, 20),
    evidence: normalizeList(data.evidence, 20),
    confidenceNote: data.confidence_note.trim()
  };
}

function parseStoredResponse(value: Prisma.JsonValue): AnalysisAssistantResponse | null {
  const parsed = assistantResponseSchema.safeParse(value);

  return parsed.success
    ? {
        headline: parsed.data.headline,
        summary: parsed.data.summary,
        requiredDocuments: normalizeList(parsed.data.requiredDocuments, 30),
        missingOrUnclear: normalizeList(parsed.data.missingOrUnclear, 25),
        deadlines: normalizeList(parsed.data.deadlines, 20),
        risks: normalizeList(parsed.data.risks, 20),
        recommendedActions: normalizeList(parsed.data.recommendedActions, 20),
        evidence: normalizeList(parsed.data.evidence, 20),
        confidenceNote: parsed.data.confidenceNote
      }
    : null;
}

async function persistAssistantResult(input: {
  userId: string;
  analysisId: string;
  result: AnalysisAssistantResult;
}) {
  try {
    await prisma.analysisAssistantMessage.create({
      data: {
        analysisId: input.analysisId,
        userId: input.userId,
        provider: input.result.provider,
        model: input.result.model,
        question: input.result.question,
        responseSnapshot: input.result.response as unknown as Prisma.InputJsonValue,
        warning: input.result.warning
      }
    });
  } catch (error) {
    if (isAssistantStorageUnavailable(error)) {
      assistantLogger.warn("Assistant history table is unavailable; skipping persistence.", {
        analysisId: input.analysisId,
        error
      });
      return;
    }

    assistantLogger.error("Failed to persist assistant response.", {
      analysisId: input.analysisId,
      error
    });
  }
}

function toHistoryItem(
  record: {
    id: string;
    provider: string;
    model: string | null;
    question: string;
    responseSnapshot: Prisma.JsonValue;
    warning: string | null;
    createdAt: Date;
  }
): AnalysisAssistantHistoryItem | null {
  const response = parseStoredResponse(record.responseSnapshot);

  if (!response) {
    return null;
  }

  const provider =
    record.provider === "ollama" || record.provider === "deterministic"
      ? record.provider
      : "deterministic";

  return {
    id: record.id,
    provider,
    model: record.model,
    generatedAt: record.createdAt.toISOString(),
    question: record.question,
    response,
    warning: record.warning
  };
}

export async function getAnalysisAssistantHistory(input: {
  userId: string;
  analysisId: string;
  limit?: number;
}): Promise<AnalysisAssistantHistoryItem[]> {
  const analysis = await getAnalysisDetail(input.userId, input.analysisId);

  if (!analysis) {
    throw new AppError({
      message: "Analise nao encontrada para este usuario.",
      statusCode: 404,
      code: "ANALYSIS_NOT_FOUND",
      exposeMessage: true
    });
  }

  try {
    const records = await prisma.analysisAssistantMessage.findMany({
      where: {
        analysisId: input.analysisId,
        userId: input.userId
      },
      orderBy: {
        createdAt: "desc"
      },
      take: Math.min(Math.max(input.limit ?? 20, 1), 50),
      select: {
        id: true,
        provider: true,
        model: true,
        question: true,
        responseSnapshot: true,
        warning: true,
        createdAt: true
      }
    });

    return records
      .map((record) => toHistoryItem(record))
      .filter((item): item is AnalysisAssistantHistoryItem => Boolean(item));
  } catch (error) {
    if (isAssistantStorageUnavailable(error)) {
      assistantLogger.warn("Assistant history table unavailable while loading history.", {
        analysisId: input.analysisId,
        error
      });
      return [];
    }

    throw error;
  }
}

export async function askAnalysisAssistant(input: {
  userId: string;
  analysisId: string;
  question: string;
}): Promise<AnalysisAssistantResult> {
  const analysis = await getAnalysisDetail(input.userId, input.analysisId);

  if (!analysis) {
    throw new AppError({
      message: "Analise nao encontrada para este usuario.",
      statusCode: 404,
      code: "ANALYSIS_NOT_FOUND",
      exposeMessage: true
    });
  }

  const normalizedQuestion = normalizeWhitespace(input.question);
  let assistedResult: AnalysisAssistantResult;

  if (!serverEnv.AI_ANALYSIS_ENABLED) {
    assistedResult = {
      provider: "deterministic",
      model: null,
      generatedAt: new Date().toISOString(),
      question: normalizedQuestion,
      response: buildDeterministicResponse(analysis, normalizedQuestion),
      warning:
        "Assistente IA desativado no ambiente. Foi usada a resposta assistida deterministica."
    };
  } else {
    try {
      const result = await generateOllamaJson({
        baseUrl: serverEnv.OLLAMA_BASE_URL,
        model: serverEnv.OLLAMA_MODEL,
        system: [
          "Voce e um analista assistivo de licitacoes publicas brasileiras.",
          "Sua funcao e sintetizar documentos e requisitos do caso sem inventar dados.",
          "Nao entregue conclusao juridica definitiva.",
          "Foque em checklist, pendencias, prazos, riscos e proximo passo operacional."
        ].join(" "),
        prompt: buildPrompt(analysis, normalizedQuestion),
        schema: assistantPayloadSchema,
        timeoutMs: serverEnv.OLLAMA_TIMEOUT_MS,
        keepAlive: serverEnv.OLLAMA_KEEP_ALIVE
      });

      assistedResult = {
        provider: "ollama",
        model: result.model,
        generatedAt: new Date().toISOString(),
        question: normalizedQuestion,
        response: mapAiPayload(result.data),
        warning: null
      };
    } catch (error) {
      assistantLogger.warn("Falling back to deterministic assistant response.", {
        analysisId: input.analysisId,
        error
      });

      assistedResult = {
        provider: "deterministic",
        model: null,
        generatedAt: new Date().toISOString(),
        question: normalizedQuestion,
        response: buildDeterministicResponse(analysis, normalizedQuestion),
        warning:
          "Falha ao consultar o modelo de IA neste momento. Foi usada uma resposta assistida deterministica."
      };
    }
  }

  await persistAssistantResult({
    userId: input.userId,
    analysisId: input.analysisId,
    result: assistedResult
  });

  return assistedResult;
}
