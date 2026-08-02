/**
 * POST /api/analysis/preliminary
 *
 * Gera uma análise preliminar rápida usando os dados do PNCP via AI Lab (DeepSeek).
 * Não requer PDF — usa apenas metadados da licitação.
 */
import { NextResponse } from "next/server";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "@/server/infra/clients/ai-lab/config";
import { resolveAiLabApiKey } from "@/server/infra/clients/ai-lab";
import { requireCurrentUserForApi } from "@/server/auth/session";

const routeLogger = logger.child({ scope: "api/analysis/preliminary" });

export async function POST(request: Request) {
  let userId: string | null = null;
  try {
    const user = await requireCurrentUserForApi(request);
    userId = user.id;
  } catch {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    if (!aiLabConfig.enabled()) {
      return NextResponse.json({ error: "AI Lab não habilitado." }, { status: 503 });
    }

    const apiKey = await resolveAiLabApiKey({ serverApiKey: aiLabConfig.apiKey() });
    if (!apiKey) {
      return NextResponse.json({ error: "API Key não configurada." }, { status: 503 });
    }

    const body = await request.json();
    const { analysisId } = body;

    if (!analysisId) {
      return NextResponse.json({ error: "analysisId obrigatório." }, { status: 400 });
    }

    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      select: {
        id: true,
        userId: true,
        caseName: true,
        agency: true,
        sessionDate: true,
        pncpControlNumber: true,
        publicBiddingModality: true,
        pncpVisibleTitle: true,
        pncpEstimatedValue: true,
        opportunityAssessment: {
          select: {
            procurementObject: true,
            estimatedTotalValueCents: true,
            competitionLevel: true,
          },
        },
      },
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada." }, { status: 404 });
    }

    // Verifica propriedade
    if (analysis.userId !== userId) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }

    const opp = analysis.opportunityAssessment;
    const valorEstimado = analysis.pncpEstimatedValue
      ? `R$ ${Number(analysis.pncpEstimatedValue).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
      : opp?.estimatedTotalValueCents
        ? `R$ ${(opp.estimatedTotalValueCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
        : "Não informado";

    const message = `Analise rapidamente esta licitação e me dê uma recomendação objetiva:

DADOS DA LICITAÇÃO:
- Órgão: ${analysis.agency || "Não informado"}
- Objeto: ${opp?.procurementObject || analysis.pncpVisibleTitle || analysis.caseName || "Não informado"}
- Modalidade: ${analysis.publicBiddingModality || "Não informado"}
- Valor Estimado: ${valorEstimado}
- Data da Sessão: ${analysis.sessionDate || "Não informado"}
- Nível de Competição: ${opp?.competitionLevel || "Não avaliado"}
- PNCP: ${analysis.pncpControlNumber || "N/A"}

Responda em JSON com esta estrutura exata:
{
  "decision": "PARTICIPAR" | "PARTICIPAR_COM_ATENCAO" | "ANALISAR" | "NAO_PRIORIZAR",
  "confidence": "alta" | "media" | "baixa",
  "summary": "resumo de 2-3 frases da oportunidade",
  "risks": ["risco 1", "risco 2"],
  "opportunities": ["oportunidade 1", "oportunidade 2"],
  "nextSteps": ["próximo passo 1", "próximo passo 2"]
}`;

    const chatResponse = await fetch(`${aiLabConfig.baseUrl()}/api/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify({
        message,
        context: {
          sourceApp: "licitacheck",
          currentRoute: `/opportunities/${analysisId}`,
          currentPageType: "opportunity_details",
          opportunity: {
            id: analysisId,
            object: opp?.procurementObject || analysis.caseName,
            modality: analysis.publicBiddingModality,
            agency: analysis.agency,
            estimatedValue: valorEstimado,
          },
        },
        analysisMode: "quick",
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!chatResponse.ok) {
      routeLogger.warn("AI Lab chat failed for preliminary analysis.", {
        analysisId,
        status: chatResponse.status,
      });
      return NextResponse.json({ error: "AI Lab indisponível." }, { status: 502 });
    }

    const chatData = await chatResponse.json();
    const reply = chatData.reply ?? chatData.message ?? chatData.content ?? "";

    // Tenta parsear JSON da resposta
    let parsed: PreliminaryData | null = null;
    try {
      const jsonMatch = reply.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      }
    } catch {
      // Se não conseguiu parsear, retorna como summary text
    }

    if (parsed) {
      return NextResponse.json({ ok: true, analysis: parsed });
    }

    // Fallback: retorna resposta como summary
    return NextResponse.json({
      ok: true,
      analysis: {
        decision: "ANALISAR",
        confidence: "baixa",
        summary: reply.slice(0, 500),
        risks: [],
        opportunities: [],
        nextSteps: ["Solicitar relatório completo do AI Lab"],
      },
    });
  } catch (error) {
    routeLogger.error("Preliminary analysis failed.", { error: String(error) });
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}

interface PreliminaryData {
  decision: string;
  confidence: string;
  summary: string;
  risks: string[];
  opportunities: string[];
  nextSteps: string[];
}
