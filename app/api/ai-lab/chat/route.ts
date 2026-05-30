import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import {
  assertAiCapabilityEnabled,
  recordAiAccessAudit,
  resolveAiAuditErrorCode,
  resolveAiAuditStatusFromError,
} from "@/server/services/ai/ai-access-governance-service";
import {
  chatWithAiLab,
  getOrProvisionAiLabKey
} from "@/server/services/ai/ai-lab-client";
import { askAnalysisAssistant } from "@/server/services/ai/analysis-assistant-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/security/ai-throttle";
import type { AiLabChatResponse } from "@/types/ai-lab-context";
import type { AnalysisAssistantResult } from "@/types/assistant";

const chatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(3, "Digite uma pergunta para consultar o AI LAB.")
    .max(2400, "Use no máximo 2.400 caracteres."),
  quickActionId: z.string().trim().max(80).optional().nullable(),
  analysisMode: z.enum(["quick", "deep"]).default("quick"),
  context: z.object({
    sourceApp: z.literal("licitacheck"),
    currentRoute: z.string(),
    currentPageType: z.string(),
    opportunity: z
      .object({
        id: z.string().optional(),
        pncpId: z.string().optional(),
        object: z.string().optional(),
      })
      .optional()
      .nullable(),
  }),
});

const routeLogger = logger.child({ scope: "api", route: "POST /api/ai-lab/chat" });
const ROUTE_ID = "POST /api/ai-lab/chat";

export async function POST(request: Request) {
  let auditUserContext: { userId: string; planKey: string } | null = null;

  try {
    const user = await requireCurrentUserForApi(request);
    auditUserContext = { userId: user.id, planKey: user.subscription.plan.key };

    await assertAiWriteAllowed({ userId: user.id, ipAddress: resolveRequestIpAddress(request) });
    await assertAiCapabilityEnabled({ user, capability: "ASSISTANT", route: ROUTE_ID });

    const payload = chatRequestSchema.parse(await request.json());

    const aiLabApiKey = await getOrProvisionAiLabKey({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      plan: user.subscription.plan.key,
      currentKey: user.aiLabApiKey ?? null,
    });

    // --- Primary path: external AI LAB Railway service ---
    const externalResult = aiLabApiKey ? await chatWithAiLab({
      apiKey: aiLabApiKey,
      message: payload.message,
      quickActionId: payload.quickActionId,
      analysisMode: payload.analysisMode,
      context: {
        sourceApp: payload.context.sourceApp,
        currentRoute: payload.context.currentRoute,
        currentPageType: payload.context.currentPageType,
        opportunity: payload.context.opportunity ?? null,
      },
      userId: user.id,
    }) : null;

    if (externalResult) {
      await recordAiAccessAudit({
        userId: user.id,
        planKey: user.subscription.plan.key,
        capability: "ASSISTANT",
        route: ROUTE_ID,
        status: "success",
        analysisId: externalResult.analysisId ?? null,
        details: {
          provider: externalResult.provider ?? "ai-lab-railway",
          source: "global-ai-lab-external",
        },
      });

      routeLogger.info("Global AI LAB respondido pelo serviço externo.", {
        userId: user.id,
        provider: externalResult.provider,
        confidence: externalResult.confidence,
      });

      const response: AiLabChatResponse = {
        answer: externalResult.answer,
        confidence: externalResult.confidence ?? "high",
        limitations: externalResult.limitations ??
          (externalResult.warning ? [externalResult.warning] : []),
        sources: externalResult.sources ?? ["AI LAB"],
      };

      return NextResponse.json(response);
    }

    // --- Fallback: internal assistant (only when opportunityId is a DB analysis ID) ---
    const opportunityId = payload.context.opportunity?.id ?? null;

    if (opportunityId && !looksLikePncpControl(opportunityId)) {
      routeLogger.warn("AI Lab externo indisponível — usando fallback interno para análise.", {
        userId: user.id,
        opportunityId,
      });

      const result = await askAnalysisAssistant({
        userId: user.id,
        analysisId: opportunityId,
        question: payload.message,
        mode: "checklist",
      });

      await recordAiAccessAudit({
        userId: user.id,
        planKey: user.subscription.plan.key,
        capability: "ASSISTANT",
        route: ROUTE_ID,
        status: "degraded",
        analysisId: opportunityId,
        details: { provider: "internal-fallback", source: "global-ai-lab-internal-fallback" },
      });

      return NextResponse.json(toInternalFallbackResponse(result));
    }

    // --- Final fallback: page-contextual deterministic message ---
    const fallback = buildContextualFallback(payload);

    await recordAiAccessAudit({
      userId: user.id,
      planKey: user.subscription.plan.key,
      capability: "ASSISTANT",
      route: ROUTE_ID,
      status: "degraded",
      analysisId: null,
      details: { provider: "deterministic", source: "global-ai-lab-fallback" },
    });

    return NextResponse.json(fallback);
  } catch (error) {
    if (auditUserContext) {
      await recordAiAccessAudit({
        userId: auditUserContext.userId,
        planKey: auditUserContext.planKey,
        capability: "ASSISTANT",
        route: ROUTE_ID,
        status: resolveAiAuditStatusFromError(error),
        analysisId: null,
        details: { errorCode: resolveAiAuditErrorCode(error) },
      });
    }

    return handleApiRouteError({
      error,
      route: ROUTE_ID,
      fallbackMessage: "AI LAB está temporariamente indisponível. Tente novamente em instantes.",
    });
  }
}

