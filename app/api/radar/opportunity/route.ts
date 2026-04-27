import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logSlowApiRoute } from "@/server/http/timing";
import {
  getRadarOpportunityByControl,
  resolveRadarAnalysisStatesForControls
} from "@/server/services/radar/radar-opportunity-service";

const radarOpportunityDetailQuerySchema = z.object({
  numeroControlePncp: z
    .string()
    .trim()
    .min(8, "Informe um numero de controle PNCP valido.")
    .max(80)
});

export async function GET(request: Request) {
  const startedAt = Date.now();
  try {
    const user = await requireCurrentUserForApi(request);

    const { searchParams } = new URL(request.url);
    const payload = radarOpportunityDetailQuerySchema.parse({
      numeroControlePncp: searchParams.get("numeroControlePncp") ?? ""
    });

    const result = await getRadarOpportunityByControl(payload.numeroControlePncp);
    const analysisStates = await resolveRadarAnalysisStatesForControls({
      userId: user.id,
      numeroControlePncp: [payload.numeroControlePncp]
    });
    const analysisState = analysisStates[payload.numeroControlePncp];

    logSlowApiRoute("GET /api/radar/opportunity", startedAt, {
      numeroControlePncp: payload.numeroControlePncp
    });

    return NextResponse.json({
      ...result,
      analysisStatus: analysisState?.status ?? "NOT_ANALYZED",
      analysisId: analysisState?.analysisId ?? null
    }, {
      headers: {
        "Cache-Control": "private, max-age=120, stale-while-revalidate=300"
      }
    });
  } catch (error) {
    logSlowApiRoute("GET /api/radar/opportunity", startedAt, { failed: true });
    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunity",
      fallbackMessage: "Falha ao carregar detalhe da licitacao no Radar."
    });
  }
}
