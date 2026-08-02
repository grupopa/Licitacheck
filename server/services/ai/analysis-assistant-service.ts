import { Prisma } from "@prisma/client";
import { z } from "zod";

import { parseAnalysisSnapshot } from "@/lib/analysis-snapshot";
import type {
  AnalysisAssistantHistoryItem,
  AnalysisAssistantMode,
  AnalysisAssistantResponse,
  AnalysisAssistantResult
} from "@/types/assistant";
import type { AnalysisDetail } from "@/types/domain";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import { buildAiInputHash } from "@/server/services/ai/ai-hash";
import {
  recordAiOrchestrationEvent,
  recordAiProviderOutcome
} from "@/server/services/ai/ai-orchestration-metrics";
import {
  readAiResponseCache,
  runWithAiInFlightDedup,
  writeAiResponseCache
} from "@/server/services/ai/ai-response-cache";
import {
  getRuntimeAiProvider,
  isRuntimeAiProviderRunnable,
  type RuntimeAiProvider
} from "@/server/services/ai/ai-provider-config";
import { generateOllamaJson, OllamaRequestError } from "@/server/services/ai/ollama-client";
import { GeminiRequestError, generateGeminiJson } from "@/server/services/ai/gemini-client";
import { generateGroqJson, GroqRequestError } from "@/server/services/ai/groq-client";
import { generateOpenAiJson, OpenAIRequestError } from "@/server/services/ai/openai-client";

const assistantLogger = logger.child({
  scope: "analysis-assistant-service"
});

const assistantOllamaFastModels = ["llama3.2:1b"];
const assistantAiMaxOutputTokens = Math.min(Math.max(serverEnv.GEMINI_MAX_OUTPUT_TOKENS, 900), 1600);
const assistantAiTimeoutMs = Math.min(serverEnv.OLLAMA_TIMEOUT_MS, 8000);
const assistantGeminiTimeoutMs = Math.min(serverEnv.GEMINI_TIMEOUT_MS, 20000);
const assistantGroqTimeoutMs = Math.min(serverEnv.GROQ_TIMEOUT_MS, 20000);
const assistantOpenAiTimeoutMs = Math.min(serverEnv.OPENAI_TIMEOUT_MS, 20000);
const assistantAiCooldownMs = 3 * 60 * 1000;
const assistantGeminiCooldownMs = 5 * 60 * 1000;
const assistantGroqCooldownMs = 3 * 60 * 1000;
const assistantOpenAiCooldownMs = 3 * 60 * 1000;
let assistantAiCooldownUntil = 0;
let assistantGeminiCooldownUntil = 0;
let assistantGroqCooldownUntil = 0;
let assistantOpenAiCooldownUntil = 0;
const assistantModeSchema = z.enum(["checklist", "proposal"]);

const assistantListSchema = z
  .array(z.unknown())
  .catch([]);

const assistantPayloadSchema = z.object({
  mode: assistantModeSchema.catch("checklist"),
  headline: z.string().trim().min(1).catch("Checklist assistido de documentos do edital"),
  summary: z
    .string()
    .trim()
    .min(1)
    .catch(
      "Nao foi possivel montar um resumo confiavel com IA neste momento. Revise os dados estruturados da analise."
    ),
  required_documents: assistantListSchema,
  missing_or_unclear: assistantListSchema,
  deadlines: assistantListSchema,
  risks: assistantListSchema,
  recommended_actions: assistantListSchema,
  evidence: assistantListSchema,
  proposal_draft: z.string().trim().catch(""),
  proposal_sections: assistantListSchema,
  confidence_note: z
    .string()
    .trim()
    .min(1)
    .catch(
      "Resposta gerada por IA com normalizacao automatica. Sempre confirme os dados no edital oficial."
    )
});

const assistantResponseSchema = z.object({
  mode: assistantModeSchema.catch("checklist"),
  headline: z.string().min(1),
  summary: z.string().min(1),
  requiredDocuments: z.array(z.string()),
  missingOrUnclear: z.array(z.string()),
  deadlines: z.array(z.string()),
  risks: z.array(z.string()),
  recommendedActions: z.array(z.string()),
  evidence: z.array(z.string()),
  proposalDraft: z.string().nullable().catch(null),
  proposalSections: z.array(z.string()).catch([]),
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

function hasAssistantAiSignal(analysis: AnalysisDetail) {
  const hasRequirementSignal = analysis.extractedRequirements.length > 0;
  const hasOpportunitySignal = Boolean(
    analysis.opportunityAssessment &&
      (readJsonStringArray(analysis.opportunityAssessment.requiredDocumentHighlights).length > 0 ||
        readJsonStringArray(analysis.opportunityAssessment.strategyActions).length > 0)
  );
  const hasReportInsightSignal = Boolean(parseAnalysisSnapshot(analysis.analysisSnapshots[0]?.contentSnapshot ?? null));

  return hasRequirementSignal || hasOpportunitySignal || hasReportInsightSignal;
}

function countPendingExtractionDocuments(analysis: AnalysisDetail) {
  return analysis.uploadedDocuments.filter((document) => document.extractionStatus === "PENDING")
    .length;
}

function toAssistantListItem(value: unknown) {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return normalizeWhitespace(String(value));
  }

  if (!value || typeof value !== "object") {
    return "";
  }

  const record = value as Record<string, unknown>;
  const preferredKeys = ["title", "name", "summary", "description", "text", "label", "value"];

  for (const key of preferredKeys) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return normalizeWhitespace(candidate);
    }
  }

  const compactPairs = Object.entries(record)
    .filter(([, fieldValue]) => fieldValue !== null && fieldValue !== undefined)
    .slice(0, 3)
    .map(([key, fieldValue]) => `${key}: ${String(fieldValue)}`)
    .join(" | ");

  return normalizeWhitespace(compactPairs);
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

