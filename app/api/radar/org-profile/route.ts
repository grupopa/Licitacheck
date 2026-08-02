/**
 * GET /api/radar/org-profile?cnpj=XXX
 *
 * Perfil do órgão comprador via AI Lab (fonte estável que agrega CGU/Portal
 * da Transparência + SIASG + TCU + PNCP): gastos dos últimos 3 anos, total de
 * contratos, valor médio e principais categorias de gasto.
 *
 * Diferente de /api/radar/org-intel (que consulta o PNCP direto e fica
 * instável quando a API pública do PNCP cai), este endpoint usa a inteligência
 * agregada do AI Lab. Cache no próprio AI Lab.
 */

import { NextRequest, NextResponse } from "next/server";
import { getOrgaoIntelligence } from "@/server/infra/clients/ai-lab";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "org-profile" });

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);

    const cnpj = request.nextUrl.searchParams.get("cnpj") ?? "";
    const limpo = cnpj.replace(/\D/g, "");

    if (limpo.length !== 14) {
      return NextResponse.json(
        { error: "CNPJ inválido. Use ?cnpj=00000000000000" },
        { status: 400 }
      );
    }

    const perfil = await getOrgaoIntelligence(limpo);
    return NextResponse.json({ found: true, ...perfil });
  } catch (error) {
    routeLogger.error("Erro ao buscar perfil do órgão via AI Lab", { error });
    return handleApiRouteError({
      error,
      route: "org-profile",
      fallbackMessage: "Erro ao buscar perfil do órgão.",
    });
  }
}
