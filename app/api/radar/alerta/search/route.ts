import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  searchRadarAlerta,
  isEnabled,
  resolveAiLabApiKey,
} from "@/server/infra/clients/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "GET /api/radar/alerta/search",
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab está desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    const { searchParams } = new URL(request.url);

    const input = {
      uf: searchParams.get("uf") ?? undefined,
      palavra_chave: searchParams.get("palavra_chave") ?? undefined,
      pagina: searchParams.get("pagina") ? parseInt(searchParams.get("pagina")!) : undefined,
      licitacoesPorPagina: searchParams.get("licitacoesPorPagina")
        ? parseInt(searchParams.get("licitacoesPorPagina")!)
        : undefined,
      municipio_ibge: searchParams.get("municipio_ibge") ?? undefined,
      modalidade: searchParams.get("modalidade") ?? undefined,
    };

    routeLogger.info("Alerta search request received.", {
      userId: user.id,
      uf: input.uf,
      keyword: input.palavra_chave ? input.palavra_chave.slice(0, 30) : undefined,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab não configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const result = await searchRadarAlerta(input);

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/alerta/search",
      fallbackMessage: "Falha ao buscar licitacoes no Alerta Licitacao.",
    });
  }
}
