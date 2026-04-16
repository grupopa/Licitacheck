import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getBatchListCloudSessionById } from "@/src/modules/monitoring-v2/services/batchlist-cloud-session.service";
import { getComprasGovCloudSessionById } from "@/src/modules/monitoring-v2/services/comprasgov-cloud-session.service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireCurrentUserForApi(request);
    const { id } = await params;

    const status =
      getComprasGovCloudSessionById(id) ?? getBatchListCloudSessionById(id);

    if (!status) {
      return NextResponse.json({ status: "NOT_FOUND" });
    }

    return NextResponse.json({ status });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/monitoring-v2/cloud-session/[id]/status",
      fallbackMessage: "Falha ao consultar status da sessão em nuvem."
    });
  }
}
