import { NextResponse } from "next/server";
import { ZodError } from "zod";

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
        code: "VALIDATION_ERROR"
      },
      { status: 400 }
    );
  }

  if (isAppError(input.error)) {
    const level = input.error.statusCode >= 500 ? "error" : "warn";

    routeLogger[level](input.error.message, {
      code: input.error.code,
      details: input.error.details
    });

    return NextResponse.json(
      {
        error: input.error.exposeMessage ? input.error.message : input.fallbackMessage,
        code: input.error.code
      },
      { status: input.error.statusCode }
    );
  }

  routeLogger.error("Unhandled API route error.", {
    error: input.error
  });

  return NextResponse.json(
    {
      error: input.fallbackMessage,
      code: "INTERNAL_SERVER_ERROR"
    },
    { status: 500 }
  );
}
