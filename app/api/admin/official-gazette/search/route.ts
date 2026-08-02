import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { runManualSearch } from "@/server/services/radar/official-gazette-clipping-service";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "admin-gazette-search" });

const searchSchema = z.object({
  q: z.string().trim().max(200).optional(),
  terms: z.string().trim().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  territoryIds: z.string().trim().optional(),
  publicationTypes: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  source: z.enum(["QUERIDO_DIARIO"]).default("QUERIDO_DIARIO"),
  save: z.coerce.boolean().default(false)
});

export async function GET(request: NextRequest) {
  const route = "GET /api/admin/official-gazette/search";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const rawParams = Object.fromEntries(request.nextUrl.searchParams.entries());
    const params = searchSchema.parse(rawParams);

    const terms = params.terms
      ? params.terms.split(",").map((s: string) => s.trim()).filter(Boolean)
      : params.q ? [params.q] : [];

    if (terms.length === 0) {
      return NextResponse.json({ ok: false, error: "Informe q= ou terms= para buscar." }, { status: 400 });
    }

    const territoryIds = params.territoryIds
      ? params.territoryIds.split(",").map((s: string) => s.trim()).filter(Boolean)
      : undefined;

    routeLogger.info("Manual official gazette search requested.", {
      terms,
      save: params.save,
      source: params.source
    });

    const result = await runManualSearch({
      terms,
      startDate: params.startDate,
      endDate: params.endDate,
      territoryIds,
      limit: params.limit,
      source: params.source,
      save: params.save
    });

    return NextResponse.json({
      ok: true,
      searchParams: { terms, startDate: params.startDate, endDate: params.endDate, save: params.save },
      result
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao buscar publicacoes." });
  }
}