function buildAssistantContext(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode
) {
  const latestReport = analysis.analysisSnapshots[0];
  const latestSnapshot = parseAnalysisSnapshot(latestReport?.contentSnapshot ?? null);
  const opportunity = analysis.opportunityAssessment;
  const extractedDocumentExcerpts = analysis.uploadedDocuments
    .filter((document) => Boolean(document.extractedText))
    .slice(0, mode === "proposal" ? 3 : 1)
    .map((document) => ({
      name: document.originalName,
      bucket: document.bucket,
      category: document.category,
      excerpt: limitText(document.extractedText, 280)
    }));

  const requirements = analysis.extractedRequirements.slice(0, 8).map((requirement) => ({
    category: requirement.category,
    title: requirement.title,
    description: limitText(requirement.description, 120),
    sourceSection: requirement.sourceSection,
    sourceExcerpt: limitText(requirement.sourceExcerpt, 100),
    required: requirement.isRequired,
    status: mapStatusLabel(requirement.requirementMatch?.status),
    explanation: limitText(requirement.requirementMatch?.explanation, 100),
    warnings: readWarnings(requirement.requirementMatch?.warnings ?? null)
  }));

  const publicChecks = analysis.publicSourceChecks.slice(0, 8).map((check) => ({
    source: check.source,
    status: check.status,
    summary: limitText(check.summary, 160),
    findings: readJsonStringArray(check.findings).slice(0, 3)
  }));

  return {
    mode,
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
          procurementObject: limitText(opportunity.procurementObject, 260),
          procurementContext: limitText(opportunity.procurementContext, 220),
          executiveStatus: opportunity.executiveStatus,
          competitionLevel: opportunity.competitionLevel,
          commercialRecommendation: opportunity.commercialRecommendation,
          strategyActions: readJsonStringArray(opportunity.strategyActions).slice(0, 5),
          requiredDocumentHighlights: readJsonStringArray(
            opportunity.requiredDocumentHighlights
          ).slice(0, 8),
          clarificationTitles: readJsonFindingTitles(opportunity.clarificationPoints).slice(0, 5),
          impugnationTitles: readJsonFindingTitles(opportunity.impugnationPoints).slice(0, 5)
        }
      : null,
    reportSnapshot: latestSnapshot
      ? {
          summary: limitText(latestSnapshot.summary, 220),
          criticalFindings: latestSnapshot.criticalFindings.slice(0, 4),
          missingDocuments: latestSnapshot.missingDocuments.slice(0, 4),
          manualReviewItems: latestSnapshot.manualReviewItems.slice(0, 4),
          expiredItems: latestSnapshot.expiredItems.slice(0, 4)
        }
      : null,
    documents: analysis.uploadedDocuments.slice(0, 4).map((document) => ({
      name: document.originalName,
      bucket: document.bucket,
      category: document.category,
      extractionStatus: document.extractionStatus,
      unreadable: document.unreadable,
      issueDate: document.parsedIssueDate?.toISOString() ?? null,
      expiryDate: document.parsedExpiryDate?.toISOString() ?? null,
      notes: limitText(document.notes, 90)
    })),
    extractedDocumentExcerpts,
    sourceReferences: Array.isArray(analysis.sourceReferences)
      ? analysis.sourceReferences
          .map((item) => {
            if (!item || typeof item !== "object") {
              return null;
            }

            const record = item as Record<string, unknown>;
            const label = typeof record.label === "string" ? limitText(record.label, 120) : "";
            const url = typeof record.url === "string" ? limitText(record.url, 240) : "";

            if (!label && !url) {
              return null;
            }

            return {
              label,
              url
            };
          })
          .filter((value): value is { label: string; url: string } => Boolean(value))
          .slice(0, 8)
      : [],
    requirements,
    publicChecks
  };
}

function buildPrompt(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode
) {
  const context = JSON.stringify(buildAssistantContext(analysis, question, mode), null, 2);
  const modeSpecificInstructions =
    mode === "proposal"
      ? [
          "Modo proposal: gere um rascunho estruturado de proposta tecnica/comercial.",
          "Nao invente escopo, prazo, certificacao ou garantia que nao estejam no contexto.",
          "Se faltar informacao critica, detalhe explicitamente nas pendencias.",
          "Em proposal_draft, entregue texto pronto para edicao pela equipe comercial."
        ]
      : [
          "Modo checklist: foque em documentos, pendencias, prazos e riscos operacionais.",
          "Seja curto e objetivo: resumo com no maximo 3 frases e listas com itens curtos."
        ];

  return [
    "Você vai responder à pergunta do usuário sobre um edital e seus anexos já processados.",
    "Responda em português do Brasil, com foco prático para a equipe comercial e documental.",
    "Responda primeiro exatamente o que foi perguntado; não despeje checklist completo se a pergunta pedir apenas prazos, riscos, documentos ou proposta.",
    "Não invente fatos e não conclua juridicamente; quando faltar dado, deixe explícito.",
    ...modeSpecificInstructions,
    "Se faltar evidência para um bloco, retorne lista vazia nesse bloco.",
    "Use apenas os dados do contexto.",
    "Retorne SOMENTE JSON válido, sem markdown.",
    "",
    "Formato obrigatório:",
    "{",
    '  "mode": "checklist|proposal",',
    '  "headline": "título curto",',
    '  "summary": "resumo executivo objetivo",',
    '  "required_documents": ["lista objetiva"],',
    '  "missing_or_unclear": ["pendências ou pontos sem evidência"],',
    '  "deadlines": ["prazos ou marcos importantes"],',
    '  "risks": ["riscos materiais para entrada"],',
    '  "recommended_actions": ["próximas ações concretas"],',
    '  "evidence": ["evidências usadas na resposta"],',
    '  "proposal_draft": "texto base de proposta ou vazio quando não aplicável",',
    '  "proposal_sections": ["seções objetivas da proposta ou vazio quando não aplicável"],',
    '  "confidence_note": "nota curta de confiança e limitações"',
    "}",
    "",
    `Pergunta do usuário: ${question}`,
    "",
    "Contexto estruturado:",
    context
  ].join("\n");
}

