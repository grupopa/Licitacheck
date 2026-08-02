/**
 * GET /api/radar/prices?termo=XXX
 *
 * Preços de referência combinados TCU + SIASG via AI Lab.
 * Cache: 1h no AI Lab.
 */

import { NextRequest, NextResponse } from "next/server";
import { getIntelligencePrices } from "@/server/infra/clients/ai-lab";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "radar-prices" });

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);

    const termo = request.nextUrl.searchParams.get("termo") ?? "";

    if (termo.length < 3) {
      return NextResponse.json(
        { error: "Termo deve ter pelo menos 3 caracteres." },
        { status: 400 }
      );
    }

    const precos = await getIntelligencePrices(termo);
    return NextResponse.json(precos);
  } catch (error) {
    routeLogger.error("Erro ao buscar preços de referência", { error });
    return handleApiRouteError({
      error,
      route: "radar-prices",
      fallbackMessage: "Erro ao buscar preços de referência.",
    });
  }
}