function toInternalFallbackResponse(result: AnalysisAssistantResult): AiLabChatResponse {
  const r = result.response;
  const requestedSections = resolveRequestedAssistantSections(result.question);
  const sections: string[] = [
    `### ${r.headline}`,
    r.summary,
    requestedSections.documents ? listSection("Documentos e habilitação", r.requiredDocuments) : null,
    requestedSections.documents ? listSection("Pontos pendentes", r.missingOrUnclear) : null,
    requestedSections.deadlines ? listSection("Prazos relevantes", r.deadlines) : null,
    requestedSections.risks ? listSection("Riscos", r.risks) : null,
    listSection("Ações recomendadas", r.recommendedActions),
    requestedSections.proposal && r.proposalDraft ? `### Minuta\n${r.proposalDraft}` : null,
    r.confidenceNote ? `_${r.confidenceNote}_` : null,
  ].filter((s): s is string => Boolean(s));

  return {
    answer: sections.join("\n\n"),
    confidence: result.provider === "deterministic" || result.warning ? "medium" : "high",
    limitations: [
      "Resposta gerada por fallback interno; AI LAB externo indisponível.",
      ...(result.warning ? [result.warning] : []),
    ],
    sources: [
      "Análise do edital",
      result.provider === "deterministic" ? "Resposta assistida" : "IA contextual (fallback interno)",
    ],
  };
}

function resolveRequestedAssistantSections(question: string) {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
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

function buildContextualFallback(
  payload: z.infer<typeof chatRequestSchema>
): AiLabChatResponse {
  const pageType = payload.context.currentPageType;

  const contextMessages: Record<string, string> = {
    dashboard:
      "Para respostas detalhadas, acesse uma licitação específica no Radar ou em Minhas Licitações.",
    radar:
      "Abra uma licitação no Radar para análise completa — objeto, habilitação, riscos e prazos.",
    opportunity_details:
      "Nesta licitação, posso apoiar a decisão sobre aderência, documentos, riscos, prazos e próximos passos. Gere ou atualize a análise do edital para ampliar a precisão.",
    proposal:
      "Na proposta, posso ajudar a organizar escopo, riscos e pendências a partir da análise da licitação já processada.",
    monitoring:
      "No monitoramento, posso orientar sobre mensagens e eventos quando estiverem vinculados a uma licitação específica.",
    ai_lab_workspace:
      "Selecione uma licitação ou relatório para que eu responda com base no contexto oficial já processado.",
    organization:
      "Selecione uma licitação para análise. Posso ajudar com habilitação, riscos, proposta e recursos.",
    calendar:
      "Acesse a licitação vinculada a este evento para análise detalhada.",
    generic:
      "Navegue até uma licitação específica para que eu possa fornecer análise precisa.",
  };

  const contextMessage = contextMessages[pageType] ?? contextMessages["generic"]!;

  return {
    answer: [
      "### AI LAB",
      contextMessage,
      "Posso analisar editais, habilitação, riscos, prazos, propostas e recursos quando você estiver em uma licitação.",
    ].join("\n\n"),
    confidence: "low",
    limitations: ["AI LAB externo indisponível. Contexto de licitação não identificado nesta tela."],
    sources: ["Contexto da página"],
  };
}

function listSection(title: string, items: string[]): string | null {
  const filtered = [...new Set(items.map((i) => i.trim()).filter(Boolean))].slice(0, 6);
  if (filtered.length === 0) return null;
  return [`### ${title}`, ...filtered.map((i) => `- ${i}`)].join("\n");
}

function looksLikePncpControl(value: string) {
  return /^\d{14}-\d-\d{6}\/\d{4}$/.test(value.trim());
}
