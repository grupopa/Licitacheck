import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { serverEnv } from "@/server/config/env";
import { isAppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

// ---------------------------------------------------------------------------
// Envelope de resposta padrão (sucesso)
// ---------------------------------------------------------------------------

export interface ApiResponseMeta {
  timestamp: string;
  correlationId: string;
  durationMs?: number;
  cached?: boolean;
}

export interface ApiResponsePagination {
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface ApiResponse<T> {
  ok: true;
  data: T;
  meta: ApiResponseMeta;
  pagination?: ApiResponsePagination;
}

/**
 * Monta uma resposta de sucesso no envelope padrão `ApiResponse<T>`.
 *
 * Opt-in: rotas existentes que retornam outros formatos continuam funcionando.
 * Novas rotas (e migrações graduais) devem usar este helper para padronizar
 * `ok`/`data`/`meta` e propagar o correlation id ponta a ponta.
 *
 * Reaproveita o `X-Correlation-Id` recebido (ou gera um novo) e o devolve
 * tanto no corpo quanto no header da resposta.
 */
export function apiSuccess<T>(
  data: T,
  options?: {
    request?: Request;
    correlationId?: string;
    startedAt?: number;
    cached?: boolean;
    pagination?: ApiResponsePagination;
    status?: number;
  }
): NextResponse<ApiResponse<T>> {
  const correlationId =
    options?.correlationId ??
    options?.request?.headers.get("x-correlation-id") ??
    randomUUID();

  const meta: ApiResponseMeta = {
    timestamp: new Date().toISOString(),
    correlationId,
  };

  if (typeof options?.startedAt === "number") {
    meta.durationMs = Date.now() - options.startedAt;
  }
  if (typeof options?.cached === "boolean") {
    meta.cached = options.cached;
  }

  const body: ApiResponse<T> = { ok: true, data, meta };
  if (options?.pagination) {
    body.pagination = options.pagination;
  }

  return NextResponse.json(body, {
    status: options?.status ?? 200,
    headers: { "X-Correlation-Id": correlationId },
  });
}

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
        error: "Os dados enviados não passaram na validação.",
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
