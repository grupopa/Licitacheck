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
  limit: z.coerce.number().int().min(10).max(100).default(30),
  lookbackDays: z.coerce.number().int().min(30).max(1825).default(730)
});

const COMPRAS_GOV_TIMEOUT_MS = 6_000;
const CATALOG_RESOLVE_BUDGET_MS = 12_000;
const homologatedSearchLogger = logger.child({
  scope: "homologated-search",
  provider: "dadosabertos.compras.gov.br"
});

function normalizeLooseText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const MISSPELLING_ALIASES: Record<string, string[]> = {
  tonner: ["toner"],
  toner: ["tonner"],
  cartucho: ["cartocho", "catrucho"],
  cartocho: ["cartucho"],
  catrucho: ["cartucho"],
  impressora: ["impresssora"],
  mouse: ["mousi"],
  teclado: ["telclado"],
  monitor: ["moniton"],
  cabos: ["cabo"],
  fonte: ["fontes"],
  bateria: ["baterias"],
  disco: ["discos"],
  ssd: ["ssdd"],
  memoria: ["memoria", "memmoria"],
  processador: ["procesador", "processsador"],
  placa: ["plakca"],
  camera: ["camara", "câmera"],
  lente: ["lentes"],
  fone: ["fone", "fones"],
  caixa: ["caixas"],
  led: ["leds"],
  projetor: ["projetor", "projetorre"],
  scanner: ["scaner", "escaner"],
  retroprojetor: ["retroprojetor"],
  cartao: ["cartão", "catao"],
  pendrive: ["pen drive", "pendriver"],
  adaptador: ["adaptador", "adaptater"],
  switch: ["swich", "switch"],
  roteador: ["roteador", "rotador"],
  nobreak: ["nobreak", "nobreque"],
  estabilizador: ["estabilizador", "estabilizaador"],
};

function expandWithAliases(tokens: string[]): string[] {
  const expanded = new Set<string>(tokens);
  for (const token of tokens) {
    const aliases = MISSPELLING_ALIASES[token];
    if (aliases) {
      for (const alias of aliases) {
        expanded.add(alias);
      }
    }
  }
  return [...expanded];
}

function levenshteinDistance(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      const cost = b[i - 1] === a[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }

  return matrix[b.length][a.length];
}

function isFuzzyMatch(text: string, token: string): boolean {
  if (text.includes(token)) return true;

  const maxLen = Math.max(text.length, token.length);
  const threshold = maxLen <= 4 ? 1 : maxLen <= 8 ? 2 : Math.floor(maxLen * 0.3);
  if (levenshteinDistance(text, token) <= threshold) return true;

  if (token.length >= 4 && text.length >= 4) {
    const prefix = token.slice(0, Math.min(4, Math.ceil(token.length * 0.6)));
    if (text.startsWith(prefix)) return true;
  }

  return false;
}

function scoreTextMatch(text: string, tokens: string[]) {
  if (tokens.length === 0) {
    return 0;
  }

  const expandedTokens = expandWithAliases(tokens);
  let score = 0;

  for (const token of expandedTokens) {
    if (text.includes(token)) {
      score += 1;
    } else if (isFuzzyMatch(text, token)) {
      score += 0.5;
    }
  }

  if (score > 0 && text.startsWith(tokens[0])) {
    score += 1;
  }

  return score;
}

function normalizeNullableText(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.length > 0 ? normalized : null;
}

function parseNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value
    .trim()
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

