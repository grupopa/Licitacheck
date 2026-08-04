import { NextResponse } from "next/server";
import { z } from "zod";

import { canAccessToolSuiteFeature, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

const querySchema = z.object({
  q: z.string().trim().max(220).optional().default(""),
  uf: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional()
    .or(z.literal("")),
  limit: z.coerce.number().int().min(10).max(100).default(30)
});

const PNCP_TIMEOUT_MS = 15_000;
const searchLogger = logger.child({ scope: "homologated-search", provider: "pncp" });

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function textMatchScore(text: string, query: string): number {
  const normalizedText = normalizeText(text);
  const normalizedQuery = normalizeText(query);
  const tokens = normalizedQuery.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0 || !normalizedText) return 0;

  let score = 0;
  for (const token of tokens) {
    if (normalizedText.includes(token)) score += 1;
  }
  if (normalizedText.includes(normalizedQuery)) score += 3;
  return score;
}

function formatDate(value: string | null) {
  if (!value) return null;
  try {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
  } catch {
    return null;
  }
}

function formatDateParam(value: Date) {
  return value.toISOString().slice(0, 10);
}

function addDays(base: Date, days: number) {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[Rr]\$/g, "").replace(/\./g, "").replace(",", ".").replace(/[^0-9.-]/g, "");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

// ── PNCP Types ───────────────────────────────────────────────────

type PncpSearchItem = {
  createdAt?: string;
  id: string;
  title?: string;
  dataPublicacaoPncp?: string;
  dataVigenciaFinal?: string;
  numero_sequencial_compra_ata?: string;
  description?: string;
  item_url?: string;
  orgao_cnpj?: string;
  orgao_nome?: string;
  numero_sequencial?: string;
  ano?: string;
  numero_controle_pncp?: string;
};

type PncpSearchResponse = {
  items: PncpSearchItem[];
  total: number;
};

type PncpProcurement = {
  orgaoEntidade?: { cnpj?: string; razaoSocial?: string };
  anoCompra?: number;
  sequencialCompra?: number;
  objetoCompra?: string;
  dataPublicacaoPncp?: string;
  dataEncerramentoProposta?: string;
};

type PncpItem = {
  numeroItem?: number;
  descricao?: string;
  valorUnitarioEstimado?: number;
  valorTotal?: number;
  quantidade?: number;
  unidadeMedida?: string;
  temResultado?: boolean;
  codigoItemCatalogo?: number | null;
};

type PncpResult = {
  nomeRazaoSocialFornecedor?: string;
  niFornecedor?: string;
  valorUnitarioHomologado?: number;
  valorTotalHomologado?: number;
  quantidadeHomologada?: number;
  dataResultado?: string;
};

// ── PNCP API calls ───────────────────────────────────────────────

async function searchPncpProcurements(query: string, limit: number): Promise<PncpSearchItem[]> {
  const params = new URLSearchParams({
    q: query,
    tipos_documento: "edital",
    pagina: "1",
    tam_pagina: String(Math.min(limit, 20))
  });

  try {
    const data = await fetchJson<PncpSearchResponse>(
      `https://pncp.gov.br/api/search/?${params.toString()}`,
      { provider: "pncp-search", timeoutMs: PNCP_TIMEOUT_MS }
    );
    return Array.isArray(data?.items) ? data.items : [];
  } catch (err) {
    searchLogger.warn("PNCP search failed", { query, error: String(err) });
    return [];
  }
}

