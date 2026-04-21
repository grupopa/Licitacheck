import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { serverEnv } from "@/server/config/env";
import { isAppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";

export function handleApiRouteError(input: {
  error: unknown;
  route: string;
  fallbackMessage: string;
  context?: Record<string, unknown>;
}) {
  const routeLogger = logger.child({
    scope: "api",
    route: input.route,
    ...input.context
  });

  if (input.error instanceof ZodError) {
    routeLogger.warn("Validation error in API route.", {
      issues: input.error.flatten()
    });

    return NextResponse.json(
      {
        error: "Os dados enviados nao passaram na validacao.",
        code: "VALIDATION_ERROR",
        details:
          serverEnv.NODE_ENV === "development"
            ? input.error.flatten()
            : "Revise os campos enviados e tente novamente."
      },
      { status: 400 }
    );
  }

  if (isAppError(input.error)) {
    const level = input.error.statusCode >= 500 ? "error" : "warn";
    const details = resolveResponseDetails(input.error);

    routeLogger[level](input.error.message, {
      code: input.error.code,
      details: input.error.details,
      exception: serializeErrorForLog(input.error)
    });

    return NextResponse.json(
      {
        error: input.error.exposeMessage ? input.error.message : input.fallbackMessage,
        code: input.error.code,
        details
      },
      { status: input.error.statusCode }
    );
  }

  routeLogger.error("Unhandled API route error.", {
    exception: serializeErrorForLog(input.error),
    error: input.error
  });

  return NextResponse.json(
    {
      error: input.fallbackMessage,
      code: "INTERNAL_SERVER_ERROR",
      details:
        serverEnv.NODE_ENV === "development"
          ? getErrorMessage(input.error)
          : "Erro inesperado no backend. A equipe tecnica recebeu o stack trace completo nos logs."
    },
    { status: 500 }
  );
}

function resolveResponseDetails(error: Error & {
  statusCode: number;
  details?: unknown;
}) {
  if (serverEnv.NODE_ENV === "development") {
    return error.details ?? error.message;
  }

  if (error.statusCode >= 500) {
    return "Erro inesperado no backend. A equipe tecnica recebeu o stack trace completo nos logs.";
  }

  return typeof error.details === "string" ? error.details : error.message;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Erro inesperado sem mensagem.";
}

function serializeErrorForLog(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      cause: error.cause
    };
  }

  return error;
}
