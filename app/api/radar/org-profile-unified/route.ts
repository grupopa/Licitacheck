/**
 * GET /api/radar/org-profile-unified?cnpj=XXX&agencyName=YYY
 *
 * Perfil unificado do órgão a partir de múltiplas fontes:
 *  - Receitaws: dados básicos do CNPJ
 *  - PNCP: volume de editais, situações, modalidades
 *
 * Retorna dados parciais disponíveis mesmo se algumas fontes falharem.
 * NÃO REQUER AUTENTICAÇÃO - dados públicos.
 */

import { NextRequest, NextResponse } from "next/server";
import { getUnifiedOrgProfile } from "@/server/services/radar/org-profile-unified-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "org-profile-unified" });

export async function GET(request: NextRequest) {
  try {
    const cnpj = request.nextUrl.searchParams.get("cnpj") ?? "";
    const agencyName = request.nextUrl.searchParams.get("agencyName") ?? undefined;
    const limpo = cnpj.replace(/\D/g, "");

    if (limpo.length < 8) {
      return NextResponse.json(
        { error: "CNPJ inválido. Use ?cnpj=00000000" },
        { status: 400 }
      );
    }

    const profile = await getUnifiedOrgProfile(limpo, agencyName ?? null);

    // Sempre retorna o profile, mesmo que fontes tenham falhado
    return NextResponse.json({
      ok: true,
      profile,
      hasData: profile.fontes.receitaws || profile.fontes.pncp || profile.fontes.inteligencia
    });
  } catch (error) {
    routeLogger.error("Erro ao buscar perfil unificado do órgão", { error });
    return handleApiRouteError({
      error,
      route: "org-profile-unified",
      fallbackMessage: "Erro ao buscar perfil do órgão."
    });
  }
}
