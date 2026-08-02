import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import {
  getRadarOpportunityIndexStatus,
  isRadarIndexSyncInFlight
} from "@/server/services/radar/radar-opportunity-service";
import {
  searchRadarItemsByCatalogCode,
  searchRadarItemsByKeywords
} from "@/server/services/radar/radar-item-search";

type HealthCheckComponent = {
  status: "OK" | "WARNING" | "FAIL";
  detail: string;
  lastCheckedAt: string;
};

type FieldCompleteness = {
  field: string;
  pctWithValue: number;
  total: number;
  status: "OK" | "WARNING" | "FAIL";
};

type RadarHealthReport = {
  overall: "OK" | "WARNING" | "FAIL";
  checkedAt: string;
  components: Record<string, HealthCheckComponent>;
  fieldCompleteness?: FieldCompleteness[];
  suggestions: string[];
};

// ── helpers ─────────────────────────────────────────────────────────────

function pct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

async function countWhere(
  where: Prisma.RadarOpportunityIndexWhereInput
): Promise<number> {
  return prisma.radarOpportunityIndex.count({ where }).catch(() => 0);
}

// ── handler ─────────────────────────────────────────────────────────────

export async function GET(request: Request) {
  try {
    const user = await requireFastCurrentUserForApi(request);
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito a administradores." },
        { status: 403 }
      );
    }

    const now = new Date();
    const checkedAt = now.toISOString();
    const suggestions: string[] = [];

    // 1. Index health
    const indexStatus = await getRadarOpportunityIndexStatus();
    const indexSyncInFlight = isRadarIndexSyncInFlight();

    // 2. Item coverage
    const [itemOppCount, totalIndexCount] = await Promise.all([
      prisma.radarOpportunityItem
        .findMany({
          select: { opportunityId: true },
          distinct: ["opportunityId"],
        })
        .then((rows) => rows.length)
        .catch(() => null),
      prisma.radarOpportunityIndex.count().catch(() => null),
    ]);

    // 3. Field completeness — opportunities with critical fields filled
    const [
      withObject,
      withModality,
      withProposalEnd,
      withFiles,
      withValue,
    ] = await Promise.all([
      countWhere({ objetoCompra: { not: null } }),
      countWhere({ modalidadeNome: { not: null } }),
      countWhere({ dataEncerramentoProposta: { not: null } }),
      countWhere({ editalAvailable: true }),
      countWhere({ valorTotalEstimado: { not: null } }),
    ]);

    const total = totalIndexCount ?? 0;
    const fieldCompleteness: FieldCompleteness[] = total > 0
      ? [
          { field: "objeto", total, pctWithValue: pct(withObject, total), status: pct(withObject, total) >= 90 ? "OK" : pct(withObject, total) >= 70 ? "WARNING" : "FAIL" },
          { field: "modalidade", total, pctWithValue: pct(withModality, total), status: pct(withModality, total) >= 90 ? "OK" : pct(withModality, total) >= 70 ? "WARNING" : "FAIL" },
          { field: "dataEncerramentoProposta", total, pctWithValue: pct(withProposalEnd, total), status: pct(withProposalEnd, total) >= 80 ? "OK" : pct(withProposalEnd, total) >= 60 ? "WARNING" : "FAIL" },
          { field: "arquivos", total, pctWithValue: pct(withFiles, total), status: pct(withFiles, total) >= 70 ? "OK" : pct(withFiles, total) >= 40 ? "WARNING" : "WARNING" },
          { field: "valorEstimado", total, pctWithValue: pct(withValue, total), status: pct(withValue, total) >= 70 ? "OK" : pct(withValue, total) >= 40 ? "WARNING" : "WARNING" },
        ]
      : [];

    // 4. Recent search logs (last 24h)
    const [recentSearchCount, recentFailures] = await Promise.all([
      prisma.radarSearchLog
        .count({
          where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
        })
        .catch(() => null),
      prisma.radarSearchLog
        .count({
          where: {
            createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
            success: false,
          },
        })
        .catch(() => null),
    ]);

    // 5. Test queries — verify keyword search & catalog search work
    let testKeywordResult: { total: number; source: string } | null = null;
    let testCatalogResult: { total: number; source: string } | null = null;

    // Keyword test: simple word that should exist in many opportunities
    try {
      const kwTotal = await prisma.radarOpportunityIndex.count({
        where: {
          queryTextNormalized: { contains: "aquisicao" },
          ...(indexStatus.totalRows > 0 ? {} : { numeroControlePncp: "***" }),
        },
      });
      testKeywordResult = { total: kwTotal, source: "indice-local" };
    } catch {
      // ignore
    }

    // Catalog test: find a CATMAT code present in RadarOpportunityItem
    if ((itemOppCount ?? 0) > 0) {
      try {
        const sampleCatmat = await prisma.radarOpportunityItem.findFirst({
          where: { catmatCode: { not: null }, source: { not: "PORTAL" } },
          select: { catmatCode: true },
        });
        const code = sampleCatmat?.catmatCode;
        if (code) {
          const items = await searchRadarItemsByCatalogCode({
            catalogCode: code,
            catalogType: "CATMAT",
            somenteAbertas: true,
            selectedUfs: [],
            selectedModalityIds: [],
            daysBack: 365,
            limit: 10,
          });
          testCatalogResult = { total: items.length, source: "radar-opportunity-item" };
        } else {
          // Try PORTAL-sourced items
          const samplePortal = await prisma.radarOpportunityItem.findFirst({
            where: { catmatCode: { not: null } },
            select: { catmatCode: true },
          });
          if (samplePortal?.catmatCode) {
            const items = await searchRadarItemsByCatalogCode({
              catalogCode: samplePortal.catmatCode,
              catalogType: "CATMAT",
              somenteAbertas: true,
              selectedUfs: [],
              selectedModalityIds: [],
              daysBack: 365,
              limit: 10,
            });
            testCatalogResult = { total: items.length, source: "radar-opportunity-item" };
          }
        }
      } catch {
        // ignore
      }
    }

    // Keyword item fallback test
    let testItemKeywordResult: { total: number; source: string } | null = null;
    try {
      const itemKwTotal = await searchRadarItemsByKeywords({
        tokens: ["aquisicao"],
        somenteAbertas: true,
        selectedUfs: [],
        selectedModalityIds: [],
        daysBack: 365,
        limit: 10,
      });
      testItemKeywordResult = { total: itemKwTotal.length, source: "radar-opportunity-item" };
    } catch {
      // ignore
    }

    // ── Build components ──────────────────────────────────────────────
    const components: Record<string, HealthCheckComponent> = {};

    components.index = {
      status: total > 0
        ? indexStatus.isFresh
          ? "OK"
          : "WARNING"
        : "FAIL",
      detail: total > 0
        ? `Index com ${total} oportunidades. ` +
          (indexStatus.isFresh
            ? "Sincronização recente."
            : `Última sincronização em ${indexStatus.lastSuccessAt ?? "desconhecido"}.`) +
          (indexSyncInFlight ? " Sync em andamento." : "")
        : "Index vazio. Nenhuma sincronização concluída.",
      lastCheckedAt: checkedAt,
    };

    if (!indexStatus.isFresh && total > 0)
      suggestions.push("Index desatualizado. Execute POST /api/radar/sync.");
    if (total === 0)
      suggestions.push("Index vazio. Execute POST /api/radar/sync para popular.");

    const itemCovPct = total > 0 ? pct(itemOppCount ?? 0, total) : 0;
    components.itemCoverage = {
      status: itemCovPct >= 30 ? "OK" : itemCovPct > 0 ? "WARNING" : "WARNING",
      detail: (itemOppCount ?? 0) > 0
        ? `${itemOppCount} de ${total} oportunidades possuem itens (${itemCovPct}%).`
        : "Nenhuma oportunidade possui itens normalizados.",
      lastCheckedAt: checkedAt,
    };
    if (itemCovPct < 10)
      suggestions.push(`Baixa cobertura de itens (${itemCovPct}%). Execute enriquecimento de portais.`);

    const failRate = recentSearchCount && recentSearchCount > 0 && recentFailures !== null
      ? pct(recentFailures, recentSearchCount) : null;
    components.search = {
      status: failRate === null ? "OK"
        : recentSearchCount === 0 ? "OK"
        : failRate > 20 ? "WARNING" : "OK",
      detail: recentSearchCount !== null
        ? `${recentSearchCount} buscas nas ultimas 24h, ${recentFailures ?? 0} falhas${failRate !== null ? ` (${failRate}%)` : ""}.`
        : "Metricas de busca indisponiveis.",
      lastCheckedAt: checkedAt,
    };
    if (failRate !== null && failRate > 20)
      suggestions.push(`Alta taxa de falhas nas buscas (${failRate}%). Verifique logs.`);

    components.testKeyword = {
      status: testKeywordResult === null ? "WARNING"
        : testKeywordResult.total > 0 ? "OK" : "FAIL",
      detail: testKeywordResult
        ? `Busca teste por "aquisicao" retornou ${testKeywordResult.total} resultados (fonte: ${testKeywordResult.source}).`
        : "Busca teste por 'aquisicao' falhou ou nao retornou resultados.",
      lastCheckedAt: checkedAt,
    };
    if (testKeywordResult === null || testKeywordResult.total === 0)
      suggestions.push("Busca keyword basica falhou. Verifique o indice principal.");

    components.testItemKeyword = {
      status: testItemKeywordResult === null ? "OK"  // not critical if item table is empty
        : testItemKeywordResult.total > 0 ? "OK" : "WARNING",
      detail: testItemKeywordResult
        ? `Busca teste em itens por "aquisicao" retornou ${testItemKeywordResult.total} resultados.`
        : "Busca em itens indisponível (tabela vazia).",
      lastCheckedAt: checkedAt,
    };

    components.testCatalog = {
      status: testCatalogResult === null
        ? ((itemOppCount ?? 0) > 0 ? "WARNING" : "OK")
        : testCatalogResult.total > 0 ? "OK" : "WARNING",
      detail: testCatalogResult
        ? `Busca teste CATMAT em itens retornou ${testCatalogResult.total} resultados.`
        : (itemOppCount ?? 0) > 0
          ? "Nenhum CATMAT encontrado nos itens para teste."
          : "Tabela de itens vazia — impossivel testar busca CATMAT.",
      lastCheckedAt: checkedAt,
    };
    if ((itemOppCount ?? 0) > 0 && testCatalogResult === null)
      suggestions.push("Possui itens mas busca CATMAT de teste falhou. Verifique indices e dados.");

    // ── Field completeness integration ─────────────────────────────────
    for (const f of fieldCompleteness) {
      if (f.status === "FAIL")
        suggestions.push(`Campo "${f.field}": apenas ${f.pctWithValue}% das oportunidades preenchidas.`);
    }

    const statuses = Object.values(components).map((c) => c.status);
    const overall: RadarHealthReport["overall"] =
      statuses.includes("FAIL") ? "FAIL"
      : statuses.includes("WARNING") ? "WARNING"
      : "OK";

    return NextResponse.json(
      {
        overall,
        checkedAt,
        components,
        fieldCompleteness: fieldCompleteness.length > 0 ? fieldCompleteness : undefined,
        suggestions: [...new Set(suggestions)],
      } satisfies RadarHealthReport,
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        overall: "FAIL" as const,
        checkedAt: new Date().toISOString(),
        components: {
          error: {
            status: "FAIL" as const,
            detail: error instanceof Error ? error.message : "Erro desconhecido",
            lastCheckedAt: new Date().toISOString(),
          },
        },
        suggestions: ["Falha ao executar health check. Verifique os logs."],
      } satisfies RadarHealthReport,
      { status: 500 }
    );
  }
}
