import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  buildCopilotoContext,
  buildCopilotoSystemPrompt,
} from "@/server/services/copiloto/copiloto-service";
import { callAi, type AiUseCase } from "@/server/services/ai/gateway";
import { generateGroqChatCompletion } from "@/server/services/ai/groq-client";

const bodySchema = z.object({
  message: z.string().min(1, "Mensagem é obrigatória.").max(4000),
  pagePath: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = bodySchema.parse(await request.json());

    const context = await buildCopilotoContext({
      userId: user.id,
      pagePath: body.pagePath,
    });

    const systemPrompt = buildCopilotoSystemPrompt(context);

    const useCase: AiUseCase<{ systemPrompt: string; userMessage: string }> = {
      kind: "chat-rag",
      input: { systemPrompt, userMessage: body.message },
      tenantId: user.id,
      planTier: "STARTER",
      maxTokens: 1024,
      temperature: 0.3,
    };

    const result = await callAi(useCase, async (input, model, provider) => {
      const response = await generateGroqChatCompletion({
        baseUrl: process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1",
        apiKey: process.env.GROQ_API_KEY ?? "",
        model,
        messages: [
          { role: "system", content: input.systemPrompt },
          { role: "user", content: input.userMessage },
        ],
        timeoutMs: 15000,
        maxTokens: 1024,
        temperature: 0.3,
      });

      return {
        content: response.content,
      };
    });

    return NextResponse.json({
      ok: true,
      reply: result.content,
      context: {
        opportunities: context.opportunities,
        contracts: context.contracts,
        documents: context.documents,
        upcomingDeadlines: context.upcomingDeadlines,
      },
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/copiloto/chat",
      fallbackMessage: "Falha ao processar mensagem do copiloto.",
    });
  }
}
