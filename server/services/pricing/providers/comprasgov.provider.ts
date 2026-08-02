import { fetchJson } from "@/server/infra/providers/shared/http-client";
import { normalizeItemDescription } from "@/server/services/pricing/normalization";
import type {
  PricingProvider,
  PricingProviderSearchInput,
  ProviderPriceReference,
  ProviderSearchContext
} from "@/server/services/pricing/types";

type GenericApiResponse<T> = {
  resultado?: unknown;
};

type MaterialCatalogRow = {
  codigoItem?: number;
  descricaoItem?: string | null;
};

type PricePracticedRow = {
  codigoItemCatalogo?: number | null;
  descricaoItem?: string | null;
  descricaoDetalhadaItem?: string | null;
  objetoCompra?: string | null;
  precoUnitario?: number | string | null;
  nomeFornecedor?: string | null;
  niFornecedor?: string | null;
  nomeOrgao?: string | null;
  estado?: string | null;
  municipio?: string | null;
  dataCompra?: string | null;
  idCompra?: string | null;
};

function parseRows<T>(payload: unknown) {
  if (Array.isArray(payload)) {
    return payload as T[];
  }

  if (payload && typeof payload === "object" && Array.isArray((payload as { resultado?: unknown }).resultado)) {
    return (payload as { resultado: T[] }).resultado;
  }

  return [] as T[];
}

function parseNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value
    .replace(/[Rr]\$/g, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .replace(/[^0-9.-]/g, "");

  if (!cleaned) {
    return null;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatDateParam(value: Date) {
  return value.toISOString().slice(0, 10);
}

async function fetchComprasGovList<T>(path: string, params: URLSearchParams, timeoutMs: number) {
  const url = `https://dadosabertos.compras.gov.br${path}?${params.toString()}`;
  return fetchJson<GenericApiResponse<T>>(url, {
    provider: "comprasgov-pricing",
    timeoutMs
  }).catch(() => ({ resultado: [] }));
}

async function resolveCatalogItemCode(input: PricingProviderSearchInput, timeoutMs: number) {
  if (input.catmat && /^\d+$/.test(input.catmat)) {
    return Number(input.catmat);
  }

  const params = new URLSearchParams({
    pagina: "1",
    tamanhoPagina: "10",
    termo: input.query.slice(0, 120)
  });
  const response = await fetchComprasGovList<MaterialCatalogRow>(
    "/modulo-material/4_consultarItemMaterial",
    params,
    timeoutMs
  );
  const rows = parseRows<MaterialCatalogRow>(response);
  const normalizedNeedle = normalizeItemDescription(input.query);

  if (!normalizedNeedle || normalizedNeedle.length < 3) {
    return null;
  }

  const needleTokens = new Set(normalizedNeedle.split(/\s+/).filter((t: string) => t.length >= 2));

  const scored = rows
    .map((row) => {
      const desc = normalizeItemDescription(row.descricaoItem ?? "");
      if (!desc) return { code: row.codigoItem ?? null, description: row.descricaoItem ?? "", score: 0 };

      const descTokens = new Set(desc.split(/\s+/));
      if (descTokens.size === 0) return { code: row.codigoItem ?? null, description: row.descricaoItem ?? "", score: 0 };

      let score = 0;

      if (desc === normalizedNeedle) {
        score = 100;
      } else if (desc.includes(normalizedNeedle)) {
        score = 70;
      } else {
        const intersection = [...needleTokens].filter((t) => descTokens.has(t));
        const union = new Set([...needleTokens, ...descTokens]);
        score = union.size > 0
          ? Math.round((intersection.length / union.size) * 60)
          : 0;
      }

      return { code: row.codigoItem ?? null, description: row.descricaoItem ?? "", score };
    })
    .filter((item) => item.score >= 30)
    .sort((left, right) => right.score - left.score);

  const best = scored[0];

  return typeof best?.code === "number" ? best.code : null;
}

export class ComprasGovProvider implements PricingProvider {
  readonly sourceGroup = "COMPRASGOV" as const;

  async searchPrices(
    input: PricingProviderSearchInput,
    context: ProviderSearchContext
  ): Promise<ProviderPriceReference[]> {
    const itemCode = await resolveCatalogItemCode(input, context.timeoutMs);
    if (!itemCode) {
      return [];
    }

    const endDate = new Date();
    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - 720);

    const params = new URLSearchParams({
      pagina: "1",
      tamanhoPagina: "20",
      codigoItemCatalogo: String(itemCode),
      dataCompraInicio: formatDateParam(startDate),
      dataCompraFim: formatDateParam(endDate),
      dataResultado: "true"
    });

    const response = await fetchComprasGovList<PricePracticedRow>(
      "/modulo-pesquisa-preco/1_consultarMaterial",
      params,
      context.timeoutMs
    );

    const results: ProviderPriceReference[] = [];

    for (const row of parseRows<PricePracticedRow>(response)) {
      const price = parseNumber(row.precoUnitario);
      if (price == null || price <= 0) {
        continue;
      }

      results.push({
        sourceGroup: this.sourceGroup,
        sourceType: "COMPRASGOV_PESQUISA_PRECOS",
        title:
          row.descricaoDetalhadaItem?.trim() ||
          row.descricaoItem?.trim() ||
          row.objetoCompra?.trim() ||
          input.query,
        normalizedTitle: normalizeItemDescription(
          row.descricaoDetalhadaItem ?? row.descricaoItem ?? row.objetoCompra ?? input.query
        ),
        priceCents: Math.round(price * 100),
        seller: row.nomeFornecedor?.trim() || row.nomeOrgao?.trim() || null,
        url: null,
        confidence: 0.72,
        capturedAt: row.dataCompra ? new Date(row.dataCompra) : new Date(),
        metadata: {
          itemCode,
          agency: row.nomeOrgao ?? null,
          state: row.estado ?? null,
          city: row.municipio ?? null,
          supplierDocument: row.niFornecedor ?? null,
          purchaseId: row.idCompra ?? null,
          catmat: itemCode
        },
        rawPayload: row
      });
    }

    return results;
  }
}
