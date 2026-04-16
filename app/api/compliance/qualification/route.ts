import { NextResponse } from "next/server";

import { qualificationDocumentsQuerySchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getQualificationCenterSnapshot } from "@/server/services/compliance/qualification-center-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const payload = qualificationDocumentsQuerySchema.parse({
      analysisId: searchParams.get("analysisId") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      expiryWindow: searchParams.get("expiryWindow") ?? undefined,
      search: searchParams.get("search") ?? undefined
    });

    const snapshot = await getQualificationCenterSnapshot({
      userId: user.id,
      analysisId: payload.analysisId || undefined,
      category: payload.category,
      status: payload.status,
      expiryWindow: payload.expiryWindow,
      search: payload.search ?? undefined
    });

    return NextResponse.json(snapshot, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/compliance/qualification",
      fallbackMessage: "Falha ao carregar o centro de habilitacao."
    });
  }
}
