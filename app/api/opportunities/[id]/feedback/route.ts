import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { recordTenderFeedback } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{ id: string }>;
};

const feedbackSchema = z.object({
  participated: z.boolean(),
  result: z.enum(["GANHOU", "PERDEU", "SEM_RESULTADO", "NAO_PARTICIPOU"]),
  reason: z.string().max(500).optional().nullable()
});

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const body = feedbackSchema.parse(await request.json());

    await recordTenderFeedback({
      userId: user.id,
      analysisId: id,
      participated: body.participated,
      result: body.result,
      reason: body.reason ?? null
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/opportunities/[id]/feedback",
      fallbackMessage: "Falha ao registrar o resultado da licitação.",
      context: { analysisId: id }
    });
  }
}
