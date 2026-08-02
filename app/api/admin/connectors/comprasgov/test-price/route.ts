import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { serverEnv } from "@/server/config/env";
import {
  normalizeItemDescription,
  extractTokens,
  calculateSimilarity
} from "@/server/services/radar/price-intelligence-service";
import type {
  PriceIntelligenceSearchTerms,
  HistoricalPriceResult
} from "@/server/services/radar/price-intelligence-service";
import { detectOutliers } from "@/server/services/radar/price-intelligence-service";
import { findCatmatSeed } from "@/server/services/catalog/catmat-test-seeds";

const routeLogger = logger.child({ scope: "comprasgov-admin-test" });

const testSchema = z.object({
  q: z.string().trim().min(1).max(200),
  catmat: z.string().trim().max(12).optional(),
  catser: z.string().trim().max(12).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  minSimilarity: z.coerce.number().min(0).max(1).default(0.03),
  includeRejected: z.coerce.boolean().default(true),
  persist: z.coerce.boolean().default(false),
  debugCatalog: z.coerce.boolean().default(false)
});

export async function GET(request: NextRequest) {
  const route = "GET /api/admin/connectors/comprasgov/test-price";

  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const params = testSchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries())
    );

    if (!serverEnv.ENABLE_COMPRASGOV_CONNECTOR) {
      return NextResponse.json({
        ok: false,
        error: "ComprasGov connector is disabled.",
        enabled: false
      }, { status: 200 });
    }

    const startTime = Date.now();
    const normalized = normalizeItemDescription(params.q);
    const tokens = extractTokens(params.q);

    const searchTerms: PriceIntelligenceSearchTerms = {
      keywords: tokens.slice(0, 12),
      catmatCode: params.catmat,
      catserCode: params.catser
    };

    routeLogger.info("ComprasGov admin test started.", {
      query: params.q,
      normalized,
      tokens: searchTerms.keywords,
      catmat: params.catmat,
      catser: params.catser
    });

    const { ComprasGovProvider } = await import(
      "@/server/services/pricing/providers/comprasgov.provider"
    );

    const provider = new ComprasGovProvider();
    const rawResults = await provider.searchPrices(
      {
        userId: "admin-test",
        analysisId: "admin-test",
        editalItemId: "admin-test",
        query: params.q,
        normalizedDescription: normalized,
        catmat: params.catmat ?? undefined,
        catser: params.catser ?? undefined,
        extractedAttributes: {
          category: null, brand: null, model: null, processor: null,
          ram: null, storage: null, screenSize: null, voltage: null,
          capacity: null, speed: null, interface: null
        },
        bannedTerms: [],
        requiredTerms: []
      },
      { timeoutMs: 15_000 }
    );

    const accepted: HistoricalPriceResult[] = [];
    const rejected: { record: HistoricalPriceResult; reason: string }[] = [];
    const rejectionCounts: Record<string, number> = {};

    for (const ref of rawResults) {
      const meta = ref.metadata as Record<string, unknown> | undefined;
      const unitValue = ref.priceCents != null ? ref.priceCents / 100 : null;
      const description = ref.title ?? params.q;
      const similarity = calculateSimilarity(
        ref.normalizedTitle ?? ref.title ?? "",
        searchTerms.keywords.join(" ")
      );

      let reason: string | null = null;

      if (!description || description.trim().length < 5) {
        reason = "Sem descricao valida do item";
      } else if (unitValue == null || unitValue <= 0) {
        reason = "Sem valor unitario homologado valido";
      } else if (similarity < params.minSimilarity) {
        reason = `Baixa similaridade textual (${(similarity * 100).toFixed(1)}% < ${(params.minSimilarity * 100).toFixed(0)}%)`;
      }

      const record: HistoricalPriceResult = {
        source: "COMPRAS_GOV",
        sourceUrl: null,
        procurementId: (meta?.purchaseId as string) ?? null,
        pncpControlNumber: null,
        agencyName: (meta?.agency as string) ?? null,
        agencyCnpj: null,
        unitCode: null,
        unitName: null,
        city: (meta?.city as string) ?? null,
        state: (meta?.state as string) ?? null,
        modality: null,
        object: description,
        itemDescription: description,
        catmatCode: meta?.catmat ? String(meta.catmat) : null,
        catserCode: null,
        quantity: null,
        unit: null,
        estimatedUnitValue: null,
        homologatedUnitValue: unitValue,
        totalValue: null,
        supplierName: ref.seller ?? null,
        supplierCnpj: (meta?.supplierDocument as string) ?? null,
        resultDate: ref.capturedAt instanceof Date ? ref.capturedAt.toISOString() : null,
        homologationDate: ref.capturedAt instanceof Date ? ref.capturedAt.toISOString() : null,
        publicationDate: null,
        similarityScore: similarity,
        usedInCalculation: !reason,
        rejectionReason: reason
      };

      if (reason) {
        rejected.push({ record, reason });
        rejectionCounts[reason] = (rejectionCounts[reason] ?? 0) + 1;
      } else {
        accepted.push(record);
      }
    }

    const values = accepted
      .filter((r) => r.homologatedUnitValue && r.homologatedUnitValue > 0)
      .map((r) => r.homologatedUnitValue!);

    const { clean } = detectOutliers(values);
    const effectiveValues = clean.length >= 3 ? clean : values;
    const sorted = [...effectiveValues].sort((a, b) => a - b);

    const elapsed = Date.now() - startTime;

    const response = {
      ok: true,
      metrics: {
        rawRecords: rawResults.length,
        acceptedRecords: accepted.length,
        rejectedRecords: rejected.length,
        rejectionReasons: rejectionCounts,
        executionMs: elapsed
      },
      stats: accepted.length >= 3 ? {
        median: sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : null,
        min: sorted[0] ?? null,
        max: sorted[sorted.length - 1] ?? null,
        p25: sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.25)] : null,
        p75: sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.75)] : null,
        outliersRemoved: values.length - clean.length
      } : {
        warning: "Menos de 3 registros validos para calculo estatistico."
      },
      samples: {
        accepted: accepted.slice(0, 5).map((r) => ({
          description: r.itemDescription,
          agency: r.agencyName,
          state: r.state,
          city: r.city,
          unitValue: r.homologatedUnitValue,
          supplier: r.supplierName,
          sourceUrl: r.sourceUrl
        })),
        rejected: rejected.slice(0, 5).map((r) => ({
          description: r.record.itemDescription,
          reason: r.reason,
          unitValue: r.record.homologatedUnitValue
        }))
      },
      searchInput: {
        q: params.q,
        normalized,
        tokens: searchTerms.keywords,
        catmat: params.catmat,
        catser: params.catser,
        minSimilarity: params.minSimilarity
      }
    };

    if (params.debugCatalog || !params.catmat) {
      const seed = findCatmatSeed(params.q);
      const hasExplicitCode = Boolean(params.catmat || params.catser);

      let catalogConfidence: "HIGH" | "MEDIUM" | "LOW" | "NONE" = "NONE";
      if (hasExplicitCode) {
        catalogConfidence = "HIGH";
      } else if (seed && !seed.needsVerification && seed.confidence === "HIGH") {
        catalogConfidence = "HIGH";
      } else if (seed) {
        catalogConfidence = seed.confidence;
      }

      (response as any).catalogInfo = {
        catalogConfidence,
        seedMatch: seed
          ? { label: seed.label, confidence: seed.confidence, notes: seed.notes, needsVerification: seed.needsVerification }
          : null,
        recommendation: !hasExplicitCode
          ? catalogConfidence === "HIGH"
            ? "CATMAT/CATSER confiavel. Use este codigo para buscas de preco."
            : catalogConfidence === "MEDIUM" || catalogConfidence === "LOW"
              ? "CATMAT/CATSER com confianca baixa/media. Use como referencia, nao como valor primario."
              : "Nenhum CATMAT/CATSER confiavel encontrado. Apenas busca textual foi utilizada."
          : "CATMAT/CATSER informado manualmente. Confianca: ALTA."
      };
    }

    routeLogger.info("ComprasGov admin test completed.", {
      ...response.metrics,
      query: params.q
    });

    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route,
      fallbackMessage: "Falha ao testar conector ComprasGov."
    });
  }
}
