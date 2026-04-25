import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getPricingScenarioForItem } from "@/server/services/pricing/pricing-engine";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;
    const item = await getPricingScenarioForItem({
      userId: user.id,
      itemId: id
    });

    return NextResponse.json({
      ok: true,
      item
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/pricing/items/[id]/scenario",
      fallbackMessage: "Falha ao consultar cenário de preço."
    });
  }
}
