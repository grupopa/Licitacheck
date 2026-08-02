/**
 * chat.ts
 *
 * Orquestração de chat contextual via AI Lab.
 */

import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "../config";
import { aiLabRequest } from "../client";
import { adaptChatResponse } from "../adapters/chat-adapter";
import type { ChatInput, ChatOutput } from "../contracts";

const operationLogger = logger.child({ scope: "ai-lab:chat" });

/**
 * Envia mensagem para chat do AI Lab
 */
export async function runChat(
  input: ChatInput,
  apiKey: string
): Promise<ChatOutput | null> {
  if (!aiLabConfig.chatEnabled()) {
    operationLogger.info("Chat AI Lab desabilitado.");
    return null;
  }

  const startTime = Date.now();

  try {
    operationLogger.info("Enviando mensagem para chat AI Lab.", {
      pageType: input.pageType,
      analysisMode: input.analysisMode,
      messageLength: input.message.length,
    });

    const rawResponse = await aiLabRequest<{
      resposta?: string;
      answer?: string;
      confianca?: number;
      confidence?: number;
      limitacoes?: string[];
      limitations?: string[];
      fontes?: string[];
      sources?: string[];
    }>({
      method: "POST",
      path: "/api/chat",
      body: {
        message: input.message,
        quickActionId: input.quickActionId,
        analysisMode: input.analysisMode,
        context: input.context,
      },
      apiKey,
      timeoutMs: aiLabConfig.chatTimeoutMs(),
    });

    const adapted = adaptChatResponse(rawResponse);

    operationLogger.info("Chat AI Lab concluído.", {
      pageType: input.pageType,
      confidence: adapted.confidence,
      latencyMs: Date.now() - startTime,
    });

    return adapted;
  } catch (error) {
    operationLogger.error("Erro no chat via AI Lab.", {
      pageType: input.pageType,
      error,
      latencyMs: Date.now() - startTime,
    });
    return null;
  }
}
