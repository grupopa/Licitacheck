/**
 * POST /api/ai-lab/radar-chat
 * 
 * Responde perguntas do chat sobre uma oportunidade do Radar usando dados do PNCP.
 * Não requer análise completa - usa metadados da oportunidade.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "@/server/infra/clients/ai-lab/config";
import { resolveAiLabApiKey } from "@/server/infra/clients/ai-lab";

const routeLogger = logger.child({ scope: "api/ai-lab/radar-chat" });

const requestSchema = z.object({
  message: z.string().min(3).max(2000),
  opportunityContext: z.object({
    controlNumber: z.string().optional(),
    agency: z.string().optional(),
    object: z.string().optional(),
    modality: z.string().optional(),
    estimatedValue: z.string().optional(),
    sessionDate: z.string().optional(),
    uf: z.string().optional(),
    city: z.string().optional(),
  }).optional(),
});

export async function POST(request: Request) {
  try {
    await requireCurrentUserForApi(request);

    const apiKey = await resolveAiLabApiKey({ serverApiKey: aiLabConfig.apiKey() });
    if (!apiKey) {
      return NextResponse.json({ error: "AI Lab não configurado." }, { status: 503 });
    }

    const body = await request.json();
    const { message, opportunityContext } = requestSchema.parse(body);

    // Montar contexto da oportunidade
    const contextLines: string[] = [];
    if (opportunityContext) {
      contextLines.push("DADOS DA OPORTUNIDADE:");
      if (opportunityContext.agency) contextLines.push(`- Órgão: ${opportunityContext.agency}`);
      if (opportunityContext.object) contextLines.push(`- Objeto: ${opportunityContext.object}`);
      if (opportunityContext.modality) contextLines.push(`- Modalidade: ${opportunityContext.modality}`);
      if (opportunityContext.estimatedValue) contextLines.push(`- Valor Estimado: ${opportunityContext.estimatedValue}`);
      if (opportunityContext.sessionDate) contextLines.push(`- Data da Sessão: ${opportunityContext.sessionDate}`);
      if (opportunityContext.uf) contextLines.push(`- UF: ${opportunityContext.uf}`);
      if (opportunityContext.city) contextLines.push(`- Cidade: ${opportunityContext.city}`);
      if (opportunityContext.controlNumber) contextLines.push(`- Nº PNCP: ${opportunityContext.controlNumber}`);
    }

    const systemPrompt = `Você é um assistente especializado em licitações públicas brasileiras. 
Sua função é ajudar empresas a decidir se devem ou não participar de licitações.
Responda de forma clara, direta e útil.
Use formatação Markdown quando apropriado.
Liste pontos importantes em bullet points.
Incluawarnings sobre riscos quando relevante.`;

    const fullMessage = contextLines.length > 0
      ? `${contextLines.join('\n')}\n\nPERGUNTA DO USUÁRIO: ${message}`
      : message;

    const chatResponse = await fetch(`${aiLabConfig.baseUrl()}/api/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify({
        message: fullMessage,
        systemPrompt,
        context: {
          sourceApp: "licitacheck",
          currentRoute: "/radar",
          currentPageType: "opportunity_details",
        },
        analysisMode: "quick",
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!chatResponse.ok) {
      routeLogger.warn("AI Lab chat failed for radar chat.", {
        status: chatResponse.status,
      });
      return NextResponse.json({ error: "AI Lab indisponível." }, { status: 502 });
    }

    const chatData = await chatResponse.json();
    const reply = chatData.reply ?? chatData.message ?? chatData.content ?? "";

    if (!reply) {
      return NextResponse.json({ error: "Resposta vazia." }, { status: 500 });
    }

    return NextResponse.json({ reply });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Dados inválidos.", details: error.issues }, { status: 400 });
    }
    routeLogger.error("Radar chat failed.", { error: String(error) });
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
