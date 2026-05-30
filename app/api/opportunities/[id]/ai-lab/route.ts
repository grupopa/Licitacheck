import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { isAppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import {
  assertAiCapabilityEnabled,
  recordAiAccessAudit,
  resolveAiAuditErrorCode,
  resolveAiAuditStatusFromError
} from "@/server/services/ai/ai-access-governance-service";
import { askAnalysisAssistant } from "@/server/services/ai/analysis-assistant-service";
import {
  getRadarOpportunityByControl,
  resolveRadarAnalysisStatesForControls
} from "@/server/services/radar/radar-opportunity-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/security/ai-throttle";
import { stripHtmlToText } from "@/lib/text";
import type { AnalysisAssistantResult } from "@/types/assistant";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

type AiLabPayload = {
  answer: string;
  confidence: "low" | "medium" | "high";
  limitations: string[];
  sources: string[];
};

const aiLabRequestSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, "Digite uma pergunta para consultar o AI Lab.")
    .max(2400, "Use no máximo 2.400 caracteres na pergunta."),
  opportunityId: z.string().trim().min(1).max(160).nullable().optional(),
  analysisId: z.string().trim().min(1).max(160).nullable().optional()
});

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/opportunities/[id]/ai-lab"
});

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const routeId = "POST /api/opportunities/[id]/ai-lab";
  let auditUserContext: { userId: string; planKey: string } | null = null;

  try {
    const user = await requireCurrentUserForApi(request);
    auditUserContext = {
      userId: user.id,
      planKey: user.subscription.plan.key
    };
    await assertAiWriteAllowed({
      userId: user.id,
      ipAddress: resolveRequestIpAddress(request)
    });
    await assertAiCapabilityEnabled({
      user,
      capability: "ASSISTANT",
      route: routeId,
      analysisId: id
    });

    const payload = aiLabRequestSchema.parse(await request.json());
    const routeContextId = safeDecodeURIComponent(id);
    const controlNumber = payload.opportunityId ?? routeContextId;
    const analysisId = await resolveAnalysisId({
      userId: user.id,
      routeContextId,
      requestAnalysisId: payload.analysisId,
      controlNumber
    });

    if (analysisId) {
      const result = await askAnalysisAssistant({
        userId: user.id,
        analysisId,
        question: payload.question,
        mode: resolveAssistantMode(payload.question)
      });

      await recordAiAccessAudit({
        userId: user.id,
        planKey: user.subscription.plan.key,
        capability: "ASSISTANT",
        route: routeId,
        status: result.provider === "deterministic" ? "degraded" : "success",
        analysisId,
        details: {
          provider: result.provider,
          model: result.model ?? null,
          source: "opportunity-ai-lab"
        }
      });

      routeLogger.info("AI Lab answered with analysis context.", {
        userId: user.id,
        analysisId,
        provider: result.provider
      });

      return NextResponse.json(toAiLabPayload(result));
    }

    const radarOpportunity = await getRadarOpportunityByControl(controlNumber);
    const fallback = buildPncpOnlyAiLabAnswer({
      question: payload.question,
      opportunity: radarOpportunity
    });

    await recordAiAccessAudit({
      userId: user.id,
      planKey: user.subscription.plan.key,
      capability: "ASSISTANT",
      route: routeId,
      status: "degraded",
      analysisId: null,
      details: {
        provider: "deterministic",
        source: "pncp-only-ai-lab"
      }
    });

    routeLogger.info("AI Lab answered with PNCP-only context.", {
      userId: user.id,
      opportunityId: controlNumber
    });

    return NextResponse.json(fallback);
  } catch (error) {
    if (!(isAppError(error) && error.code === "PLAN_AI_DISABLED") && auditUserContext) {
      await recordAiAccessAudit({
        userId: auditUserContext.userId,
        planKey: auditUserContext.planKey,
        capability: "ASSISTANT",
        route: routeId,
        status: resolveAiAuditStatusFromError(error),
        analysisId: id,
        details: {
          errorCode: resolveAiAuditErrorCode(error)
        }
      });
    }

    return handleApiRouteError({
      error,
      route: routeId,
      fallbackMessage: "Não foi possível responder pelo AI Lab agora.",
      context: {
        opportunityId: id
      }
    });
  }
}

