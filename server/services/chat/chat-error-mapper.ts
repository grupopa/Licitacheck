import { NextResponse } from "next/server";

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { GeminiRequestError } from "@/server/services/ai/gemini-client";
import { GroqRequestError } from "@/server/services/ai/groq-client";
import { OpenAIRequestError } from "@/server/services/ai/openai-client";

type ChatRouteErrorInput = {
  error: unknown;
  route: string;
  fallbackMessage: string;
  context?: Record<string, unknown>;
  isAdmin?: boolean;
};

type ChatErrorPayload = {
  error: string;
  errorCode: string;
  retryable: boolean;
  hint: string;
  debug?: Record<string, unknown>;
};

function buildAdminDebugPayload(input: {
  route: string;
  context?: Record<string, unknown>;
  error: unknown;
}) {
  if (serverEnv.NODE_ENV === "production") {
    return undefined;
  }

  const normalizedError =
    input.error instanceof Error
      ? {
          name: input.error.name,
          message: input.error.message
        }
      : {
          value: String(input.error ?? "unknown")
        };

  return {
    route: input.route,
    ...input.context,
    error: normalizedError
  };
}

export function handleChatApiRouteError(input: ChatRouteErrorInput) {
  const routeLogger = logger.child({
    scope: "chat-api",
    route: input.route,
    ...input.context
  });

  if (input.error instanceof OpenAIRequestError) {
    const retryable =
      input.error.code === "OPENAI_TIMEOUT" ||
      input.error.code === "OPENAI_UNREACHABLE" ||
      input.error.code === "OPENAI_RATE_LIMIT" ||
      input.error.code === "OPENAI_INVALID_RESPONSE" ||
      (input.error.code === "OPENAI_HTTP_ERROR" &&
        (input.error.status === 429 || (input.error.status ?? 0) >= 500));
    const statusCode =
      input.error.code === "OPENAI_RATE_LIMIT"
        ? 429
        : input.error.code === "OPENAI_HTTP_ERROR"
        ? input.error.status === 429
          ? 429
          : 503
        : 503;

    routeLogger.warn("OpenAI request error in chat route.", {
      code: input.error.code,
      status: input.error.status
    });

    const payload: ChatErrorPayload = {
      error: "Assistente de IA indisponivel no momento. Tente novamente em instantes.",
      errorCode: input.error.code,
      retryable,
      hint: retryable
        ? "Tente novamente em alguns segundos."
        : "Revise configuração do provedor de IA e limite de uso."
    };

    if (input.isAdmin) {
      payload.debug = buildAdminDebugPayload({
        route: input.route,
        context: input.context,
        error: input.error
      });
    }

    return NextResponse.json(payload, {
      status: statusCode
    });
  }

  if (input.error instanceof GroqRequestError) {
    const retryable =
      input.error.code === "GROQ_TIMEOUT" ||
      input.error.code === "GROQ_UNREACHABLE" ||
      input.error.code === "GROQ_RATE_LIMIT" ||
      (input.error.code === "GROQ_HTTP_ERROR" &&
        (input.error.status === 429 || (input.error.status ?? 0) >= 500));
    const statusCode =
      input.error.code === "GROQ_RATE_LIMIT"
        ? 429
        : input.error.code === "GROQ_HTTP_ERROR"
          ? 503
          : 503;

    routeLogger.warn("Groq request error in chat route.", {
      code: input.error.code,
      status: input.error.status
    });

    const payload: ChatErrorPayload = {
      error: "Assistente de IA indisponivel no momento. Tente novamente em instantes.",
      errorCode: input.error.code,
      retryable,
      hint: retryable
        ? "Tente novamente em alguns segundos."
        : "Revise configuração do provedor de IA e limite de uso."
    };

    if (input.isAdmin) {
      payload.debug = buildAdminDebugPayload({
        route: input.route,
        context: input.context,
        error: input.error
      });
    }

    return NextResponse.json(payload, {
      status: statusCode
    });
  }

  if (input.error instanceof GeminiRequestError) {
    const retryable =
      input.error.code === "GEMINI_TIMEOUT" ||
      input.error.code === "GEMINI_UNREACHABLE" ||
      input.error.code === "GEMINI_RATE_LIMIT" ||
      (input.error.code === "GEMINI_HTTP_ERROR" &&
        (input.error.status === 429 || (input.error.status ?? 0) >= 500));
    const statusCode =
      input.error.code === "GEMINI_RATE_LIMIT"
        ? 429
        : input.error.code === "GEMINI_HTTP_ERROR"
          ? 503
          : 503;

    routeLogger.warn("Gemini request error in chat route.", {
      code: input.error.code,
      status: input.error.status
    });

    const payload: ChatErrorPayload = {
      error: "Assistente de IA indisponivel no momento. Tente novamente em instantes.",
      errorCode: input.error.code,
      retryable,
      hint: retryable
        ? "Tente novamente em alguns segundos."
        : "Revise configuração do provedor de IA e limite de uso."
    };

    if (input.isAdmin) {
      payload.debug = buildAdminDebugPayload({
        route: input.route,
        context: input.context,
        error: input.error
      });
    }

    return NextResponse.json(payload, {
      status: statusCode
    });
  }

  if (input.error instanceof AppError) {
    routeLogger[input.error.statusCode >= 500 ? "error" : "warn"]("Mapped chat AppError.", {
      code: input.error.code,
      statusCode: input.error.statusCode
    });

    const payload: ChatErrorPayload = {
      error: input.error.exposeMessage ? input.error.message : input.fallbackMessage,
      errorCode: input.error.code,
      retryable: input.error.statusCode >= 500,
      hint:
        input.error.statusCode >= 500
          ? "Tente novamente. Se persistir, acione o suporte."
          : "Revise os dados enviados e tente novamente."
    };

    if (input.isAdmin) {
      payload.debug = buildAdminDebugPayload({
        route: input.route,
        context: input.context,
        error: input.error
      });
    }

    return NextResponse.json(payload, {
      status: input.error.statusCode
    });
  }

  routeLogger.error("Unhandled chat route error.", {
    error: input.error
  });

  const payload: ChatErrorPayload = {
    error: input.fallbackMessage,
    errorCode: "CHAT_UNEXPECTED_ERROR",
    retryable: true,
    hint: "Tente novamente em instantes."
  };

  if (input.isAdmin) {
    payload.debug = buildAdminDebugPayload({
      route: input.route,
      context: input.context,
      error: input.error
    });
  }

  return NextResponse.json(payload, {
    status: 500
  });
}
