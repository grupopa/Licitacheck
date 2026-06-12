import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import {
  chat,
  isCapabilityEnabled,
  isEnabled,
  resolveAiLabApiKey,
  type ChatInput,
} from "@/server/integrations/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/ai-lab/chat",
});

const chatBodySchema = z.object({
  message: z.string().min(1, "Campo 'message' é obrigatório."),
  pageType: z.string().min(1, "Campo 'pageType' é obrigatório."),
  analysisMode: z.enum(["quick", "deep"]).optional().default("quick"),
  quickActionId: z.string().optional(),
  context: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab está desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    if (!isCapabilityEnabled("chat")) {
      return NextResponse.json(
        { error: "Capacidade de chat não está habilitada.", code: "CHAT_DISABLED" },
        { status: 503 }
      );
    }

    const body = await request.json();
    const parsed = chatBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Campos obrigatórios: message, pageType.",
          code: "VALIDATION_ERROR",
        },
        { status: 400 }
      );
    }

    const input: ChatInput = {
      message: parsed.data.message,
      pageType: parsed.data.pageType,
      analysisMode: parsed.data.analysisMode,
      quickActionId: parsed.data.quickActionId,
      context: parsed.data.context,
    };

    routeLogger.info("Chat request received.", {
      userId: user.id,
      pageType: input.pageType,
      analysisMode: input.analysisMode,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab não configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const result = await chat(input, apiKey);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/ai-lab/chat",
      fallbackMessage: "Falha ao processar mensagem de chat.",
    });
  }
}