function addDays(base: Date, days: number) {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

function toUnixTime(value: string | null) {
  if (!value) {
    return 0;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

type GenericApiResponse<T> = {
  resultado?: unknown;
  totalRegistros?: number;
  totalPaginas?: number;
  paginasRestantes?: number;
};

type MaterialCatalogRow = {
  codigoItem?: number;
  descricaoItem?: string | null;
  nomeGrupo?: string | null;
  nomeClasse?: string | null;
  nomePdm?: string | null;
  statusItem?: boolean;
};

type PricePracticedRow = {
  idCompra?: string | null;
  idItemCompra?: number | string | null;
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
};

type AtaRow = {
  numeroAtaRegistroPreco?: string | null;
  numeroControlePncpAta?: string | null;
  numeroControlePncpCompra?: string | null;
  codigoItem?: number | null;
  descricaoItem?: string | null;
  nomeRazaoSocialFornecedor?: string | null;
  niFornecedor?: string | null;
  valorUnitario?: number | string | null;
  valorTotal?: number | string | null;
  nomeUnidadeGerenciadora?: string | null;
  dataVigenciaInicial?: string | null;
  dataVigenciaFinal?: string | null;
  itemExcluido?: boolean | null;
};

type CatalogMatch = {
  itemCode: number;
  description: string;
  groupName: string | null;
  className: string | null;
  pdmName: string | null;
};

type PracticedPrice = {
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

type HomologatedAta = {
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
};

type HomologatedSearchDiagnostics = {
  malformedProviderPayload: boolean;
};

async function fetchComprasGovList<T>(
  path: string,
  params: URLSearchParams
): Promise<GenericApiResponse<T>> {
  const query = params.toString();
  const url = `https://dadosabertos.compras.gov.br${path}${query ? `?${query}` : ""}`;

  try {
    return await fetchJson<GenericApiResponse<T>>(url, {
      provider: "comprasgov-open-data",
      timeoutMs: COMPRAS_GOV_TIMEOUT_MS
    });
  } catch {
    return {
      resultado: []
    };
  }
}

function summarizeUnexpectedPayload(value: unknown) {
  if (Array.isArray(value)) {
    return {
      payloadType: "array",
      length: value.length
    };
  }

  if (value === null) {
    return {
      payloadType: "null"
    };
  }

  if (typeof value === "object") {
    return {
      payloadType: "object",
      keys: Object.keys(value as Record<string, unknown>).slice(0, 10)
    };
  }

  return {
    payloadType: typeof value,
    preview: String(value).slice(0, 120)
  };
}

function extractComprasGovRows<T>(
  payload: unknown,
  context: {
    path: string;
    params: URLSearchParams;
    diagnostics?: HomologatedSearchDiagnostics;
  }
) {
  if (Array.isArray(payload)) {
    return payload as T[];
  }

  if (!payload || typeof payload !== "object") {
    if (payload == null) {
      return [];
    }

    homologatedSearchLogger.warn("Compras.gov returned an unexpected response envelope.", {
      path: context.path,
      query: context.params.toString(),
      ...summarizeUnexpectedPayload(payload)
    });
    if (context.diagnostics) {
      context.diagnostics.malformedProviderPayload = true;
    }
    return [];
  }

  const result = (payload as GenericApiResponse<T>).resultado;
  if (Array.isArray(result)) {
    return result as T[];
  }

  if (result == null) {
    return [];
  }

  homologatedSearchLogger.warn("Compras.gov returned a non-array resultado field.", {
    path: context.path,
    query: context.params.toString(),
    ...summarizeUnexpectedPayload(result)
  });
  if (context.diagnostics) {
    context.diagnostics.malformedProviderPayload = true;
  }
  return [];
}

function buildCatalogMatches(rows: MaterialCatalogRow[], query: string, maxItems: number) {
  const tokens = normalizeLooseText(query)
    .split(" ")
    .filter((token) => token.length >= 3)
    .slice(0, 8);

  const expandedTokens = expandWithAliases(tokens);

  const ranked = rows
    .map((row) => {
      const itemCode = Number(row.codigoItem);
      if (!Number.isFinite(itemCode) || itemCode <= 0) {
        return null;
      }

      const description = normalizeNullableText(row.descricaoItem);
      const groupName = normalizeNullableText(row.nomeGrupo);
      const className = normalizeNullableText(row.nomeClasse);
      const pdmName = normalizeNullableText(row.nomePdm);

      const searchable = normalizeLooseText(
        `${description ?? ""} ${groupName ?? ""} ${className ?? ""} ${pdmName ?? ""}`
      );
      const score = scoreTextMatch(searchable, expandedTokens);
      if (expandedTokens.length > 0 && score === 0) {
        return null;
      }

      return {
        itemCode,
        description: description ?? `Item ${itemCode}`,
        groupName,
        className,
        pdmName,
        score: score + (row.statusItem ? 0.25 : 0)
      };
    })
    .filter((row): row is CatalogMatch & { score: number } => Boolean(row))
    .sort((left, right) => right.score - left.score || left.itemCode - right.itemCode);

  const deduped: CatalogMatch[] = [];
  const seenCodes = new Set<number>();

  for (const row of ranked) {
    if (seenCodes.has(row.itemCode)) {
      continue;
    }
    seenCodes.add(row.itemCode);
    deduped.push({
      itemCode: row.itemCode,
      description: row.description,
      groupName: row.groupName,
      className: row.className,
      pdmName: row.pdmName
    });

    if (deduped.length >= maxItems) {
      break;
    }
  }

  return deduped;
}

function buildCatalogQueryVariants(query: string) {
  const normalized = normalizeLooseText(query);
  const tokens = normalized.split(" ").filter((token) => token.length >= 3);
  const variants = new Set<string>([query.trim()]);

  if (tokens.length > 1) {
    variants.add(tokens.slice(0, 2).join(" "));
  }

  for (const token of tokens.slice(0, 3)) {
    variants.add(token);
  }

  const expandedTokens = expandWithAliases(tokens);
  for (const token of expandedTokens.slice(0, 5)) {
    variants.add(token);
  }

  return [...variants].filter((item) => item.length > 0).slice(0, 6);
}

function isBudgetExpired(deadlineUnixMs: number) {
  return Date.now() >= deadlineUnixMs;
}

async function scanCatalogPages(
  query: string,
  variant: string,
  maxItems: number,
  maxPages: number,
  deadlineUnixMs: number,
  diagnostics: HomologatedSearchDiagnostics,
  options?: {
    disableDescriptionFilter?: boolean;
  }
) {
  const collectedRows: MaterialCatalogRow[] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    if (isBudgetExpired(deadlineUnixMs)) {
      break;
    }

    const pageParams = new URLSearchParams({
      pagina: String(page),
      tamanhoPagina: "100",
      statusItem: "true"
    });
    if (!options?.disableDescriptionFilter) {
      pageParams.set("termo", variant);
    }
    const response = await fetchComprasGovList<MaterialCatalogRow>(
      "/modulo-material/4_consultarItemMaterial",
      pageParams
    );
    const rows = extractComprasGovRows<MaterialCatalogRow>(response, {
      path: "/modulo-material/4_consultarItemMaterial",
      params: pageParams,
      diagnostics
    });
    if (rows.length === 0) {
      break;
    }

    collectedRows.push(...rows);
    const matches = buildCatalogMatches(collectedRows, query, maxItems);
    if (matches.length >= Math.min(3, maxItems)) {
      return matches;
    }
  }

  return buildCatalogMatches(collectedRows, query, maxItems);
}

async function resolveCatalogByProductQuery(
  query: string,
  maxItems: number,
  diagnostics: HomologatedSearchDiagnostics
) {
  const deadlineUnixMs = Date.now() + CATALOG_RESOLVE_BUDGET_MS;
  const variants = buildCatalogQueryVariants(query);

  for (const variant of variants) {
    if (isBudgetExpired(deadlineUnixMs)) {
      break;
    }

    const directParams = new URLSearchParams({
      pagina: "1",
      tamanhoPagina: "100",
      statusItem: "true",
      termo: variant
    });
    const direct = await fetchComprasGovList<MaterialCatalogRow>(
      "/modulo-material/4_consultarItemMaterial",
      directParams
    );
    const directMatches = buildCatalogMatches(
      extractComprasGovRows<MaterialCatalogRow>(direct, {
        path: "/modulo-material/4_consultarItemMaterial",
        params: directParams,
        diagnostics
      }),
      query,
      maxItems
    );
    if (directMatches.length > 0) {
      return directMatches;
    }

    const scannedMatches = await scanCatalogPages(
      query,
      variant,
      maxItems,
      4,
      deadlineUnixMs,
      diagnostics
    );
    if (scannedMatches.length > 0) {
      return scannedMatches;
    }
  }

  let matches: CatalogMatch[] = [];

  const digits = query.replace(/\D/g, "");
  if (matches.length === 0 && digits.length >= 5 && digits.length <= 10) {
    const exactParams = new URLSearchParams({
      pagina: "1",
      tamanhoPagina: "10",
      codigoItem: digits
    });
    const exact = await fetchComprasGovList<MaterialCatalogRow>(
      "/modulo-material/4_consultarItemMaterial",
      exactParams
    );
    matches = buildCatalogMatches(
      extractComprasGovRows<MaterialCatalogRow>(exact, {
        path: "/modulo-material/4_consultarItemMaterial",
        params: exactParams,
        diagnostics
      }),
      query,
      maxItems
    );
  }

  if (matches.length === 0 && variants.length > 0 && !isBudgetExpired(deadlineUnixMs)) {
    matches = await scanCatalogPages(
      query,
      variants[0],
      maxItems,
      6,
      deadlineUnixMs,
      diagnostics
    );
  }

  // Fallback: a API do Compras.gov tem retornado vazio em buscas parciais com descricaoItem.
  // Quando isso acontece, fazemos uma varredura curta sem filtro server-side e ranqueamos localmente.
  if (matches.length === 0 && !isBudgetExpired(deadlineUnixMs)) {
    matches = await scanCatalogPages(
      query,
      "",
      maxItems,
      2,
      deadlineUnixMs,
      diagnostics,
      {
        disableDescriptionFilter: true
      }
    );
  }

  return matches;
}

async function fetchPracticedPrices(input: {
  itemCode: number;
  limit: number;
  uf: string | null;
  startDate: string;
  endDate: string;
  diagnostics: HomologatedSearchDiagnostics;
}) {
  const params = new URLSearchParams({
    pagina: "1",
    tamanhoPagina: String(Math.max(10, Math.min(input.limit, 100))),
    codigoItemCatalogo: String(input.itemCode),
    dataCompraInicio: input.startDate,
    dataCompraFim: input.endDate,
    dataResultado: "true"
  });

  if (input.uf) {
    params.set("estado", input.uf);
  }

  const response = await fetchComprasGovList<PricePracticedRow>(
    "/modulo-pesquisa-preco/1_consultarMaterial",
    params
  );

  return extractComprasGovRows<PricePracticedRow>(response, {
    path: "/modulo-pesquisa-preco/1_consultarMaterial",
    params,
    diagnostics: input.diagnostics
  }).map((row, index) => {
    const purchaseId = normalizeNullableText(row.idCompra);
    const itemId = normalizeNullableText(String(row.idItemCompra ?? ""));

    return {
      id: `${input.itemCode}:${purchaseId ?? "sem-compra"}:${itemId ?? index}`,
      itemCode: Number.isFinite(Number(row.codigoItemCatalogo))
        ? Number(row.codigoItemCatalogo)
        : input.itemCode,
      description: normalizeNullableText(row.descricaoItem),
      detailedDescription: normalizeNullableText(row.descricaoDetalhadaItem),
      procurementObject: normalizeNullableText(row.objetoCompra),
      unitPrice: parseNumber(row.precoUnitario),
      supplierName: normalizeNullableText(row.nomeFornecedor),
      supplierDocument: normalizeNullableText(row.niFornecedor),
      agency: normalizeNullableText(row.nomeOrgao),
      state: normalizeNullableText(row.estado),
      city: normalizeNullableText(row.municipio),
      purchaseDate: normalizeNullableText(row.dataCompra),
      purchaseId
    } satisfies PracticedPrice;
  });
}

async function fetchHomologatedAtas(input: {
  itemCode: number;
  limit: number;
  startDate: string;
  endDate: string;
  diagnostics: HomologatedSearchDiagnostics;
}) {
  const params = new URLSearchParams({
    pagina: "1",
    tamanhoPagina: String(Math.max(10, Math.min(input.limit, 100))),
    codigoItem: String(input.itemCode),
    dataVigenciaInicialMin: input.startDate,
    dataVigenciaInicialMax: input.endDate
  });

  const response = await fetchComprasGovList<AtaRow>("/modulo-arp/2_consultarARPItem", params);

  return extractComprasGovRows<AtaRow>(response, {
    path: "/modulo-arp/2_consultarARPItem",
    params,
    diagnostics: input.diagnostics
  })
    .filter((row) => row.itemExcluido !== true)
    .map((row, index) => {
      const ataNumber = normalizeNullableText(row.numeroAtaRegistroPreco);
      const supplierDocument = normalizeNullableText(row.niFornecedor);

      return {
        id: `${input.itemCode}:${ataNumber ?? "sem-ata"}:${supplierDocument ?? index}`,
        ataNumber,
        ataControlNumber: normalizeNullableText(row.numeroControlePncpAta),
        purchaseControlNumber: normalizeNullableText(row.numeroControlePncpCompra),
        itemCode: Number.isFinite(Number(row.codigoItem))
          ? Number(row.codigoItem)
          : input.itemCode,
        description: normalizeNullableText(row.descricaoItem),
        supplierName: normalizeNullableText(row.nomeRazaoSocialFornecedor),
        supplierDocument,
        unitValue: parseNumber(row.valorUnitario),
        totalValue: parseNumber(row.valorTotal),
        managerUnit: normalizeNullableText(row.nomeUnidadeGerenciadora),
        startDate: normalizeNullableText(row.dataVigenciaInicial),
        endDate: normalizeNullableText(row.dataVigenciaFinal)
      } satisfies HomologatedAta;
    });
}

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const userPlanKey = normalizeAppPlanKey(user.subscription.plan.key);
    const canAccess = canAccessToolSuiteFeature(userPlanKey, "HOMOLOGATED_SEARCH");

    if (!canAccess) {
      throw new AppError({
        message:
          "Seu plano atual não inclui busca homologada. Faça upgrade para o plano Essencial ou superior.",
        code: "PLAN_FEATURE_BLOCKED",
        statusCode: 403,
        exposeMessage: true
      });
    }

    const url = new URL(request.url);
    const parsed = querySchema.parse({
      q: url.searchParams.get("q") ?? "",
      uf: url.searchParams.get("uf") ?? "",
      limit: url.searchParams.get("limit") ?? "30",
      lookbackDays: url.searchParams.get("lookbackDays") ?? "730"
    });
    const effectiveLimit = userPlanKey === "STARTER" ? Math.min(parsed.limit, 20) : parsed.limit;
    const query = parsed.q.trim();
    const effectiveUf = parsed.uf ? parsed.uf.toUpperCase() : null;

    if (!query) {
      return NextResponse.json(
        {
          ok: true,
          source: "dadosabertos.compras.gov.br",
          total: 0,
          catalogMatches: [],
          prices: [],
          homologatedAtas: [],
          stats: {
            catalogItems: 0,
            practicedPrices: 0,
            homologatedAtas: 0,
            suppliers: 0,
            averageUnitPrice: null
          },
          items: [],
          message: "Informe um produto para consultar precos praticados e atas homologadas."
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const now = new Date();
    const priceWindowStart = addDays(now, -parsed.lookbackDays);
    const lookbackDays = Math.min(parsed.lookbackDays, 365);
    const ataWindowStart = addDays(now, -365);
    const diagnostics: HomologatedSearchDiagnostics = {
      malformedProviderPayload: false
    };

    const catalogMatches = await resolveCatalogByProductQuery(query, 6, diagnostics);
    const itemCodes = catalogMatches.map((item) => item.itemCode).slice(0, 4);

    if (itemCodes.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          source: "dadosabertos.compras.gov.br",
          total: 0,
          catalogMatches: [],
          prices: [],
          homologatedAtas: [],
          stats: {
            catalogItems: 0,
            practicedPrices: 0,
            homologatedAtas: 0,
            suppliers: 0,
            averageUnitPrice: null
          },
          items: [],
          message:
            "Nao foi possivel mapear este produto para codigo de catalogo oficial. Verifique a grafia (ex.: TONER, nao TONNER), tente o codigo CATMAT, ou use um termo mais curto como 'papel A4' ou 'toner preto'."
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const [priceGroups, ataGroups] = await Promise.all([
      Promise.all(
        itemCodes.map((itemCode) =>
          fetchPracticedPrices({
            itemCode,
            limit: effectiveLimit,
            uf: effectiveUf,
            startDate: formatDateParam(addDays(now, -lookbackDays)),
            endDate: formatDateParam(now),
            diagnostics
          })
        )
      ),
      Promise.all(
        itemCodes.map((itemCode) =>
          fetchHomologatedAtas({
            itemCode,
            limit: effectiveLimit,
            startDate: formatDateParam(ataWindowStart),
            endDate: formatDateParam(now),
            diagnostics
          })
        )
      )
    ]);

    const prices = [...new Map(priceGroups.flat().map((item) => [item.id, item])).values()]
      .sort((left, right) => toUnixTime(right.purchaseDate) - toUnixTime(left.purchaseDate))
      .slice(0, effectiveLimit);

    const homologatedAtas = [...new Map(ataGroups.flat().map((item) => [item.id, item])).values()]
      .sort((left, right) => toUnixTime(right.endDate) - toUnixTime(left.endDate))
      .slice(0, effectiveLimit);

    const suppliers = new Set(
      [...prices, ...homologatedAtas]
        .map((item) =>
          normalizeNullableText(
            `${item.supplierDocument ?? ""}|${item.supplierName ?? ""}`
          )
        )
        .filter((value): value is string => Boolean(value))
    );

    const unitPrices = prices
      .map((item) => item.unitPrice)
      .filter((value): value is number => typeof value === "number" && value > 0);

    const averageUnitPrice =
      unitPrices.length > 0
        ? Number(
            (
              unitPrices.reduce((accumulator, current) => accumulator + current, 0) / unitPrices.length
            ).toFixed(2)
          )
        : null;

    const items = [
      ...prices.map((item) => ({
        numeroControlePncp: item.purchaseId ?? item.id,
        procurementNumber: item.purchaseId,
        processo: null,
        objetoCompra: item.description ?? item.procurementObject,
        agency: item.agency,
        uf: item.state,
        city: item.city,
        situacaoCompraNome: "Preco praticado",
        valorTotalEstimado: item.unitPrice,
        dataPublicacaoPncp: null,
        dataAberturaProposta: item.purchaseDate,
        dataEncerramentoProposta: item.purchaseDate,
        linkUrl: null
      })),
      ...homologatedAtas.map((item) => ({
        numeroControlePncp: item.purchaseControlNumber ?? item.ataControlNumber ?? item.id,
        procurementNumber: item.ataNumber,
        processo: item.purchaseControlNumber,
        objetoCompra: item.description,
        agency: item.managerUnit,
        uf: null,
        city: null,
        situacaoCompraNome: "Ata homologada",
        valorTotalEstimado: item.totalValue ?? item.unitValue,
        dataPublicacaoPncp: null,
        dataAberturaProposta: item.startDate,
        dataEncerramentoProposta: item.endDate,
        linkUrl: null
      }))
    ];

    return NextResponse.json(
      {
        ok: true,
        source: "dadosabertos.compras.gov.br",
        total: items.length,
        query,
        uf: effectiveUf,
        catalogMatches,
        prices,
        homologatedAtas,
        stats: {
          catalogItems: catalogMatches.length,
          practicedPrices: prices.length,
          homologatedAtas: homologatedAtas.length,
          suppliers: suppliers.size,
          averageUnitPrice
        },
        message: diagnostics.malformedProviderPayload
          ? "A base oficial respondeu com formato inesperado nesta tentativa. O evento foi registrado em log para diagnostico."
          : undefined,
        items,
        planLimited: userPlanKey === "STARTER",
        maxLimit: effectiveLimit
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/tools/homologated-processes",
      fallbackMessage: "Falha ao consultar base oficial de precos praticados e atas homologadas."
    });
  }
}
