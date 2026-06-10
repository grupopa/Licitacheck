import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import {
  search,
  isCapabilityEnabled,
  isEnabled,
  resolveAiLabApiKey,
  type SearchInput,
} from "@/server/integrations/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/ai-lab/search",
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

    if (!isCapabilityEnabled("search")) {
      return NextResponse.json(
        { error: "Capacidade de busca nao esta habilitada.", code: "SEARCH_DISABLED" },
        { status: 503 }
      );
    }

    const body = (await request.json()) as Partial<SearchInput>;

    if (!body.query) {
      return NextResponse.json(
        {
          error: "Campo obrigatorio: query.",
          code: "VALIDATION_ERROR",
        },
        { status: 400 }
      );
    }

    const input: SearchInput = {
      query: body.query,
      filters: body.filters,
    };

    routeLogger.info("Knowledge search request received.", {
      userId: user.id,
      queryLength: input.query.length,
      filters: input.filters,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab nao configurada.", code: "AI_LAB_NO_API_KEY" },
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
