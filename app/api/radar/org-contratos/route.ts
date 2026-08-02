/**
 * GET /api/radar/org-contratos?cnpj=XXX&pagina=1
 *
 * Contratos históricos de um órgão via AI Lab (SIASG).
 * Cache: 1h no AI Lab.
 */

import { NextRequest, NextResponse } from "next/server";
import { getOrgaoContratos } from "@/server/infra/clients/ai-lab";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "org-contratos" });

export async function GET(request: NextRequest) {
  await requireCurrentUserForApi(request);

  const cnpj = request.nextUrl.searchParams.get("cnpj") ?? "";
  const pagina = request.nextUrl.searchParams.get("pagina") ?? "1";
  const limpo = cnpj.replace(/\D/g, "");

  if (limpo.length !== 14) {
    return NextResponse.json(
      { error: "CNPJ inválido. Use ?cnpj=00000000000000" },
      { status: 400 }
    );
  }

  const paginaNum = parseInt(pagina, 10);
  if (isNaN(paginaNum) || paginaNum < 1) {
    return NextResponse.json(
      { error: "Página inválida. Use ?pagina=1 (inteiro positivo)." },
      { status: 400 }
    );
  }

  try {
    const contratos = await getOrgaoContratos(limpo, paginaNum);
    return NextResponse.json(contratos);
  } catch (error) {
    routeLogger.error("Erro ao buscar contratos do órgão", { error });
    return handleApiRouteError({
      error,
      route: "org-contratos",
      fallbackMessage: "Erro ao buscar contratos do órgão.",
      context: { cnpj: limpo },
    });
  }
}
