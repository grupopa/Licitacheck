import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { runQualificationAutoFetch } from "@/server/services/compliance/qualification-auto-fetch-service";

const autoFetchBodySchema = z.object({
  analysisId: z.string().trim().max(120).optional().or(z.literal(""))
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const parsed = autoFetchBodySchema.parse(await request.json().catch(() => ({})));
    const result = await runQualificationAutoFetch({
      userId: user.id,
      analysisId: parsed.analysisId || undefined
    });

    return NextResponse.json({
      ok: true,
      ...result
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/compliance/qualification/auto-fetch",
      fallbackMessage: "Falha ao executar busca automatica de certidoes por CNPJ."
    });
  }
}
