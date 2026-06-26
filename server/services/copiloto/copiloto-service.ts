import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

const copilotoLogger = logger.child({ scope: "copiloto-service" });

export type CopilotoContext = {
  userId: string;
  userName: string;
  companyName: string | null;
  cnpj: string | null;
  planTier: string;
  pagePath: string | null;
  pageCount: number;
  opportunities: {
    total: number;
    analyzing: number;
    approved: number;
    postDecision: number;
    won: number;
    lost: number;
  };
  contracts: {
    total: number;
    active: number;
    totalValueCents: number;
  };
  documents: {
    expiringSoon: number;
    expired: number;
  };
  upcomingDeadlines: Array<{
    id: string;
    title: string;
    agency: string;
    sessionDate: string;
    daysUntil: number;
  }>;
};

export async function buildCopilotoContext(input: {
  userId: string;
  pagePath?: string;
}): Promise<CopilotoContext> {
  copilotoLogger.info("Building copiloto context", { userId: input.userId });

  const [user, analyses, contracts, expiringDocs] = await Promise.all([
    prisma.user.findUnique({
      where: { id: input.userId },
      include: {
        businessProfile: true,
        subscriptions: { where: { status: "ACTIVE" }, take: 1 },
      },
    }),
    listOpportunityAnalyses(input.userId),
    prisma.contract.findMany({
      where: { userId: input.userId },
      select: { id: true, status: true, contractValueCents: true },
    }),
    prisma.companyQualificationDocument.findMany({
      where: {
        userId: input.userId,
        expiryDate: { lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
      },
      select: { id: true, expiryDate: true, category: true },
    }),
  ]);

  const now = new Date();
  const analyzing = analyses.filter((a) => a.opportunityPipelineStage === "EM_ANALISE").length;
  const approved = analyses.filter((a) => a.opportunityPipelineStage === "APROVADA").length;
  const postDecision = analyses.filter((a) =>
    ["PROPOSTA_ENVIADA", "RESULTADO_LICITACAO", "EM_ENTREGA", "CONTRATADA", "HOMOLOGADA"].includes(
      a.opportunityPipelineStage ?? ""
    )
  ).length;
  const won = analyses.filter((a) =>
    ["GANHA", "FINALIZADA", "HOMOLOGADA"].includes(a.opportunityPipelineStage ?? "")
  ).length;
  const lost = analyses.filter((a) =>
    ["PERDIDA", "FAILED"].includes(a.opportunityPipelineStage ?? "")
  ).length;

  const activeContracts = contracts.filter((c) => c.status === "ACTIVE");
  const totalValueCents = activeContracts.reduce((sum, c) => sum + (c.contractValueCents ?? 0), 0);

  const expiredDocs = expiringDocs.filter(
    (d) => d.expiryDate && d.expiryDate < now
  ).length;
  const expiringSoon = expiringDocs.length - expiredDocs;

  const upcomingDeadlines = analyses
    .filter((a) => a.sessionDate > now && a.opportunityPipelineStage !== "DESCARTADA")
    .sort((a, b) => a.sessionDate.getTime() - b.sessionDate.getTime())
    .slice(0, 5)
    .map((a) => ({
      id: a.id,
      title: a.caseName,
      agency: a.agency,
      sessionDate: a.sessionDate.toISOString(),
      daysUntil: Math.ceil((a.sessionDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)),
    }));

  return {
    userId: input.userId,
    userName: user?.name ?? "cliente",
    companyName: user?.businessProfile?.companyName ?? null,
    cnpj: user?.businessProfile?.cnpj ?? null,
    planTier: user?.subscriptions[0]?.planId ?? "FREE_TRIAL",
    pagePath: input.pagePath ?? null,
    pageCount: 0,
    opportunities: {
      total: analyses.length,
      analyzing,
      approved,
      postDecision,
      won,
      lost,
    },
    contracts: {
      total: contracts.length,
      active: activeContracts.length,
      totalValueCents,
    },
    documents: {
      expiringSoon,
      expired: expiredDocs,
    },
    upcomingDeadlines,
  };
}

export function buildCopilotoSystemPrompt(context: CopilotoContext): string {
  return `Você é o Copiloto LicitaCheck — um assistente especializado em licitações públicas brasileiras.
Você HELP o empresário a tomar decisões rápidas e informadas.

CONTEXTO DO USUÁRIO:
- Nome: ${context.userName}
- Empresa: ${context.companyName ?? "não informado"}
- CNPJ: ${context.cnpj ?? "não informado"}
- Plano: ${context.planTier}

OPORTUNIDADES:
- Total: ${context.opportunities.total}
- Em análise: ${context.opportunities.analyzing}
- Aprovadas: ${context.opportunities.approved}
- Pós-decisão: ${context.opportunities.postDecision}
- Ganhas: ${context.opportunities.won}
- Perdidas: ${context.opportunities.lost}

CONTRATOS:
- Total: ${context.contracts.total}
- Ativos: ${context.contracts.active}
- Valor total: R$ ${(context.contracts.totalValueCents / 100).toFixed(2)}

DOCUMENTOS:
- Vencendo em 30 dias: ${context.documents.expiringSoon}
- Vencidos: ${context.documents.expired}

${context.upcomingDeadlines.length > 0 ? `PRAZOS PRÓXIMOS:
${context.upcomingDeadlines.map((d) => `- ${d.title} (${d.agency}) — ${d.daysUntil}d`).join("\n")}` : "Nenhum prazo próximo."}

${context.pagePath ? `PÁGINA ATUAL: ${context.pagePath}` : ""}

DIRETRIZES:
- Seja direto, claro e objetivo.
- Responda em português brasileiro.
- Use os dados acima para contextualizar suas respostas.
- Sugira próximas ações quando relevante.
- Se não souber algo, diga claramente "não tenho essa informação no momento".
- Nunca invente dados — use apenas o contexto fornecido.
- Priorize alertas de prazo < 48h e documentos vencidos.`;
}