function buildAiSystemPrompt(mode: AnalysisAssistantMode) {
  const modeInstruction =
    mode === "proposal"
      ? "Quando o usuario pedir proposta, entregue rascunho comercial objetivo e aderente ao edital."
      : "Priorize checklist de documentos e conformidade operacional.";

  return [
    "Você é um analista assistivo de licitações públicas brasileiras.",
    "Sua função é sintetizar documentos e requisitos do caso sem inventar dados.",
    "Não entregue conclusão jurídica definitiva.",
    "Responda de forma direcionada ao pedido do usuário antes de acrescentar alertas complementares.",
    modeInstruction,
    "Seja objetivo para responder rápido com qualidade suficiente para uso comercial."
  ].join(" ");
}

function buildDeterministicProposalDraft(input: {
  analysis: AnalysisDetail;
  question: string;
  requiredDocuments: string[];
  missingOrUnclear: string[];
  risks: string[];
  recommendedActions: string[];
}) {
  const opportunity = input.analysis.opportunityAssessment;
  const objectLabel =
    limitText(opportunity?.procurementObject, 220) ||
    limitText(input.analysis.notes, 220) ||
    "Objeto nao identificado com clareza no material estruturado.";
  const agencyLabel = normalizeWhitespace(input.analysis.agency || "Órgão não informado");
  const caseLabel = normalizeWhitespace(input.analysis.caseName || "Caso sem nome");
  const strategy = readJsonStringArray(opportunity?.strategyActions).slice(0, 3);

  const baseDraft = [
    `Proposta base para o caso ${caseLabel}.`,
    `Cliente publico: ${agencyLabel}.`,
    `Objeto em analise: ${objectLabel}`,
    `Pergunta de referencia: ${limitText(input.question, 260)}.`,
    "",
    "1) Escopo sugerido",
    "Executar o objeto com plano de mobilizacao inicial, cronograma de entregas e controle de qualidade alinhados ao edital e anexos validos.",
    "",
    "2) Entregas e governanca",
    "Definir marcos de entrega, responsavel tecnico e rotina de evidencias para aceite provisório/definitivo.",
    "",
    "3) Base documental minima",
    input.requiredDocuments.length > 0
      ? `Priorizar os seguintes documentos: ${input.requiredDocuments.slice(0, 6).join("; ")}.`
      : "A base documental ainda exige refinamento manual a partir do edital e anexos.",
    "",
    "4) Riscos e mitigacoes",
    input.risks.length > 0
      ? input.risks.slice(0, 3).map((risk, index) => `${index + 1}. ${risk}`).join("\n")
      : "Nao foram detectados riscos materiais estruturados nesta leitura automatica.",
    "",
    "5) Proximos passos recomendados",
    input.recommendedActions.length > 0
      ? input.recommendedActions.slice(0, 4).map((action, index) => `${index + 1}. ${action}`).join("\n")
      : "Concluir checklist documental, revisar clausulas contratuais e validar janela de envio.",
    "",
    strategy.length > 0 ? `Estrategia comercial inicial: ${strategy.join(" | ")}.` : "",
    input.missingOrUnclear.length > 0
      ? "Pontos pendentes devem ser saneados antes do protocolo final da proposta."
      : "Sem pendencias criticas estruturadas nesta leitura inicial."
  ]
    .filter(Boolean)
    .join("\n");

  const proposalSections = normalizeList(
    [
      "Resumo executivo da proposta com escopo e valor esperado.",
      "Plano tecnico com entregas, cronograma e responsaveis.",
      "Plano comercial com premissas de preco e margem.",
      "Matriz de riscos com acoes de mitigacao e contingencia.",
      input.requiredDocuments.length > 0
        ? `Checklist documental prioritario: ${input.requiredDocuments.slice(0, 4).join("; ")}.`
        : "Checklist documental ainda depende de leitura manual complementar.",
      input.missingOrUnclear.length > 0
        ? `Pendencias a sanar antes da submissao: ${input.missingOrUnclear.slice(0, 3).join("; ")}.`
        : "Nao ha pendencias estruturadas adicionais para a submissao nesta fase."
    ],
    12
  );

  return {
    proposalDraft: baseDraft,
    proposalSections
  };
}

function buildDeterministicResponse(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode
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
  const proposalContent =
    mode === "proposal"
      ? buildDeterministicProposalDraft({
          analysis,
          question,
          requiredDocuments,
          missingOrUnclear,
          risks,
          recommendedActions
        })
      : {
          proposalDraft: null,
          proposalSections: []
        };

  return {
    mode,
    headline:
      mode === "proposal"
        ? "Rascunho assistido de proposta do edital"
        : "Checklist assistido de documentos do edital",
    summary: summaryParts.join(" "),
    requiredDocuments,
    missingOrUnclear,
    deadlines,
    risks,
    recommendedActions,
    evidence,
    proposalDraft: proposalContent.proposalDraft,
    proposalSections: proposalContent.proposalSections,
    confidenceNote:
      "Resposta gerada por leitura estruturada local. Use como apoio operacional e confirme no edital oficial antes do protocolo."
  };
}

function mapAiPayload(
  data: z.infer<typeof assistantPayloadSchema>,
  expectedMode: AnalysisAssistantMode
): AnalysisAssistantResponse {
  return {
    mode: expectedMode,
    headline: data.headline.trim(),
    summary: data.summary.trim(),
    requiredDocuments: normalizeList(data.required_documents.map(toAssistantListItem), 30),
    missingOrUnclear: normalizeList(data.missing_or_unclear.map(toAssistantListItem), 25),
    deadlines: normalizeList(data.deadlines.map(toAssistantListItem), 20),
    risks: normalizeList(data.risks.map(toAssistantListItem), 20),
    recommendedActions: normalizeList(data.recommended_actions.map(toAssistantListItem), 20),
    evidence: normalizeList(data.evidence.map(toAssistantListItem), 20),
    proposalDraft: data.proposal_draft.trim() ? data.proposal_draft.trim() : null,
    proposalSections: normalizeList(data.proposal_sections.map(toAssistantListItem), 20),
    confidenceNote: data.confidence_note.trim()
  };
}

