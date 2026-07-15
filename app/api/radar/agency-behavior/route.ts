/**
 * GET /api/radar/agency-behavior?cnpj=XXX&agency=YYY
 *
 * Retorna o perfil de comportamento do órgão como COMPRADOR, calculado a
 * partir dos dados reais agregados em RadarOpportunityIndex.
 *
 * Diferente do scoring (que mede o histórico DA EMPRESA), este endpoint mede
 * o comportamento do PRÓPRIO ÓRGÃO: volume, atividade, efetivação vs.
 * frustração ("publica mas não pede") e transparência.
 */

import { NextRequest, NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import { getAgencyBehaviorProfile } from "@/server/services/radar/agency-behavior-service";
import { requireCurrentUserForApi } from "@/server/auth/session";

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);
  } catch {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const cnpj = searchParams.get("cnpj");
    const agency = searchParams.get("agency");
    const agencyNormalized = searchParams.get("agencyNormalized");
    const numeroControlePncp = searchParams.get("numeroControlePncp");

    if (!cnpj && !agencyNormalized && !numeroControlePncp) {
      return NextResponse.json(
        { error: "Informe ?cnpj=, ?agencyNormalized= ou ?numeroControlePncp=" },
        { status: 400 }
      );
    }

    const profile = await getAgencyBehaviorProfile({
      cnpj,
      agencyName: agency,
      agencyNormalized,
      numeroControlePncp
    });

    if (!profile) {
      return NextResponse.json(
        { error: "Não foi possível identificar o órgão." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, profile });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/agency-behavior",
      fallbackMessage: "Falha ao calcular perfil do órgão."
    });
  }
}
