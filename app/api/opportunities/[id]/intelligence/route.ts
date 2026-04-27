import { NextResponse } from "next/server";

import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logSlowApiRoute } from "@/server/http/timing";
import { getAnalysisDetail } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const startedAt = Date.now();
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const detail = await getAnalysisDetail(user.id, id);

    if (!detail) {
      return NextResponse.json(
        {
          error: "Oportunidade não encontrada."
        },
        {
          status: 404
        }
      );
    }

    if (detail.kind !== "OPPORTUNITY_SCOUT") {
      return NextResponse.json(
        {
          error: "Este endpoint é exclusivo para oportunidades."
        },
        {
          status: 400
        }
      );
    }

    logSlowApiRoute("GET /api/opportunities/[id]/intelligence", startedAt, { analysisId: id });

    return NextResponse.json({
      ok: true,
      analysis: serializeAnalysisDetail(detail)
    });
  } catch (error) {
    logSlowApiRoute("GET /api/opportunities/[id]/intelligence", startedAt, { analysisId: id, failed: true });
    return handleApiRouteError({
      error,
      route: "GET /api/opportunities/[id]/intelligence",
      fallbackMessage: "Falha ao carregar a inteligência da oportunidade.",
      context: {
        analysisId: id
      }
    });
  }
}
