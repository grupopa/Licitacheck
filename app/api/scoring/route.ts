import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { calculateScore, getCachedScore } from "@/server/services/scoring";

const querySchema = z.object({
  opportunityId: z.string().min(1),
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const parsed = querySchema.parse({
      opportunityId: searchParams.get("opportunityId"),
    });

    const cached = await getCachedScore(parsed.opportunityId, user.id);
    if (cached) {
      return NextResponse.json({ ok: true, score: cached, cached: true });
    }

    const score = await calculateScore(parsed.opportunityId, user.id);
    return NextResponse.json({ ok: true, score, cached: false });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/scoring",
      fallbackMessage: "Falha ao calcular score.",
    });
  }
}
