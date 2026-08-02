import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  search,
  isCapabilityEnabled,
  isEnabled,
  resolveAiLabApiKey,
  type SearchInput,
} from "@/server/infra/clients/ai-lab";
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from "@/server/infra/security/api-rate-limit";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/ai-lab/search",
});

const searchBodySchema = z.object({
  query: z.string().min(1, "Campo 'query' é obrigatório."),
  filters: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    // Rate limiting
    const identifier = getClientIdentifier(request, user.id);
    const rateLimit = checkRateLimit(identifier, "aiLab");
    if (!rateLimit.allowed) {
      return rateLimitResponse(rateLimit);
    }

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab está desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    if (!isCapabilityEnabled("search")) {
      return NextResponse.json(
        { error: "Capacidade de busca não está habilitada.", code: "SEARCH_DISABLED" },
        { status: 503 }
      );
    }

    const body = await request.json();
    const parsed = searchBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos.", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    const input: SearchInput = {
      query: parsed.data.query,
      filters: parsed.data.filters,
    };

    routeLogger.info("Knowledge search request received.", {
      userId: user.id,
      queryLength: input.query.length,
      filters: input.filters,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab não configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const result = await search(input, apiKey);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/ai-lab/search",
      fallbackMessage: "Falha ao buscar na base de conhecimento.",
    });
  }
}
