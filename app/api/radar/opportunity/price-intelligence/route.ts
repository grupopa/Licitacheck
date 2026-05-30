import { NextRequest, NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import {
  extractSearchTermsFromOpportunity,
  searchHistoricalPrices
} from "@/server/services/radar/price-intelligence-service";
import { getRadarOpportunityByControl } from "@/server/services/radar/radar-detail-service";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

const routeLogger = logger.child({ scope: "price-intelligence-route" });

export async function GET(request: NextRequest) {
  const route = "GET /api/radar/opportunity/price-intelligence";

  try {
    const user = await requireCurrentUserForApi(request);
    const numeroControlePncp = request.nextUrl.searchParams.get("numeroControlePncp") ?? "";

    if (!numeroControlePncp?.trim()) {
      return NextResponse.json(
        { error: "numeroControlePncp e obrigatorio.", code: "MISSING_PARAM" },
        { status: 400 }
      );
    }

    const control = numeroControlePncp.trim();

    const opportunity = await getRadarOpportunityByControl(control);

    if (!opportunity) {
      return NextResponse.json(
        { error: "Oportunidade nao encontrada.", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    // Read items with selected CATMAT/CATSER codes from rawMetadata
    const dbItems = await prisma.radarOpportunityItem.findMany({
      where: { opportunityId: control, source: "PORTAL" },
      select: { id: true, description: true, rawMetadata: true },
    });

    const pncpEstimatedValue = (opportunity as any).valorTotalEstimado ?? (opportunity as any).pncpEstimatedValue;
    const hasEstimate = typeof pncpEstimatedValue === "number" && pncpEstimatedValue > 0;
    const status = hasEstimate ? "has_estimate" as const : "not_informed" as const;

    const searchTerms = extractSearchTermsFromOpportunity({
      objetoCompra: (opportunity as any).objetoCompra ?? null,
      modalidadeNome: (opportunity as any).modalidadeNome ?? null,
      agencyCnpj: (opportunity as any).orgaoEntidade?.cnpj ?? null,
      uf: (opportunity as any).unidadeOrgao?.ufSigla ?? null,
      items: dbItems.length > 0
        ? dbItems.map((item) => {
            const rawMeta = item.rawMetadata as Record<string, unknown> | null;
            const selectedCatmat = (rawMeta?.selectedCatmatCode as string | null) ?? null;
            const selectedCatser = (rawMeta?.selectedCatserCode as string | null) ?? null;
            return {
              description: item.description,
              catmatCode: selectedCatmat,
              catserCode: selectedCatser,
            };
          })
        : ((opportunity as any).items ?? []).map((item: any) => ({
            description: item.description ?? item.descricao ?? null,
            catmatCode: item.catmat ?? item.catmatCode ?? null,
            catserCode: item.catser ?? item.catserCode ?? null,
          })),
    });

    const items = (opportunity as any).items ?? [];
    const totalQuantity = items.length > 0
      ? items.reduce((sum: number, item: any) => {
          const qty = item.quantidade ?? item.quantity;
          return sum + (typeof qty === "number" && qty > 0 ? qty : 1);
        }, 0)
      : null;

    const result = await searchHistoricalPrices(searchTerms, totalQuantity);

    result.status = status;
    result.opportunityEstimatedValue = hasEstimate ? Number(pncpEstimatedValue) : null;

    routeLogger.info("Price intelligence route completed.", {
      control,
      status: result.status,
      confidence: result.confidence,
      recordCount: result.recordCount,
      hasSelectedCatmat: Boolean(searchTerms.catmatCode),
      hasSelectedCatser: Boolean(searchTerms.catserCode),
      userId: user.id
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao estimar orcamento provavel." });
  }
}
