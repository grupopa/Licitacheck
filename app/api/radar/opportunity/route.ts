import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { isAppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { getRadarOpportunityByControl } from "@/server/services/radar/radar-opportunity-service";

const radarOpportunityDetailQuerySchema = z.object({
  numeroControlePncp: z
    .string()
    .trim()
    .min(8, "Informe um numero de controle PNCP valido.")
    .max(80)
});

export async function GET(request: Request) {
  try {
    await requireCurrentUserForApi(request);

    const { searchParams } = new URL(request.url);
    const payload = radarOpportunityDetailQuerySchema.parse({
      numeroControlePncp: searchParams.get("numeroControlePncp") ?? ""
    });

    const result = await getRadarOpportunityByControl(payload.numeroControlePncp);
    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "private, max-age=120, stale-while-revalidate=300"
      }
    });
  } catch (error) {
    if (isAppError(error)) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code
        },
        {
          status: error.statusCode
        }
      );
    }

    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunity",
      fallbackMessage: "Falha ao carregar detalhe da oportunidade no Radar."
    });
  }
}