type AssistantAiProvider = "ollama" | "gemini" | "groq" | "deepseek" | "openai";

function isModelNotFoundError(error: unknown) {
  if (
    !(error instanceof OllamaRequestError) &&
    !(error instanceof GeminiRequestError) &&
    !(error instanceof GroqRequestError) &&
    !(error instanceof OpenAIRequestError)
  ) {
    return false;
  }

  const body = (error.responseBody ?? "").toLowerCase();

  return (
    (error.code === "OLLAMA_HTTP_ERROR" ||
      error.code === "GEMINI_HTTP_ERROR" ||
      error.code === "GROQ_HTTP_ERROR" ||
      error.code === "OPENAI_HTTP_ERROR") &&
    error.status === 404 &&
    body.includes("model") &&
    (body.includes("not found") || body.includes("notfound"))
  );
}

function isAiTimeoutError(error: unknown) {
  return (
    (error instanceof OpenAIRequestError && error.code === "OPENAI_TIMEOUT") ||
    (error instanceof OllamaRequestError && error.code === "OLLAMA_TIMEOUT") ||
    (error instanceof GeminiRequestError && error.code === "GEMINI_TIMEOUT") ||
    (error instanceof GroqRequestError && error.code === "GROQ_TIMEOUT")
  );
}

function isGeminiRateLimitError(error: unknown) {
  return error instanceof GeminiRequestError && error.code === "GEMINI_RATE_LIMIT";
}

function isGroqRateLimitError(error: unknown) {
  return error instanceof GroqRequestError && error.code === "GROQ_RATE_LIMIT";
}

function isOpenAiRateLimitError(error: unknown) {
  return error instanceof OpenAIRequestError && error.code === "OPENAI_RATE_LIMIT";
}

async function generateAssistantAiResponseWithOpenAi(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode,
  provider: "openai" | "deepseek" = "openai"
): Promise<{
  provider: AssistantAiProvider;
  model: string;
  data: z.infer<typeof assistantPayloadSchema>;
}> {
  const apiKey = provider === "deepseek" ? serverEnv.deepseekApiKey : serverEnv.openaiApiKey;
  const baseUrl = provider === "deepseek" ? serverEnv.DEEPSEEK_BASE_URL : serverEnv.OPENAI_BASE_URL;
  const model = provider === "deepseek" ? serverEnv.DEEPSEEK_MODEL : serverEnv.OPENAI_MODEL;

  if (!apiKey) {
    throw new AppError({
      message: provider === "deepseek" ? "DEEPSEEK_API_KEY ausente no ambiente." : "OPENAI_API_KEY ausente no ambiente.",
      statusCode: 500,
      code: provider === "deepseek" ? "DEEPSEEK_API_KEY_MISSING" : "OPENAI_API_KEY_MISSING",
      exposeMessage: false
    });
  }

  const result = await generateOpenAiJson({
    baseUrl,
    apiKey,
    model,
    system: buildAiSystemPrompt(mode),
    prompt: buildPrompt(analysis, question, mode),
    schema: assistantPayloadSchema,
    timeoutMs: assistantOpenAiTimeoutMs,
    maxTokens: assistantAiMaxOutputTokens,
    extraHeaders: {
      "HTTP-Referer": serverEnv.APP_BASE_URL,
      "X-OpenRouter-Title": "LicitaCheck"
    }
  });

  return {
    provider,
    model: result.model,
    data: result.data
  };
}

async function generateAssistantAiResponseWithOllama(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode
): Promise<{
  provider: AssistantAiProvider;
  model: string;
  data: z.infer<typeof assistantPayloadSchema>;
}> {
  const modelCandidates = [
    ...assistantOllamaFastModels,
    serverEnv.OLLAMA_MODEL.trim()
  ].filter(Boolean);
  const uniqueCandidates = [...new Set(modelCandidates)];
  const systemPrompt = buildAiSystemPrompt(mode);
  const prompt = buildPrompt(analysis, question, mode);
  let lastError: unknown = null;

  for (const model of uniqueCandidates) {
    try {
      const result = await generateOllamaJson({
        baseUrl: serverEnv.OLLAMA_BASE_URL,
        model,
        system: systemPrompt,
        prompt,
        schema: assistantPayloadSchema,
        timeoutMs: assistantAiTimeoutMs,
        keepAlive: serverEnv.OLLAMA_KEEP_ALIVE,
        maxTokens: assistantAiMaxOutputTokens
      });

      return {
        provider: "ollama",
        model: result.model,
        data: result.data
      };
    } catch (error) {
      lastError = error;

      if (isModelNotFoundError(error)) {
        assistantLogger.warn("Assistant fallback model not found in Ollama. Trying next model.", {
          model,
          analysisId: analysis.id,
          error
        });
        continue;
      }

      if (isAiTimeoutError(error)) {
        assistantLogger.warn("Assistant model timed out. Trying next model candidate.", {
          model,
          analysisId: analysis.id
        });
        continue;
      }

      throw error;
    }
  }

  throw lastError ?? new Error("No Ollama model candidate succeeded.");
}

async function generateAssistantAiResponseWithGemini(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode
): Promise<{
  provider: AssistantAiProvider;
  model: string;
  data: z.infer<typeof assistantPayloadSchema>;
}> {
  if (!serverEnv.geminiApiKey) {
    throw new AppError({
      message: "GEMINI_API_KEY ausente no ambiente.",
      statusCode: 500,
      code: "GEMINI_API_KEY_MISSING",
      exposeMessage: false
    });
  }

  const result = await generateGeminiJson({
    baseUrl: serverEnv.GEMINI_BASE_URL,
    apiKey: serverEnv.geminiApiKey,
    model: serverEnv.GEMINI_MODEL,
    system: buildAiSystemPrompt(mode),
    prompt: buildPrompt(analysis, question, mode),
    schema: assistantPayloadSchema,
    timeoutMs: assistantGeminiTimeoutMs,
    maxTokens: assistantAiMaxOutputTokens
  });

  return {
    provider: "gemini",
    model: result.model,
    data: result.data
  };
}

