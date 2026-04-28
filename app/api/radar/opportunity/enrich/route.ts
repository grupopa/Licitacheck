import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { enrichOpportunityFromPortals } from "@/server/services/radar/portal-enrichment-service";

export async function POST(request: Request) {
  try {
    await requireCurrentUserForApi(request);
    const body = (await request.json().catch(() => ({}))) as {
      opportunityId?: string;
      portal?: string;
    };

    if (!body.opportunityId?.trim()) {
      return NextResponse.json(
        {
          ok: false,
          error: "Informe opportunityId."
        },
        { status: 400 }
      );
    }

    const result = await enrichOpportunityFromPortals(body.opportunityId.trim(), {
      portal: body.portal
    });

    return NextResponse.json({
      ok: true,
      result
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/radar/opportunity/enrich",
      fallbackMessage: "Falha ao enriquecer oportunidade com dados do portal."
    });
  }
}
