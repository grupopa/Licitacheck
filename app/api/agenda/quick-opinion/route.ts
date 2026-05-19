import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { serverEnv } from "@/server/config/env";
import { getRuntimeAiProvider } from "@/server/services/ai/ai-provider-config";
import { generateOpenAiChatCompletion } from "@/server/services/ai/openai-client";
import { generateGroqChatCompletion } from "@/server/services/ai/groq-client";

const requestSchema = z.object({
  title: z.string().trim().min(3).max(300),
  agency: z.string().trim().max(200).nullish(),
  modality: z.string().trim().max(100).nullish(),
  estimatedValue: z.number().nullish(),
  location: z.string().trim().max(100).nullish()
});

const SYSTEM_PROMPT = `Você é um analista sênior de licitações públicas brasileiras.
Analise os dados de uma licitação e dê uma opinião direta: vale a pena participar?

Responda SEMPRE neste formato JSON exato:
{
  "verdict": "PARTICIPAR" | "PARTICIPAR COM ATENÇÃO" | "NÃO PARTICIPAR",
  "reasoning": "<frase curta e direta, máximo 2 linhas, explicando o principal motivo>"
}

Baseie-se em: objeto, órgão, modalidade, valor estimado e localização.
Seja direto, comercial e objetivo. Não use frases genéricas.`;

function buildPrompt(data: z.infer<typeof requestSchema>) {
  const value = data.estimatedValue != null
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 }).format(data.estimatedValue)
    : "Não informado";

  return [
    `Objeto: ${data.title}`,
    `Órgão: ${data.agency ?? "Não informado"}`,
    `Modalidade: ${data.modality ?? "Não informada"}`,
    `Valor estimado: ${value}`,
    `Local: ${data.location ?? "Não informado"}`
  ].join("\n");
}

async function callAi(system: string, prompt: string): Promise<string> {
  const provider = await getRuntimeAiProvider();

  if (provider === "groq" && serverEnv.groqApiKey) {
    const result = await generateGroqChatCompletion({
      baseUrl: serverEnv.GROQ_BASE_URL,
      apiKey: serverEnv.groqApiKey,
      model: serverEnv.GROQ_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt }
      ],
      timeoutMs: 15_000,
      maxTokens: 200
    });
    return result.content;
  }

  if (serverEnv.openaiApiKey) {
    const result = await generateOpenAiChatCompletion({
      baseUrl: serverEnv.OPENAI_BASE_URL,
      apiKey: serverEnv.openaiApiKey,
      model: serverEnv.OPENAI_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt }
      ],
      timeoutMs: 15_000,
      maxTokens: 200
    });
    return result.content;
  }

  throw new Error("Nenhum provedor de IA configurado.");
}

function extractJson(content: string): { verdict: string; reasoning: string } | null {
  try {
    const start = content.indexOf("{");
    const end = content.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(content.slice(start, end + 1)) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      "verdict" in parsed &&
      "reasoning" in parsed &&
      typeof (parsed as Record<string, unknown>).verdict === "string" &&
      typeof (parsed as Record<string, unknown>).reasoning === "string"
    ) {
      return {
        verdict: String((parsed as Record<string, unknown>).verdict),
        reasoning: String((parsed as Record<string, unknown>).reasoning)
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    await requireCurrentUserForApi(request);

    const body = requestSchema.parse(await request.json());
    const prompt = buildPrompt(body);
    const raw = await callAi(SYSTEM_PROMPT, prompt);
    const parsed = extractJson(raw);

    if (!parsed) {
      return NextResponse.json(
        { error: "A IA não retornou uma resposta estruturada. Tente novamente." },
        { status: 502 }
      );
    }

    return NextResponse.json(parsed, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/agenda/quick-opinion",
      fallbackMessage: "Não foi possível obter a opinião da IA no momento."
    });
  }
}
