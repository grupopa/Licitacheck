import { NextRequest, NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import {
  extractSearchTermsFromOpportunity,
  searchHistoricalPrices
} from "@/server/services/radar/price-intelligence-service";
import { getRadarOpportunityByControl } from "@/server/services/radar/radar-detail-service";
import { parseNumeroControlePncp } from "@/server/services/radar/radar-utils";
import { fetchPncpPurchaseItems } from "@/server/services/radar/radar-detail-service";
import {
  normalizePncpItemToRadarItem,
  upsertPncpRadarOpportunityItems
} from "@/server/services/radar/opportunity-item-normalization";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "price-intelligence-route" });

export async function GET(request: NextRequest) {
  const route = "GET /api/radar/opportunity/price-intelligence";

  try {
    const user = await requireCurrentUserForApi(request);
    const numeroControlePncp = request.nextUrl.searchParams.get("numeroControlePncp") ?? "";

    if (!numeroControlePncp?.trim()) {
      return NextResponse.json(
        { error: "numeroControlePncp é obrigatório.", code: "MISSING_PARAM" },
        { status: 400 }
      );
    }

    const control = numeroControlePncp.trim();

    const opportunity = await getRadarOpportunityByControl(control);

    if (!opportunity) {
      return NextResponse.json(
        { error: "Oportunidade não encontrada.", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    // Backfill incremental: garante persistencia local dos itens PNCP para
    // acelerar proximas consultas e melhorar sinal de catalogo (CATMAT/CATSER).
    try {
      const parsedControl = parseNumeroControlePncp(control);
      if (parsedControl) {
        const pncpItems = await fetchPncpPurchaseItems(parsedControl);
        if (pncpItems.length > 0) {
          const normalized = pncpItems
            .map((raw, idx) => normalizePncpItemToRadarItem(raw, control, idx))
            .filter((item): item is NonNullable<typeof item> => item !== null);

          if (normalized.length > 0) {
            await upsertPncpRadarOpportunityItems(normalized);
          }
        }
      }
    } catch (backfillError) {
      routeLogger.warn("Price intelligence PNCP item backfill failed.", {
        control,
        error: backfillError
      });
    }

    // Read items with selected CATMAT/CATSER codes from rawMetadata
    const dbItems = await prisma.radarOpportunityItem.findMany({
      where: { opportunityId: control, source: { in: ["PORTAL", "PNCP"] } },
      select: { id: true, description: true, rawMetadata: true, catmatCode: true, catserCode: true },
    });

    const pncpEstimatedValue = (opportunity as any).valorTotalEstimado ?? (opportunity as any).pncpEstimatedValue;
    const hasEstimate = typeof pncpEstimatedValue === "number" && pncpEstimatedValue > 0;
    const status = hasEstimate ? "has_estimate" as const : "not_informed" as const;

    const searchTerms = extractSearchTermsFromOpportunity({
      objetoCompra: (opportunity as any).objetoCompra ?? null,
      modalidadeNome: (opportunity as any).modalidadeNome ?? null,
      agencyCnpj: (opportunity as any).orgaoEntidade?.cnpj ?? null,
      agencyName: (opportunity as any).orgaoEntidade?.razaoSocial ?? null,
      unitCode:
        (opportunity as any).unidadeOrgao?.codigoUnidade ??
        (opportunity as any).unidadeCodigo ??
        null,
      unitName: (opportunity as any).unidadeOrgao?.nomeUnidade ?? null,
      city: (opportunity as any).unidadeOrgao?.municipioNome ?? null,
      uf: (opportunity as any).unidadeOrgao?.ufSigla ?? null,
      items: dbItems.length > 0
        ? dbItems.map((item) => {
            const rawMeta = item.rawMetadata as Record<string, unknown> | null;
            const selectedCatmat =
              (rawMeta?.selectedCatmatCode as string | null) ??
              item.catmatCode ??
              (rawMeta?.catmatCode as string | null) ??
              null;
            const selectedCatser =
              (rawMeta?.selectedCatserCode as string | null) ??
              item.catserCode ??
              (rawMeta?.catserCode as string | null) ??
              null;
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

    result.records = result.records.map((record) => ({
      ...record,
      sourceUrl: normalizePncpHistoricalUrl(record.sourceUrl, record.pncpControlNumber)
    }));

    // Set status: "confidential" when no estimate but historical records exist
    if (!hasEstimate && result.recordCount > 0) {
      result.status = "confidential";
    } else {
      result.status = status;
    }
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

function normalizePncpHistoricalUrl(sourceUrl: string | null, pncpControlNumber: string | null) {
  const fromControl = buildPncpEditalUrlFromControl(pncpControlNumber);
  const raw = String(sourceUrl ?? "").trim();

  if (!raw) {
    return fromControl;
  }

  const withProtocol = /^https?:\/\//i.test(raw)
    ? raw
    : /^pncp\.gov\.br\//i.test(raw)
      ? `https://${raw}`
      : raw;

  const appCompras = withProtocol.match(/pncp\.gov\.br\/app\/compras\/(\d{14})\/(\d{4})\/(\d+)/i);
  if (appCompras) {
    return `https://pncp.gov.br/app/editais/${appCompras[1]}/${appCompras[2]}/${appCompras[3]}`;
  }

  const compras = withProtocol.match(/pncp\.gov\.br\/compras\/(\d{14})\/(\d{4})\/(\d+)/i);
  if (compras) {
    return `https://pncp.gov.br/app/editais/${compras[1]}/${compras[2]}/${compras[3]}`;
  }

  const comprasPath = withProtocol.match(/(?:\/app)?\/compras\/(\d{14})\/(\d{4})\/(\d+)/i);
  if (comprasPath) {
    return `https://pncp.gov.br/app/editais/${comprasPath[1]}/${comprasPath[2]}/${comprasPath[3]}`;
  }

  if (/pncp\.gov\.br\/app\/editais/i.test(withProtocol)) {
    return withProtocol;
  }

  if (withProtocol.startsWith("/")) {
    return `https://pncp.gov.br${withProtocol}`;
  }

  return withProtocol;
}

function buildPncpEditalUrlFromControl(pncpControlNumber: string | null) {
  const parsed = parseNumeroControlePncp(pncpControlNumber ?? "");
  if (!parsed) return null;

  return `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.ano}/${parsed.sequencial}`;
}
