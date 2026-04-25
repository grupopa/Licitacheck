import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { listPriceReferencesForItem } from "@/server/services/pricing/pricing-engine";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;
    const references = await listPriceReferencesForItem({
      userId: user.id,
      itemId: id
    });

    return NextResponse.json({
      ok: true,
      references
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/pricing/items/[id]/references",
      fallbackMessage: "Falha ao consultar referências de preço."
    });
  }
}
