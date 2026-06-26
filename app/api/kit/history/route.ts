import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getKitHistory } from "@/server/services/kit/kit-generator";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const opportunityId = searchParams.get("opportunityId") ?? undefined;

    const history = await getKitHistory(user.id, opportunityId);

    return NextResponse.json({ ok: true, kits: history });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/kit/history",
      fallbackMessage: "Falha ao carregar histórico de kits.",
    });
  }
}
