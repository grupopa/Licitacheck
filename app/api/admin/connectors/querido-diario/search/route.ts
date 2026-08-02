import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  searchQueridoDiario,
  getQueridoDiarioConnectorHealth,
  checkQueridoDiarioHealth,
  type QueridoDiarioSearchParams
} from "@/server/services/radar/querido-diario-connector";

const routeLogger = logger.child({ scope: "querido-diario-admin" });

const searchSchema = z.object({
  q: z.string().trim().min(3).max(200),
  state: z.string().trim().max(2).optional(),
  city: z.string().trim().max(100).optional(),
  startDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  territoryIds: z.string().trim().optional(),
  forceTest: z.coerce.boolean().default(false)
});

export async function GET(request: NextRequest) {
  const route = "GET /api/admin/connectors/querido-diario/search";

  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const params = searchSchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries())
    );

    const health = getQueridoDiarioConnectorHealth();
    const healthCheck = await checkQueridoDiarioHealth();

    if (!health.enabled && !params.forceTest) {
      return NextResponse.json({
        ok: true,
        connectorHealth: health,
        message: "Querido Diário está desabilitado. Use forceTest=true para testar mesmo assim.",
        searchParams: params
      }, { status: 200 });
    }

    const territoryIds = params.territoryIds
      ? params.territoryIds.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;

    const searchParams: QueridoDiarioSearchParams = {
      query: params.q,
      state: params.state,
      city: params.city,
      territoryIds,
      startDate: params.startDate,
      endDate: params.endDate,
      limit: params.limit
    };

    routeLogger.info("Querido Diario admin search started.", {
      ...searchParams,
      forceTest: params.forceTest
    });

    const result = await searchQueridoDiario(searchParams);

    routeLogger.info("Querido Diario admin search completed.", {
      totalFound: result.totalFound,
      byType: result.byType,
      executionMs: result.executionMs
    });

    return NextResponse.json({
      ok: true,
      connectorHealth: health,
      apiHealth: healthCheck,
      result
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route,
      fallbackMessage: "Falha ao buscar no Querido Diario."
    });
  }
}