async function generateAssistantAiResponseWithGroq(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode
): Promise<{
  provider: AssistantAiProvider;
  model: string;
  data: z.infer<typeof assistantPayloadSchema>;
}> {
  if (!serverEnv.groqApiKey) {
    throw new AppError({
      message: "GROQ_API_KEY ausente no ambiente.",
      statusCode: 500,
      code: "GROQ_API_KEY_MISSING",
      exposeMessage: false
    });
  }

  const result = await generateGroqJson({
    baseUrl: serverEnv.GROQ_BASE_URL,
    apiKey: serverEnv.groqApiKey,
    model: serverEnv.GROQ_MODEL,
    system: buildAiSystemPrompt(mode),
    prompt: buildPrompt(analysis, question, mode),
    schema: assistantPayloadSchema,
    timeoutMs: assistantGroqTimeoutMs,
    maxTokens: assistantAiMaxOutputTokens
  });

  return {
    provider: "groq",
    model: result.model,
    data: result.data
  };
}

async function generateAssistantAiResponse(
  analysis: AnalysisDetail,
  question: string,
  mode: AnalysisAssistantMode,
  provider: RuntimeAiProvider
) {
  if (provider === "openai" || provider === "deepseek") {
    return generateAssistantAiResponseWithOpenAi(analysis, question, mode, provider);
  }

  if (provider === "gemini") {
    return generateAssistantAiResponseWithGemini(analysis, question, mode);
  }

  if (provider === "groq") {
    return generateAssistantAiResponseWithGroq(analysis, question, mode);
  }

  return generateAssistantAiResponseWithOllama(analysis, question, mode);
}

function buildFallbackWarning(error: unknown) {
  const fallbackSuffix = "Foi usada uma resposta assistida deterministica.";

  if (error instanceof AppError && error.code === "OPENAI_API_KEY_MISSING") {
    return `OPENAI_API_KEY nao configurada no ambiente. ${fallbackSuffix}`;
  }

  if (error instanceof AppError && error.code === "DEEPSEEK_API_KEY_MISSING") {
    return `DEEPSEEK_API_KEY nao configurada no ambiente. ${fallbackSuffix}`;
  }

  if (error instanceof AppError && error.code === "GEMINI_API_KEY_MISSING") {
    return `GEMINI_API_KEY nao configurada no ambiente. ${fallbackSuffix}`;
  }

  if (error instanceof AppError && error.code === "GROQ_API_KEY_MISSING") {
    return `GROQ_API_KEY nao configurada no ambiente. ${fallbackSuffix}`;
  }

  if (error instanceof GeminiRequestError) {
    if (error.code === "GEMINI_TIMEOUT") {
      return `A resposta da IA excedeu o tempo limite (${assistantGeminiTimeoutMs}ms). ${fallbackSuffix}`;
    }

    if (error.code === "GEMINI_RATE_LIMIT") {
      const body = (error.responseBody ?? "").toLowerCase();
      if (
        body.includes("free_tier") &&
        (body.includes("limit: 0") || body.includes("limit\":0"))
      ) {
        return `Gemini sem cota gratuita disponivel neste projeto (limit 0). Ative billing/upgrade de quota para usar IA externa. ${fallbackSuffix}`;
      }

      return `Gemini atingiu limite de uso (HTTP 429). Aguarde alguns minutos ou aumente a quota no console. ${fallbackSuffix}`;
    }

    if (error.code === "GEMINI_UNREACHABLE") {
      return `Nao foi possivel conectar ao Gemini API. Verifique sua conexao e tente novamente. ${fallbackSuffix}`;
    }

    if (error.code === "GEMINI_HTTP_ERROR") {
      const body = (error.responseBody ?? "").toLowerCase();

      if (error.status === 403 || body.includes("api key")) {
        return `Gemini API key invalida ou sem permissao. Revise GEMINI_API_KEY. ${fallbackSuffix}`;
      }

      if (isModelNotFoundError(error)) {
        return `Modelo Gemini ${serverEnv.GEMINI_MODEL} não encontrado/indisponível. ${fallbackSuffix}`;
      }

      return `Gemini retornou erro HTTP ${error.status ?? "desconhecido"}. ${fallbackSuffix}`;
    }

    return `Gemini retornou resposta invalida para esta pergunta. ${fallbackSuffix}`;
  }

  if (error instanceof GroqRequestError) {
    if (error.code === "GROQ_TIMEOUT") {
      return `A resposta da IA excedeu o tempo limite (${assistantGroqTimeoutMs}ms). ${fallbackSuffix}`;
    }

    if (error.code === "GROQ_RATE_LIMIT") {
      return `Groq atingiu limite de uso (HTTP 429). Aguarde alguns minutos ou ajuste plano/quota. ${fallbackSuffix}`;
    }

    if (error.code === "GROQ_UNREACHABLE") {
      return `Nao foi possivel conectar ao Groq API. Verifique rede/chave e tente novamente. ${fallbackSuffix}`;
    }

    if (error.code === "GROQ_HTTP_ERROR") {
      if (isModelNotFoundError(error)) {
        return `Modelo Groq ${serverEnv.GROQ_MODEL} não encontrado/indisponível. ${fallbackSuffix}`;
      }

      return `Groq retornou erro HTTP ${error.status ?? "desconhecido"}. ${fallbackSuffix}`;
    }

    return `Groq retornou resposta invalida para esta pergunta. ${fallbackSuffix}`;
  }

  if (error instanceof OpenAIRequestError) {
    if (error.code === "OPENAI_TIMEOUT") {
      return `A resposta da IA excedeu o tempo limite (${assistantOpenAiTimeoutMs}ms). ${fallbackSuffix}`;
    }

    if (error.code === "OPENAI_RATE_LIMIT") {
      return `OpenAI-compatible atingiu limite de uso (HTTP 429). Aguarde alguns minutos ou ajuste quota/plano. ${fallbackSuffix}`;
    }

    if (error.code === "OPENAI_UNREACHABLE") {
      return `Nao foi possivel conectar ao endpoint OpenAI-compatible. Verifique rede/chave e tente novamente. ${fallbackSuffix}`;
    }

    if (error.code === "OPENAI_HTTP_ERROR") {
      if (isModelNotFoundError(error)) {
        return `Modelo OpenAI-compatible ${serverEnv.OPENAI_MODEL} não encontrado/indisponível. ${fallbackSuffix}`;
      }

      return `OpenAI-compatible retornou erro HTTP ${error.status ?? "desconhecido"}. ${fallbackSuffix}`;
    }

    return `OpenAI-compatible retornou resposta invalida para esta pergunta. ${fallbackSuffix}`;
  }

  if (!(error instanceof OllamaRequestError)) {
    return `Falha ao consultar o modelo de IA neste momento. ${fallbackSuffix}`;
  }

  if (error.code === "OLLAMA_TIMEOUT") {
    return `IA em proteção de desempenho (timeout de ${assistantAiTimeoutMs}ms). ${fallbackSuffix}`;
  }

  if (error.code === "OLLAMA_UNREACHABLE") {
    return `Nao foi possivel conectar ao Ollama em ${serverEnv.OLLAMA_BASE_URL}. Verifique se o servico esta ativo (ex.: ollama serve). ${fallbackSuffix}`;
  }

  if (error.code === "OLLAMA_HTTP_ERROR") {
    if (isModelNotFoundError(error)) {
      return `Modelo ${serverEnv.OLLAMA_MODEL} não encontrado no Ollama. Rode 'ollama pull ${serverEnv.OLLAMA_MODEL}' e tente novamente. ${fallbackSuffix}`;
    }

    return `Ollama retornou erro HTTP ${error.status ?? "desconhecido"}. ${fallbackSuffix}`;
  }

  if (
    error.code === "OLLAMA_INVALID_RESPONSE_BODY" ||
    error.code === "OLLAMA_INVALID_RESPONSE_PAYLOAD" ||
    error.code === "OLLAMA_RESPONSE_JSON_INVALID" ||
    error.code === "OLLAMA_RESPONSE_SCHEMA_INVALID"
  ) {
    return `A IA retornou um formato invalido para esta pergunta. ${fallbackSuffix}`;
  }

  return `Falha ao consultar o modelo de IA neste momento. ${fallbackSuffix}`;
}

