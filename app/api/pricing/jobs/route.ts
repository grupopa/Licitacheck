import { NextResponse } from "next/server";
import { z } from "zod";

import { pricingJobCreateSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createPricingJob,
  getLatestPricingJobForAnalysis
} from "@/server/services/pricing/pricing-engine";

const querySchema = z.object({
  analysisId: z.string().trim().min(1)
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = pricingJobCreateSchema.parse(await request.json());
    const job = await createPricingJob({
      userId: user.id,
      analysisId: payload.analysisId,
      editalItemId: payload.editalItemId ?? null,
      force: payload.force
    });

    return NextResponse.json({
      ok: true,
      job
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/pricing/jobs",
      fallbackMessage: "Falha ao criar job de inteligência de preços."
    });
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const url = new URL(request.url);
    const query = querySchema.parse({
      analysisId: url.searchParams.get("analysisId") ?? ""
    });

    const job = await getLatestPricingJobForAnalysis({
      userId: user.id,
      analysisId: query.analysisId
    });

    return NextResponse.json({
      ok: true,
      job
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/pricing/jobs",
      fallbackMessage: "Falha ao consultar o último job de pricing."
    });
  }
}