async function fetchPncpItems(
  cnpj: string,
  ano: number | string,
  seq: number | string
): Promise<PncpItem[]> {
  const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${seq}/itens`;
  try {
    const data = await fetchJson<PncpItem[] | { data: PncpItem[] }>(
      url,
      { provider: "pncp-items", timeoutMs: PNCP_TIMEOUT_MS }
    );
    if (Array.isArray(data)) return data;
    if (data && typeof data === "object" && Array.isArray((data as { data?: unknown }).data)) {
      return (data as { data: PncpItem[] }).data;
    }
    return [];
  } catch {
    return [];
  }
}

async function fetchPncpItemResult(
  cnpj: string,
  ano: number | string,
  seq: number | string,
  itemNum: number
): Promise<PncpResult[]> {
  const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${seq}/itens/${itemNum}/resultados`;
  try {
    const data = await fetchJson<PncpResult[] | { data: PncpResult[] }>(
      url,
      { provider: "pncp-results", timeoutMs: PNCP_TIMEOUT_MS }
    );
    if (Array.isArray(data)) return data;
    if (data && typeof data === "object" && Array.isArray((data as { data?: unknown }).data)) {
      return (data as { data: PncpResult[] }).data;
    }
    return [];
  } catch {
    return [];
  }
}


async function searchPncpAtas(query: string, limit: number): Promise<PncpSearchItem[]> {
  const params = new URLSearchParams({
    q: query,
    tipos_documento: "ata",
    pagina: "1",
    tam_pagina: String(Math.min(limit, 20))
  });

  try {
    const data = await fetchJson<PncpSearchResponse>(
      `https://pncp.gov.br/api/search/?${params.toString()}`,
      { provider: "pncp-ata-search", timeoutMs: PNCP_TIMEOUT_MS }
    );
    return Array.isArray(data?.items) ? data.items : [];
  } catch (err) {
    searchLogger.warn("PNCP ata search failed", { query, error: String(err) });
    return [];
  }
}


