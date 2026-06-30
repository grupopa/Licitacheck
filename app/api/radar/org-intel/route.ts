/**
 * GET /api/radar/org-intel?cnpj=XXX
 *
 * Perfil do órgão comprador via AI Lab:
 * gastos de 3 anos, principais categorias, quantidade de contratos.
 * Cache: 6h no AI Lab.
 */

import { NextRequest, NextResponse } from "next/server";
import { getOrgaoIntelligence } from "@/server/integrations/ai-lab";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/logging/logger";

const routeLogger = logger.child({ scope: "org-intel" });

export async function GET(request: NextRequest) {
  await requireCurrentUserForApi(request);

  const cnpj = request.nextUrl.searchParams.get("cnpj") ?? "";
  const limpo = cnpj.replace(/\D/g, "");

  if (limpo.length !== 14) {
    return NextResponse.json(
      { error: "CNPJ inválido. Use ?cnpj=00000000000000" },
      { status: 400 }
    );
  }

  try {
    const perfil = await getOrgaoIntelligence(limpo);
    return NextResponse.json(perfil);
  } catch (error) {
    routeLogger.error("Erro ao buscar perfil do órgão", { error, cnpj: limpo });
    return handleApiRouteError({
      error,
      route: "org-intel",
      fallbackMessage: "Erro ao buscar perfil do órgão.",
      context: { cnpj: limpo },
    });
  }
}