async function resolveAnalysisId(input: {
  userId: string;
  routeContextId: string;
  requestAnalysisId: string | null | undefined;
  controlNumber: string;
}) {
  const directCandidate = input.requestAnalysisId ?? input.routeContextId;

  if (!looksLikePncpControl(directCandidate)) {
    return directCandidate;
  }

  if (looksLikePncpControl(input.controlNumber)) {
    const states = await resolveRadarAnalysisStatesForControls({
      userId: input.userId,
      numeroControlePncp: [input.controlNumber]
    });

    return states[input.controlNumber]?.analysisId ?? null;
  }

  return null;
}

function toAiLabPayload(result: AnalysisAssistantResult): AiLabPayload {
  const response = result.response;
  const requestedSections = resolveRequestedAssistantSections(result.question);
  const sections = [
    `### ${response.headline}`,
    response.summary,
    requestedSections.documents ? listSection("Documentos e habilitação", response.requiredDocuments) : null,
    requestedSections.documents ? listSection("Pontos pendentes", response.missingOrUnclear) : null,
    requestedSections.deadlines ? listSection("Prazos relevantes", response.deadlines) : null,
    requestedSections.risks ? listSection("Riscos", response.risks) : null,
    listSection("Ações recomendadas", response.recommendedActions),
    requestedSections.proposal && response.proposalDraft ? `### Minuta de proposta\n${response.proposalDraft}` : null,
    response.confidenceNote ? `### Observação\n${response.confidenceNote}` : null
  ].filter((section): section is string => Boolean(section));

  return {
    answer: sections.join("\n\n"),
    confidence: result.provider === "deterministic" || result.warning ? "medium" : "high",
    limitations: result.warning ? [result.warning] : [],
    sources: [
      "Análise do edital",
      response.evidence.length > 0 ? "Evidências extraídas" : null,
      result.provider === "deterministic" ? "Resposta assistida" : "IA contextual"
    ].filter((source): source is string => Boolean(source))
  };
}

function resolveRequestedAssistantSections(question: string) {
  const normalized = normalizeComparableText(question);
  const asksProposal = /\b(proposta|orcamento|orçamento|preco|preço|valor|cotacao|cotação)\b/.test(normalized);
  const asksDocuments = /\b(document|habilit|certidao|certidão|atestado|qualificacao|qualificação)\b/.test(normalized);
  const asksDeadlines = /\b(prazo|data|sessao|sessão|venc|encerr|abertura|impugn|esclarec)\b/.test(normalized);
  const asksRisks = /\b(risco|restritiv|impugn|recurso|problema|atencao|atenção|irregular|direcion)\b/.test(normalized);
  const hasSpecificIntent = asksProposal || asksDocuments || asksDeadlines || asksRisks;

  return {
    proposal: asksProposal,
    documents: hasSpecificIntent ? asksDocuments : true,
    deadlines: hasSpecificIntent ? asksDeadlines : true,
    risks: hasSpecificIntent ? asksRisks : true
  };
}