function appendAssistantCacheWarning(warning: string | null) {
  const suffix = "Resposta reutilizada do cache de IA.";
  return warning ? `${warning} ${suffix}` : suffix;
}

function providerLabel(provider: RuntimeAiProvider) {
  if (provider === "openai") {
    return "OpenAI-compatible";
  }

  if (provider === "deepseek") {
    return "DeepSeek";
  }

  if (provider === "gemini") {
    return "Gemini";
  }

  if (provider === "groq") {
    return "Groq";
  }

  return "Ollama";
}

function buildAssistantProviderOrder(activeProvider: RuntimeAiProvider) {
  const candidates: RuntimeAiProvider[] = ["deepseek", activeProvider, "openai"];

  return candidates
    .filter((provider, index, list) => list.indexOf(provider) === index)
    .filter((provider) => isRuntimeAiProviderRunnable(provider));
}

function getProviderCooldownRemainingMs(provider: RuntimeAiProvider) {
  const now = Date.now();

  if (provider === "openai" || provider === "deepseek") {
    return Math.max(0, assistantOpenAiCooldownUntil - now);
  }

  if (provider === "ollama") {
    return Math.max(0, assistantAiCooldownUntil - now);
  }

  if (provider === "gemini") {
    return Math.max(0, assistantGeminiCooldownUntil - now);
  }

  return Math.max(0, assistantGroqCooldownUntil - now);
}

function clearProviderCooldown(provider: RuntimeAiProvider) {
  if (provider === "openai" || provider === "deepseek") {
    assistantOpenAiCooldownUntil = 0;
    return;
  }

  if (provider === "ollama") {
    assistantAiCooldownUntil = 0;
    return;
  }

  if (provider === "gemini") {
    assistantGeminiCooldownUntil = 0;
    return;
  }

  assistantGroqCooldownUntil = 0;
}

function registerProviderCooldown(provider: RuntimeAiProvider, error: unknown) {
  if (provider === "openai" || provider === "deepseek") {
    if (isAiTimeoutError(error)) {
      assistantOpenAiCooldownUntil = Date.now() + assistantOpenAiCooldownMs;
      return;
    }

    if (isOpenAiRateLimitError(error) && error instanceof OpenAIRequestError) {
      assistantOpenAiCooldownUntil =
        Date.now() +
        (error.retryAfterMs && error.retryAfterMs > 0 ? error.retryAfterMs : assistantOpenAiCooldownMs);
    }
    return;
  }

  if (provider === "ollama" && isAiTimeoutError(error)) {
    assistantAiCooldownUntil = Date.now() + assistantAiCooldownMs;
    return;
  }

  if (provider === "gemini" && isGeminiRateLimitError(error) && error instanceof GeminiRequestError) {
    assistantGeminiCooldownUntil =
      Date.now() +
      (error.retryAfterMs && error.retryAfterMs > 0 ? error.retryAfterMs : assistantGeminiCooldownMs);
    return;
  }

  if (provider !== "groq") {
    return;
  }

  if (isAiTimeoutError(error)) {
    assistantGroqCooldownUntil = Date.now() + assistantGroqCooldownMs;
    return;
  }

  if (isGroqRateLimitError(error) && error instanceof GroqRequestError) {
    assistantGroqCooldownUntil =
      Date.now() +
      (error.retryAfterMs && error.retryAfterMs > 0 ? error.retryAfterMs : assistantGroqCooldownMs);
  }
}

