import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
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
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/infra/security/ai-throttle";
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from "@/server/infra/security/api-rate-limit";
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

    // Rate limiting
    const identifier = getClientIdentifier(request, user.id);
    const rateLimit = checkRateLimit(identifier, "aiLab");
    if (!rateLimit.allowed) {
      return rateLimitResponse(rateLimit);
    }

    await assertAiWriteAllowed({ userId: user.id, ipAddress: resolveRequestIpAddress(request) });
    await assertAiCapabilityEnabled({ user, capability: "ASSISTANT", route: ROUTE_ID });

    const payload = chatRequestSchema.parse(await request.json());

    const aiLabApiKey = await getOrProvisionAiLabKey({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      plan: user.subscription.plan.key,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      currentKey: (user as any).aiLabApiKey ?? null,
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

    // --- Fallback: internal assistant (only when opportunityId is a real DB analysis ID) ---
    const opportunityId = payload.context.opportunity?.id ?? null;

    if (opportunityId && !looksLikePncpControl(opportunityId) && opportunityId !== "radar-detached") {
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
  const normalizedQuestion = normalizeLooseText(payload.message);
  const intent = detectFallbackIntent(normalizedQuestion);

  const contextMessages: Record<string, string> = {
    dashboard:
      "Posso responder agora com orientação operacional; para aprofundamento documental, abra uma licitação específica no Radar ou em Minhas Licitações.",
    radar:
      "Abra uma licitação no Radar para análise completa — objeto, habilitação, riscos e prazos.",
    opportunity_details:
      "Nesta licitação, posso apoiar a decisão sobre aderência, documentos, riscos, prazos e próximos passos. Gere ou atualize a análise do edital para ampliar a precisão.",
    proposal:
      "Na proposta, posso ajudar a organizar escopo, riscos e pendências a partir da análise da licitação já processada.",
    monitoring:
      "No monitoramento, posso orientar sobre mensagens e eventos quando estiverem vinculados a uma licitação específica.",
    tools:
      "Posso orientar a melhor ferramenta para cada etapa: habilitação, preços praticados, atas, precificação e proposta.",
    reports:
      "Posso sugerir estrutura de relatório consultivo, foco de risco e resumo executivo para decisão.",
    notifications:
      "Posso ajudar a priorizar alertas e transformar notificações em ações objetivas.",
    account:
      "Posso orientar configurações da conta, preferências de operação e boas práticas de segurança.",
    admin:
      "Posso apoiar com priorização operacional, saúde do produto e métricas de gestão.",
    ai_lab_workspace:
      "Selecione uma licitação ou relatório para que eu responda com base no contexto oficial já processado.",
    organization:
      "Selecione uma licitação para análise. Posso ajudar com habilitação, riscos, proposta e recursos.",
    calendar:
      "Acesse a licitação vinculada a este evento para análise detalhada.",
    generic:
      "Posso apoiar suas decisões agora; para analise precisa por edital, navegue ate uma licitação específica.",
  };

  const contextMessage = contextMessages[pageType] ?? contextMessages["generic"]!;

  const answer = buildAlwaysOnFallbackAnswer({
    pageType,
    contextMessage,
    intent,
    originalQuestion: payload.message,
  });

  return {
    answer,
    confidence: "medium",
    limitations: [
      "Resposta gerada no modo assistente geral (sem leitura de edital nesta interação).",
    ],
    sources: ["Contexto da página", "Base operacional do LicitaCheck"],
  };
}

function normalizeLooseText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectFallbackIntent(question: string) {
  if (/\b(prazo|data|sessao|sessao publica|cronograma|vencimento)\b/.test(question)) {
    return "deadline" as const;
  }
  if (/\b(risco|restritiv|impugn|recurso|atencao|atenção|problema)\b/.test(question)) {
    return "risk" as const;
  }
  if (/\b(document|habilit|certidao|certidão|atestado|balanco|balanço)\b/.test(question)) {
    return "documents" as const;
  }
  if (/\b(preco|preço|precificacao|precificação|margem|custo|atas|homologad)\b/.test(question)) {
    return "pricing" as const;
  }
  return "general" as const;
}

function buildAlwaysOnFallbackAnswer(input: {
  pageType: string;
  contextMessage: string;
  intent: "deadline" | "risk" | "documents" | "pricing" | "general";
  originalQuestion: string;
}) {
  const { pageType, contextMessage, intent, originalQuestion } = input;

  const actionByIntent: Record<typeof intent, string[]> = {
    deadline: [
      "Liste primeiro os marcos operacionais: fim de proposta, sessão pública e impugnação.",
      "Ordene por urgência e já atribua responsável e data limite interna.",
      "Converta cada prazo em checklist de ação para evitar atraso operacional.",
    ],
    risk: [
      "Classifique risco documental, técnico e prazo em BAIXO/MÉDIO/ALTO.",
      "Marque cláusulas restritivas para pedido de esclarecimento ou impugnação.",
      "Defina uma decisão objetiva: PARTICIPAR, COM ATENÇÃO, NÃO PARTICIPAR ou IMPUGNAR.",
    ],
    documents: [
      "Separe documentos comuns dos específicos exigidos no certame.",
      "Valide validade de certidões e exigências incomuns (CREA/CAU/ISO/carta fabricante).",
      "Monte checklist de pendências por responsável e prazo interno.",
    ],
    pricing: [
      "Levante referências por item e descarte outliers fora de contexto técnico.",
      "Calcule faixa de preço com custo, imposto, margem mínima e risco de execução.",
      "Registre justificativa comercial do preço para defesa na disputa.",
    ],
    general: [
      "Defina o objetivo da licitação e o resultado esperado nesta etapa.",
      "Transforme o objetivo em três ações práticas com dono e prazo.",
      "Revise riscos críticos antes de avançar para proposta/disputa.",
    ],
  };

  const pageHint: Record<string, string> = {
    tools: "Nesta tela de Ferramentas, eu te guio para escolher o módulo certo para executar agora.",
    radar: "No Radar, eu te ajudo a priorizar oportunidades e decidir o que entra no pipeline.",
    organization: "Em Minhas Licitações, eu apoio priorização e próxima ação por card/etapa.",
    monitoring: "No Monitoramento, eu traduzo eventos em plano de resposta operacional.",
    reports: "Em Relatórios, eu organizo síntese executiva e narrativa de risco para decisão.",
    notifications: "Em Notificações, eu transformo alerta em ação com prioridade.",
    account: "Em Conta, eu recomendo configuração para segurança e produtividade.",
    admin: "No Admin, eu priorizo estabilidade, governança e indicadores do produto.",
  };

  return [
    "### AI LAB sempre ativo",
    contextMessage,
    pageHint[pageType] ?? "Posso apoiar suas decisões operacionais mesmo sem edital aberto.",
    "### Plano sugerido agora",
    ...actionByIntent[intent].map((line) => `- ${line}`),
    "### Sua pergunta",
    originalQuestion,
    "_Quando houver edital/análise disponível, eu aprofundo com evidência documental no mesmo fluxo._",
  ].join("\n\n");
}

function listSection(title: string, items: string[]): string | null {
  const filtered = [...new Set(items.map((i) => i.trim()).filter(Boolean))].slice(0, 6);
  if (filtered.length === 0) return null;
  return [`### ${title}`, ...filtered.map((i) => `- ${i}`)].join("\n");
}

function looksLikePncpControl(value: string) {
  return /^\d{14}-\d-\d{6}\/\d{4}$/.test(value.trim());
}