function buildPncpOnlyAiLabAnswer(input: {
  question: string;
  opportunity: Awaited<ReturnType<typeof getRadarOpportunityByControl>>;
}): AiLabPayload {
  const opportunity = input.opportunity;
  const normalizedQuestion = normalizeComparableText(input.question);
  const object = stripHtmlToText(opportunity.objectClean || opportunity.objectSummary || opportunity.caseName || "");
  const itemsCount = opportunity.items.length || opportunity.portalItems.length;
  const docsCount = opportunity.documents.length;
  const deadline = formatDateTimeLabel(opportunity.closingAt);
  const value = formatCurrencyLabel(opportunity.estimatedValue);
  const limitations = [
    "A resposta está baseada apenas nos dados do PNCP e pode ser limitada. Para uma análise completa, clique em Analisar Edital."
  ];
  const risks = [
    deadline === "Sem data" ? "Prazo final não informado no contexto carregado." : null,
    docsCount === 0 ? "Nenhum arquivo oficial foi retornado nesta consulta." : null,
    opportunity.warnings.slice(0, 3).join(" ")
  ].filter((risk): risk is string => Boolean(risk));

  let answer: string;

  if (normalizedQuestion.includes("document") || normalizedQuestion.includes("habilit")) {
    answer = [
      "### Exigências e documentos",
      "Ainda não há extração completa do edital nesta página. Pelo PNCP, confirme habilitação jurídica, regularidade fiscal e trabalhista, qualificação técnica, qualificação econômico-financeira e declarações exigidas.",
      docsCount > 0
        ? `Foram localizados ${docsCount} arquivo(s) público(s) para processamento.`
        : "Nenhum arquivo público foi localizado automaticamente nesta consulta.",
      "Ação recomendada: processar o edital para extrair as exigências com precisão."
    ].join("\n\n");
  } else if (normalizedQuestion.includes("risco") || normalizedQuestion.includes("restritiv")) {
    answer = [
      "### Riscos preliminares",
      risks.length > 0
        ? risks.map((risk) => `- ${risk}`).join("\n")
        : "- Nenhum risco crítico foi identificado apenas com os dados públicos estruturados.",
      "Ação recomendada: validar edital, anexos e itens antes de decidir preço ou participação."
    ].join("\n\n");
  } else if (normalizedQuestion.includes("prazo") || normalizedQuestion.includes("execucao")) {
    answer = [
      "### Prazos conhecidos",
      `- Publicação: ${formatDateTimeLabel(opportunity.publishedAt)}`,
      `- Abertura: ${formatDateTimeLabel(opportunity.openingAt)}`,
      `- Encerramento: ${deadline}`,
      "Ação recomendada: conferir no edital se há prazos de esclarecimento, impugnação, recurso, assinatura e execução."
    ].join("\n");
  } else if (normalizedQuestion.includes("proposta")) {
    answer = [
      "### Base para proposta",
      `Licitação: ${opportunity.publicBiddingLabel ?? opportunity.numeroControlePncp}`,
      `Órgão: ${opportunity.agency}`,
      `Modalidade: ${opportunity.modality ?? "Não informada"}`,
      `Valor estimado: ${value}`,
      `Itens estruturados: ${itemsCount}`,
      "Ação recomendada: processar o edital antes de gerar a proposta final."
    ].join("\n\n");
  } else {
    answer = [
      "### Leitura preliminar",
      object
        ? `A oportunidade trata de: ${limitText(object, 520)}`
        : "O objeto não foi informado no contexto público carregado.",
      `Órgão: ${opportunity.agency}`,
      `Local: ${[opportunity.city, opportunity.uf].filter(Boolean).join("/") || "Não informado"}`,
      `Valor estimado: ${value}`,
      `Prazo final: ${deadline}`,
      "Ação recomendada: analisar o edital para confirmar aderência, habilitação, riscos e composição da proposta."
    ].join("\n\n");
  }

  return {
    answer,
    confidence: "low",
    limitations,
    sources: [
      "PNCP",
      docsCount > 0 ? "Arquivos oficiais listados" : null,
      opportunity.portalStatus === "ENRICHED" ? "Portal enriquecido" : null
    ].filter((source): source is string => Boolean(source))
  };
}

function listSection(title: string, items: string[]) {
  const normalized = [...new Set(items.map((item) => item.trim()).filter(Boolean))].slice(0, 6);

  if (normalized.length === 0) {
    return null;
  }

  return [`### ${title}`, ...normalized.map((item) => `- ${item}`)].join("\n");
}

function resolveAssistantMode(question: string) {
  return normalizeComparableText(question).includes("proposta") ? "proposal" : "checklist";
}

function looksLikePncpControl(value: string | null | undefined) {
  if (!value) {
    return false;
  }

  return /^\d{14}-\d-\d{6}\/\d{4}$/.test(value.trim());
}

function safeDecodeURIComponent(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeComparableText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function limitText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function formatCurrencyLabel(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  }).format(value);
}

function formatDateTimeLabel(value: string | Date | null) {
  if (!value) {
    return "Sem data";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Sem data";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo"
  }).format(date);
}
