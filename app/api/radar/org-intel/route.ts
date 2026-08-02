/**
 * GET /api/radar/org-intel?cnpj=XXX
 *
 * Perfil do órgão comprador a partir de dados REAIS e públicos do PNCP
 * (search + contratos), filtrados por CNPJ do órgão:
 *  - volume de licitações e nível de atividade
 *  - o que o órgão mais contrata (principais categorias)
 *  - efetivação real (contratos formalizados vs licitações)
 *  - valor médio contratado
 *  - score 0-10 do órgão como comprador
 *
 * Usado como fonte quando o índice local (RadarOpportunityIndex) ainda não
 * tem histórico do órgão — comum para municípios pequenos.
 */

import { NextRequest, NextResponse } from "next/server";
import { fetchAgencyPncpProfile } from "@/server/services/radar/agency-pncp-profile-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "org-intel" });

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);

    const cnpj = request.nextUrl.searchParams.get("cnpj") ?? "";
    const agencyName = request.nextUrl.searchParams.get("agencyName") ?? undefined;
    const limpo = cnpj.replace(/\D/g, "");

    if (limpo.length !== 14) {
      return NextResponse.json(
        { error: "CNPJ inválido. Use ?cnpj=00000000000000" },
        { status: 400 }
      );
    }

    const perfil = await fetchAgencyPncpProfile(limpo, agencyName);
    return NextResponse.json({ found: perfil != null, ...perfil });
  } catch (error) {
    routeLogger.error("Erro ao buscar perfil do órgão", { error });
    return handleApiRouteError({
      error,
      route: "org-intel",
      fallbackMessage: "Erro ao buscar perfil do órgão.",
    });
  }
}
