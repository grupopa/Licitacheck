import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUserFromRequest } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { calculateScore } from "@/server/services/scoring";

const querySchema = z.object({
  opportunityId: z.string().min(1),
});

export async function GET(request: Request) {
  try {
    const user = await getCurrentUserFromRequest(request);
    const { searchParams } = new URL(request.url);
    const parsed = querySchema.parse({
      opportunityId: searchParams.get("opportunityId"),
    });

    if (!user) {
      return NextResponse.json({
        ok: true,
        score: null,
        requiresAuth: true,
      });
    }

    // calculateScore já verifica e popula o cache internamente — não duplicar aqui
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
