import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getPricingJobStatus } from "@/server/services/pricing/pricing-engine";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;
    const pricing = await getPricingJobStatus({
      userId: user.id,
      jobId: id
    });

    return NextResponse.json({
      ok: true,
      pricing
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/pricing/jobs/[id]",
      fallbackMessage: "Falha ao consultar o job de inteligência de preços."
    });
  }
}
