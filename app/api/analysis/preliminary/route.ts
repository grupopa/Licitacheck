/**
 * POST /api/analysis/preliminary
 *
 * Gera uma análise preliminar rápida usando os dados do PNCP via AI Lab (DeepSeek).
 * Não requer PDF — usa apenas metadados da licitação.
 *
 * Body: { analysisId: string }
 * Response: { ok: true, analysis: { summary, decision, risks, opportunities, nextSteps } }
 */
import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { aiLabConfig } from "@/server/integrations/ai-lab/config";
import { resolveAiLabApiKey } from "@/server/integrations/ai-lab";

const routeLogger = logger.child({ scope: "api/analysis/preliminary" });

export async function POST(request: Request) {
  try {
    if (!aiLabConfig.enabled()) {
      return NextResponse.json({ error: "AI Lab não habilitado." }, { status: 503 });
    }

    const apiKey = await resolveAiLabApiKey({ serverApiKey: aiLabConfig.apiKey() });
    if (!apiKey) {
      return NextResponse.json({ error: "API key não configurada." }, { status: 503 });
    }

    const body = await request.json();
    const { analysisId } = body;

    if (!analysisId || typeof analysisId !== "string") {
      return NextResponse.json({ error: "analysisId obrigatório." }, { status: 400 });
    }

    // Buscar dados da análise
    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      select: {
        id: true,
        caseName: true,
        agency: true,
        sessionDate: true,
        pncpControlNumber: true,
        publicBiddingModality: true,
        pncpVisibleTitle: true,
        pncpEstimatedValue: true,
        sourceReferences: true,
        opportunityAssessment: {
          select: {
            procurementObject: true,
            estimatedTotalValueCents: true,
            competitionLevel: true,
            items: {
              select: {
                description: true,
                quantity: true,
                unitValue: true,
              },
              take: 20,
            },
          },
        },
      },
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada." }, { status: 404 });
    }

    // Montar contexto para o DeepSeek via AI Lab chat
    const opp = analysis.opportunityAssessment;
    const items = opp?.items ?? [];
    const valorEstimado = analysis.pncpEstimatedValue
      ? `R$ ${Number(analysis.pncpEstimatedValue).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
      : opp?.estimatedTotalValueCents
        ? `R$ ${(opp.estimatedTotalValueCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
        : "Não informado";

    const itemsSummary = items.length > 0
      ? items.slice(0, 10).map((item, i) =>
          `${i + 1}. ${item.description}${item.quantity ? ` (Qtd: ${item.quantity})` : ""}${item.unitValue ? ` — R$ ${(item.unitValue / 100).toFixed(2)}` : ""}`
        ).join("\n")
      : "Itens não disponíveis.";

    const message = `Analise rapidamente esta licitação e me dê uma recomendação objetiva:

DADOS DA LICITAÇÃO:
- Órgão: ${analysis.agency || "Não informado"}
- Objeto: ${opp?.procurementObject || analysis.pncpVisibleTitle || analysis.caseName || "Não informado"}
- Modalidade: ${analysis.publicBiddingModality || "Não informado"}
- Valor Estimado: ${valorEstimado}
- Data da Sessão: ${analysis.sessionDate || "Não informado"}
- Nível de Competição: ${opp?.competitionLevel || "Não avaliado"}
- PNCP: ${analysis.pncpControlNumber || "N/A"}

ITENS:
${itemsSummary}

Responda em JSON com esta estrutura exata:
{
  "decision": "PARTICIPAR" | "PARTICIPAR_COM_ATENCAO" | "ANALISAR" | "NAO_PRIORIZAR",
  "confidence": "alta" | "media" | "baixa",
  "summary": "resumo de 2-3 frases da oportunidade",
  "risks": ["risco 1", "risco 2"],
  "opportunities": ["oportunidade 1", "oportunidade 2"],
  "nextSteps": ["próximo passo 1", "próximo passo 2"],
  "estimatedEffort": "baixo" | "medio" | "alto",
  "keyDates": ["data importante 1"]
}`;

    // Chamar AI Lab chat endpoint
    const chatResponse = await fetch(`${aiLabConfig.baseUrl()}/api/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify({
        message,
        analysisMode: "quick",
        context: {
          sourceApp: "licitacheck",
          currentRoute: `/opportunities/${analysisId}`,
          currentPageType: "opportunity_details",
          opportunity: {
            id: analysisId,
            pncpId: analysis.pncpControlNumber,
            object: opp?.procurementObject || analysis.pncpVisibleTitle,
            modality: analysis.publicBiddingModality,
            agency: analysis.agency,
            estimatedValue: valorEstimado,
            disputeDate: analysis.sessionDate,
          },
        },
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!chatResponse.ok) {
      const errText = await chatResponse.text().catch(() => "");
      routeLogger.warn("AI Lab chat retornou erro.", { status: chatResponse.status, body: errText });
      return NextResponse.json({ error: "Falha na análise preliminar." }, { status: 502 });
    }

    const chatResult = await chatResponse.json() as { reply?: string; response?: string };
    const reply = chatResult.reply || chatResult.response || "";

    // Tentar parsear o JSON da resposta
    let preliminaryAnalysis: Record<string, unknown> | null = null;
    try {
      const jsonMatch = reply.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        preliminaryAnalysis = JSON.parse(jsonMatch[0]);
      }
    } catch {
      // Se não conseguiu parsear JSON, usar a resposta como texto
      preliminaryAnalysis = {
        decision: "ANALISAR",
        confidence: "baixa",
        summary: reply.slice(0, 500),
        risks: [],
        opportunities: [],
        nextSteps: ["Solicitar relatório completo do AI Lab para análise detalhada."],
        estimatedEffort: "medio",
        keyDates: [],
      };
    }

    routeLogger.info("Análise preliminar gerada.", { analysisId, decision: preliminaryAnalysis?.decision });

    return NextResponse.json({
      ok: true,
      analysis: preliminaryAnalysis,
    });
  } catch (error) {
    routeLogger.error("Erro na análise preliminar.", { error });
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
