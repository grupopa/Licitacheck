import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  syncRadarAlerta,
  isEnabled,
  resolveAiLabApiKey,
} from "@/server/infra/clients/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/radar/alerta/sync",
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

    const body = (await request.json()) as {
      uf?: string;
      palavra_chave?: string;
      municipio_ibge?: string;
      modalidade?: string;
      licitacoesPorPagina?: number;
      maxPages?: number;
    };

    routeLogger.info("Alerta sync request received.", {
      userId: user.id,
      uf: body.uf,
      keyword: body.palavra_chave ? body.palavra_chave.slice(0, 30) : undefined,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab não configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const result = await syncRadarAlerta(body);

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/radar/alerta/sync",
      fallbackMessage: "Falha ao sincronizar dados do Alerta Licitacao.",
    });
  }
}
