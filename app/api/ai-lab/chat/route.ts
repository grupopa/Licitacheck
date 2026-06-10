import { NextResponse } from "next/server";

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

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab esta desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    if (!isCapabilityEnabled("chat")) {
      return NextResponse.json(
        { error: "Capacidade de chat nao esta habilitada.", code: "CHAT_DISABLED" },
        { status: 503 }
      );
    }

    const body = (await request.json()) as Partial<ChatInput>;

    if (!body.message || !body.pageType) {
      return NextResponse.json(
        {
          error: "Campos obrigatorios: message, pageType.",
          code: "VALIDATION_ERROR",
        },
        { status: 400 }
      );
    }

    const input: ChatInput = {
      message: body.message,
      pageType: body.pageType,
      analysisMode: body.analysisMode ?? "quick",
      quickActionId: body.quickActionId,
      context: body.context,
    };

    routeLogger.info("Chat request received.", {
      userId: user.id,
      pageType: input.pageType,
      analysisMode: input.analysisMode,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab nao configurada.", code: "AI_LAB_NO_API_KEY" },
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