function buildProviderAttemptWarning(provider: RuntimeAiProvider, error: unknown) {
  if ((provider === "openai" || provider === "deepseek") && isOpenAiRateLimitError(error)) {
    return `${providerLabel(provider)} atingiu limite de quota; fallback automatico acionado.`;
  }

  if (provider === "gemini" && isGeminiRateLimitError(error)) {
    return "Gemini atingiu limite de quota; fallback automatico acionado.";
  }

  if (provider === "groq" && isGroqRateLimitError(error)) {
    return "Groq atingiu limite de quota; fallback automatico acionado.";
  }

  if (isAiTimeoutError(error)) {
    return `${providerLabel(provider)} excedeu timeout; fallback automatico acionado.`;
  }

  return `Falha no provedor ${providerLabel(provider)}; fallback automatico acionado.`;
}

function buildProviderCooldownWarning(provider: RuntimeAiProvider, cooldownMs: number) {
  const seconds = Math.max(1, Math.ceil(cooldownMs / 1000));
  return `${providerLabel(provider)} em cooldown (~${seconds}s); fallback automatico acionado.`;
}

function buildAssistantCacheKey(input: {
  analysis: AnalysisDetail;
  mode: AnalysisAssistantMode;
  question: string;
  providerOrder: RuntimeAiProvider[];
}) {
  const latestReport = input.analysis.analysisSnapshots[0];

  return `assistant:${buildAiInputHash({
    analysisId: input.analysis.id,
    mode: input.mode,
    question: input.question,
    providers: input.providerOrder,
    providerModels: {
      openai: serverEnv.OPENAI_MODEL,
      deepseek: serverEnv.DEEPSEEK_MODEL,
      ollama: serverEnv.OLLAMA_MODEL,
      gemini: serverEnv.GEMINI_MODEL,
      groq: serverEnv.GROQ_MODEL
    },
    analysisVersion: {
      analysisUpdatedAt: input.analysis.updatedAt.toISOString(),
      opportunityAssessmentUpdatedAt: input.analysis.opportunityAssessment?.updatedAt.toISOString() ?? null,
      companyCheckUpdatedAt: input.analysis.companyCheck?.updatedAt.toISOString() ?? null,
      latestReport: latestReport
        ? {
            id: latestReport.id,
            generatedAt: latestReport.generatedAt ? latestReport.generatedAt.toISOString() : null,
            updatedAt: latestReport.updatedAt.toISOString()
          }
        : null,
      documents: input.analysis.uploadedDocuments.map((document) => ({
        id: document.id,
        updatedAt: document.updatedAt.toISOString(),
        bucket: document.bucket,
        extractionStatus: document.extractionStatus,
        category: document.category
      })),
      requirements: input.analysis.extractedRequirements.map((requirement) => ({
        id: requirement.id,
        updatedAt: requirement.updatedAt.toISOString(),
        status: requirement.status,
        manualEdited: requirement.manualEdited,
        confidence: Number(requirement.confidence.toFixed(4)),
        matchStatus: requirement.requirementMatch?.status ?? null
      }))
    }
  })}`;
}