// ── Main handler ─────────────────────────────────────────────────

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const userPlanKey = normalizeAppPlanKey(user.subscription.plan.key);
    const canAccess = canAccessToolSuiteFeature(userPlanKey, "HOMOLOGATED_SEARCH");

    if (!canAccess) {
      throw new AppError({
        message:
          "Seu plano atual nao inclui busca homologada. Faca upgrade para o plano Essencial ou superior.",
        code: "PLAN_FEATURE_BLOCKED",
        statusCode: 403,
        exposeMessage: true
      });
    }

    const url = new URL(request.url);
    const parsed = querySchema.parse({
      q: url.searchParams.get("q") ?? "",
      uf: url.searchParams.get("uf") ?? "",
      limit: url.searchParams.get("limit") ?? "30"
    });
    const effectiveLimit = userPlanKey === "STARTER" ? Math.min(parsed.limit, 20) : parsed.limit;
    const query = parsed.q.trim();
    const effectiveUf = parsed.uf ? parsed.uf.toUpperCase() : null;

    if (!query) {
      return NextResponse.json(
        {
          ok: true,
          source: "pncp",
          total: 0,
          catalogMatches: [],
          prices: [],
          homologatedAtas: [],
          stats: { catalogItems: 0, practicedPrices: 0, homologatedAtas: 0, suppliers: 0, averageUnitPrice: null },
          message: "Informe um produto para consultar precos praticados e atas homologadas."
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Step 1: Search PNCP for procurement objects matching the query
    // Run both searches in parallel
    const [searchItems, ataSearchItems] = await Promise.all([
      searchPncpProcurements(query, 15),
      searchPncpAtas(query, 10)
    ]);

    if (searchItems.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          source: "pncp",
          total: 0,
          catalogMatches: [],
          prices: [],
          homologatedAtas: [],
          stats: { catalogItems: 0, practicedPrices: 0, homologatedAtas: 0, suppliers: 0, averageUnitPrice: null },
          message: "Nenhum resultado encontrado para esta busca na base do PNCP."
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Step 2: Fetch items from each procurement and match by query
    type CollectedPrice = {
      id: string;
      itemCode: number | null;
      description: string | null;
      detailedDescription: string | null;
      procurementObject: string | null;
      unitPrice: number | null;
      supplierName: string | null;
      supplierDocument: string | null;
      agency: string | null;
      state: string | null;
      city: string | null;
      purchaseDate: string | null;
      purchaseId: string | null;
    };

    type CollectedAta = {
      id: string;
      ataNumber: string | null;
      ataControlNumber: string | null;
      purchaseControlNumber: string | null;
      itemCode: number | null;
      description: string | null;
      supplierName: string | null;
      supplierDocument: string | null;
      unitValue: number | null;
      totalValue: number | null;
      managerUnit: string | null;
      startDate: string | null;
      endDate: string | null;
      pncpUrl: string | null;
      uf: string | null;
      municipio: string | null;
      modalidade: string | null;
    };

    const allPrices: CollectedPrice[] = [];
    const allAtas: CollectedAta[] = [];
    const catalogMatches: { itemCode: number; description: string; groupName: null; className: null; pdmName: null }[] = [];
    const seenItemKeys = new Set<string>();
    let fetchedProcurements = 0;

    for (const searchItem of searchItems.slice(0, 8)) {
      if (fetchedProcurements >= 6) break;

      const cnpj = searchItem.orgao_cnpj;
      const ano = searchItem.ano;
      const seq = searchItem.numero_sequencial;
      if (!cnpj || !ano || !seq) continue;

      fetchedProcurements += 1;
      const items = await fetchPncpItems(cnpj, ano, seq);

      for (const item of items) {
        const itemDesc = item.descricao ?? "";
        const procObject = searchItem.description ?? searchItem.title ?? "";
        const combinedText = `${itemDesc} ${procObject}`;
        const matchScore = textMatchScore(combinedText, query);

        if (matchScore === 0) continue;

        const itemCode = item.codigoItemCatalogo ?? item.numeroItem ?? null;
        const itemKey = `${cnpj}-${ano}-${seq}-${item.numeroItem}`;
        if (seenItemKeys.has(itemKey)) continue;
        seenItemKeys.add(itemKey);

        if (itemCode && typeof itemCode === "number") {
          const existingCode = catalogMatches.find((m) => m.itemCode === itemCode);
          if (!existingCode) {
            catalogMatches.push({
              itemCode,
              description: itemDesc.slice(0, 120),
              groupName: null,
              className: null,
              pdmName: null
            });
          }
        }

        if (item.temResultado && item.numeroItem) {
          const results = await fetchPncpItemResult(cnpj, ano, seq, item.numeroItem);
          for (const res of results) {
            const supplierKey = `${res.niFornecedor ?? "unknown"}-${res.valorUnitarioHomologado ?? 0}`;
            const priceKey = `price-${itemKey}-${supplierKey}`;
            if (seenItemKeys.has(priceKey)) continue;
            seenItemKeys.add(priceKey);

            allPrices.push({
              id: priceKey,
              itemCode: itemCode && typeof itemCode === "number" ? itemCode : null,
              description: itemDesc.slice(0, 200),
              detailedDescription: null,
              procurementObject: procObject.slice(0, 200),
              unitPrice: parseNumber(res.valorUnitarioHomologado),
              supplierName: res.nomeRazaoSocialFornecedor ?? null,
              supplierDocument: res.niFornecedor ?? null,
              agency: searchItem.orgao_nome ?? null,
              state: null,
              city: null,
              purchaseDate: formatDate(res.dataResultado ?? null),
              purchaseId: `${cnpj ?? ""}/${ano ?? ""}/${seq ?? ""}`
            });
          }
        } else if (item.valorUnitarioEstimado) {
          const priceKey = `est-${itemKey}`;
          if (!seenItemKeys.has(priceKey)) {
            seenItemKeys.add(priceKey);
            allPrices.push({
              id: priceKey,
              itemCode: itemCode && typeof itemCode === "number" ? itemCode : null,
              description: itemDesc.slice(0, 200),
              detailedDescription: null,
              procurementObject: procObject.slice(0, 200),
              unitPrice: parseNumber(item.valorUnitarioEstimado),
              supplierName: "Valor estimado (sem resultado homologado)",
              supplierDocument: null,
              agency: searchItem.orgao_nome ?? null,
              state: null,
              city: null,
              purchaseDate: formatDate(searchItem.createdAt as string | null),
              purchaseId: `${cnpj ?? ""}/${ano ?? ""}/${seq ?? ""}`
            });
          }
        }
      }
    }


    // Step 2b: Process atas from search results
    for (const ataItem of ataSearchItems) {
      const ataCnpj = ataItem.orgao_cnpj;
      const ataAno = ataItem.ano;
      const ataSeq = ataItem.numero_sequencial ?? ataItem.numero_sequencial_compra_ata;
      const ataKey = `ata-${ataCnpj}-${ataAno}-${ataSeq}-${ataItem.id}`;

      if (seenItemKeys.has(ataKey)) continue;
      seenItemKeys.add(ataKey);

      allAtas.push({
        id: ataKey,
        ataNumber: ataItem.title ?? null,
        ataControlNumber: ataItem.numero_controle_pncp ?? null,
        purchaseControlNumber: ataItem.numero_controle_pncp ?? null,
        itemCode: null,
        description: ataItem.description?.slice(0, 200) ?? null,
        supplierName: ataItem.orgao_nome ?? null,
        supplierDocument: ataItem.orgao_cnpj ?? null,
        unitValue: parseNumber((ataItem as Record<string, unknown>).valorGlobal ?? null),
        totalValue: parseNumber((ataItem as Record<string, unknown>).valorGlobal ?? null),
        managerUnit: ataItem.orgao_nome ?? null,
        startDate: (ataItem as Record<string, unknown>).dataInicioVigencia as string ?? null,
        endDate: (ataItem as Record<string, unknown>).dataFimVigencia as string ?? null,
        pncpUrl: ataItem.item_url ? `https://pncp.gov.br/app${ataItem.item_url}` : null,
        uf: (ataItem as Record<string, unknown>).uf as string ?? null,
        municipio: (ataItem as Record<string, unknown>).municipioNome as string ?? null,
        modalidade: (ataItem as Record<string, unknown>).modalidadeLicitacaoNome as string ?? null,
      });
    }

    // Step 3: Sort and limit
    const sortedPrices = allPrices
      .filter((p) => p.unitPrice != null && p.unitPrice > 0)
      .sort((a, b) => {
        const dateA = a.purchaseDate ? Date.parse(a.purchaseDate) : 0;
        const dateB = b.purchaseDate ? Date.parse(b.purchaseDate) : 0;
        return dateB - dateA;
      })
      .slice(0, effectiveLimit);

    const uniqueSuppliers = new Set(
      [...sortedPrices, ...allAtas]
        .map((p) => `${p.supplierDocument ?? ""}|${p.supplierName ?? ""}`)
        .filter((s) => s !== "|")
    );

    const unitPrices = sortedPrices
      .map((p) => p.unitPrice)
      .filter((p): p is number => typeof p === "number" && p > 0);

    const averageUnitPrice =
      unitPrices.length > 0
        ? Number((unitPrices.reduce((a, b) => a + b, 0) / unitPrices.length).toFixed(2))
        : null;

    return NextResponse.json(
      {
        ok: true,
        source: "pncp",
        total: sortedPrices.length,
        query,
        uf: effectiveUf,
        catalogMatches,
        prices: sortedPrices,
        homologatedAtas: allAtas,
        stats: {
          catalogItems: catalogMatches.length,
          practicedPrices: sortedPrices.length,
          homologatedAtas: allAtas.length,
          suppliers: uniqueSuppliers.size,
          averageUnitPrice
        },
        message: sortedPrices.length === 0
          ? "Nenhum preco encontrado. Tente um termo mais generico."
          : undefined
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/tools/homologated-processes",
      fallbackMessage: "Falha ao consultar base oficial de precos praticados e atas homologadas."
    });
  }
}