function parseStoredResponse(value: Prisma.JsonValue): AnalysisAssistantResponse | null {
  const parsed = assistantResponseSchema.safeParse(value);

  return parsed.success
    ? {
        mode: parsed.data.mode,
        headline: parsed.data.headline,
        summary: parsed.data.summary,
        requiredDocuments: normalizeList(parsed.data.requiredDocuments, 30),
        missingOrUnclear: normalizeList(parsed.data.missingOrUnclear, 25),
        deadlines: normalizeList(parsed.data.deadlines, 20),
        risks: normalizeList(parsed.data.risks, 20),
        recommendedActions: normalizeList(parsed.data.recommendedActions, 20),
        evidence: normalizeList(parsed.data.evidence, 20),
        proposalDraft: parsed.data.proposalDraft
          ? normalizeWhitespace(parsed.data.proposalDraft)
          : null,
        proposalSections: normalizeList(parsed.data.proposalSections, 20),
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
    record.provider === "ollama" ||
    record.provider === "gemini" ||
    record.provider === "groq" ||
    record.provider === "deterministic"
      ? record.provider
      : "deterministic";

  return {
    id: record.id,
    provider,
    model: record.model,
    generatedAt: record.createdAt.toISOString(),
    question: record.question,
    mode: response.mode,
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
      message: "Análise não encontrada para este usuário.",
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
  mode?: AnalysisAssistantMode;
}): Promise<AnalysisAssistantResult> {
  const analysis = await getAnalysisDetail(input.userId, input.analysisId);

  if (!analysis) {
    throw new AppError({
      message: "Análise não encontrada para este usuário.",
      statusCode: 404,
      code: "ANALYSIS_NOT_FOUND",
      exposeMessage: true
    });
  }

  const normalizedQuestion = normalizeWhitespace(input.question);
  const normalizedMode: AnalysisAssistantMode =
    input.mode === "proposal" ? "proposal" : "checklist";
  const activeAiProvider = await getRuntimeAiProvider();
  const providerOrder = buildAssistantProviderOrder(activeAiProvider);
  const assistantCacheKey = buildAssistantCacheKey({
    analysis,
    mode: normalizedMode,
    question: normalizedQuestion,
    providerOrder
  });

  let assistedResult: AnalysisAssistantResult;
  const cachedResult = readAiResponseCache<AnalysisAssistantResult>(assistantCacheKey);

  if (cachedResult) {
    recordAiOrchestrationEvent({
      scope: "assistant",
      event: "cache_hit"
    });

    assistedResult = {
      ...cachedResult,
      warning: appendAssistantCacheWarning(cachedResult.warning)
    };
  } else {
    recordAiOrchestrationEvent({
      scope: "assistant",
      event: "cache_miss"
    });

    const dedupResult = await runWithAiInFlightDedup(assistantCacheKey, async () => {
      if (!serverEnv.AI_ANALYSIS_ENABLED) {
        return {
          provider: "deterministic",
          model: null,
          generatedAt: new Date().toISOString(),
          question: normalizedQuestion,
          mode: normalizedMode,
          response: buildDeterministicResponse(analysis, normalizedQuestion, normalizedMode),
          warning:
            "Assistente IA desativado no ambiente. Foi usada a resposta assistida deterministica."
        } satisfies AnalysisAssistantResult;
      }

      const pendingExtractionDocuments = countPendingExtractionDocuments(analysis);

      if (!hasAssistantAiSignal(analysis)) {
        return {
          provider: "deterministic",
          model: null,
          generatedAt: new Date().toISOString(),
          question: normalizedQuestion,
          mode: normalizedMode,
          response: buildDeterministicResponse(analysis, normalizedQuestion, normalizedMode),
          warning:
            pendingExtractionDocuments > 0
              ? `Existem ${pendingExtractionDocuments} documento(s) em processamento automatico. Aguarde a fila concluir para liberar contexto completo da IA.`
              : "Ainda nao ha dados estruturados suficientes para IA nesta analise. Foi usada resposta assistida imediata."
        } satisfies AnalysisAssistantResult;
      }

      if (providerOrder.length === 0) {
        return {
          provider: "deterministic",
          model: null,
          generatedAt: new Date().toISOString(),
          question: normalizedQuestion,
          mode: normalizedMode,
          response: buildDeterministicResponse(analysis, normalizedQuestion, normalizedMode),
          warning:
            "Nenhum provedor de IA disponivel no ambiente atual para o assistente. Foi usada a resposta assistida deterministica."
        } satisfies AnalysisAssistantResult;
      }

      const providerWarnings: string[] = [];
      let lastError: unknown = null;

      if (pendingExtractionDocuments > 0) {
        providerWarnings.push(
          `Ha ${pendingExtractionDocuments} documento(s) em processamento na fila; a resposta pode ficar mais completa apos a extracao automatica.`
        );
      }

      for (const provider of providerOrder) {
        const cooldownMs = getProviderCooldownRemainingMs(provider);

        if (cooldownMs > 0) {
          recordAiProviderOutcome({
            scope: "assistant",
            provider,
            outcome: "cooldown_skip",
            cooldownMs
          });
          providerWarnings.push(buildProviderCooldownWarning(provider, cooldownMs));
          continue;
        }

        try {
          const result = await generateAssistantAiResponse(
            analysis,
            normalizedQuestion,
            normalizedMode,
            provider
          );

          clearProviderCooldown(provider);
          recordAiProviderOutcome({
            scope: "assistant",
            provider,
            outcome: "success"
          });

          return {
            provider: result.provider,
            model: result.model,
            generatedAt: new Date().toISOString(),
            question: normalizedQuestion,
            mode: normalizedMode,
            response: mapAiPayload(result.data, normalizedMode),
            warning: providerWarnings.length > 0 ? providerWarnings.join(" ") : null
          } satisfies AnalysisAssistantResult;
        } catch (error) {
          lastError = error;
          registerProviderCooldown(provider, error);
          const errorCode =
            error instanceof OpenAIRequestError ||
            error instanceof OllamaRequestError ||
            error instanceof GeminiRequestError ||
            error instanceof GroqRequestError
              ? error.code
              : "unknown";
          recordAiProviderOutcome({
            scope: "assistant",
            provider,
            outcome: "failure",
            errorCode,
            cooldownMs: getProviderCooldownRemainingMs(provider)
          });
          providerWarnings.push(buildProviderAttemptWarning(provider, error));

          assistantLogger.warn("Assistant provider attempt failed; trying fallback provider.", {
            analysisId: input.analysisId,
            provider,
            errorCode,
            status:
              error instanceof OpenAIRequestError ||
              error instanceof OllamaRequestError ||
              error instanceof GeminiRequestError ||
              error instanceof GroqRequestError
                ? error.status
                : undefined,
            responseBody:
              error instanceof OpenAIRequestError ||
              error instanceof OllamaRequestError ||
              error instanceof GeminiRequestError ||
              error instanceof GroqRequestError
                ? error.responseBody
                : undefined,
            error
          });
        }
      }

      const fallbackWarning = lastError
        ? buildFallbackWarning(lastError)
        : "Falha ao consultar o modelo de IA neste momento. Foi usada uma resposta assistida deterministica.";

      return {
        provider: "deterministic",
        model: null,
        generatedAt: new Date().toISOString(),
        question: normalizedQuestion,
        mode: normalizedMode,
        response: buildDeterministicResponse(analysis, normalizedQuestion, normalizedMode),
        warning:
          providerWarnings.length > 0 ? `${providerWarnings.join(" ")} ${fallbackWarning}` : fallbackWarning
      } satisfies AnalysisAssistantResult;
    });

    if (dedupResult.reusedInFlight) {
      recordAiOrchestrationEvent({
        scope: "assistant",
        event: "inflight_reuse"
      });
    }

    if (!dedupResult.reusedInFlight) {
      if (dedupResult.value.provider === "deterministic") {
        recordAiOrchestrationEvent({
          scope: "assistant",
          event: "failure"
        });
      } else {
        writeAiResponseCache({
          key: assistantCacheKey,
          value: dedupResult.value,
          ttlSeconds: serverEnv.ASSISTANT_AI_RESPONSE_CACHE_TTL_SECONDS,
          maxEntries: serverEnv.AI_ORCHESTRATION_CACHE_MAX_ENTRIES
        });
        recordAiOrchestrationEvent({
          scope: "assistant",
          event: "generated"
        });
      }
    }

    assistedResult = dedupResult.value;
  }

  await persistAssistantResult({
    userId: input.userId,
    analysisId: input.analysisId,
    result: assistedResult
  });

  return assistedResult;
}
