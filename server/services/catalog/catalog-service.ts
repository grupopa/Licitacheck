import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

const catalogLogger = logger.child({ scope: "catalog-service" });

const COMPRAS_DADOS_ABERTOS_URL =
  process.env.COMPRAS_DADOS_ABERTOS_URL ?? "https://dadosabertos.compras.gov.br";
const MATERIAL_ENDPOINT = "/modulo-material/4_consultarItemMaterial";
const SERVICE_ENDPOINT = "/modulo-servico/6_consultarItemServico";
const CATALOG_TIMEOUT_MS = 12_000;

export type CatalogType = "CATMAT" | "CATSER";

export type CatalogSuggestion = {
  type: CatalogType;
  code: number;
  description: string;
  groupCode: number | null;
  groupName: string | null;
  classCode: number | null;
  className: string | null;
  pdmCode?: number | null;
  pdmName?: string | null;
  serviceName?: string | null;
  score: number;
  equivalentTerms: string[];
};

export type CatalogSyncOptions = {
  type: CatalogType;
  page?: number;
  maxPages?: number;
  pageSize?: number;
};

type CatalogApiResponse<T> = {
  resultado?: T[];
  paginasRestantes?: number;
};

type CatalogMaterialApiItem = {
  codigoItem: number;
  codigoGrupo?: number | null;
  nomeGrupo?: string | null;
  codigoClasse?: number | null;
  nomeClasse?: string | null;
  codigoPdm?: number | null;
  nomePdm?: string | null;
  descricaoItem: string;
  statusItem?: boolean | null;
  itemSustentavel?: boolean | null;
  codigo_ncm?: string | null;
  descricao_ncm?: string | null;
  dataHoraAtualizacao?: string | null;
};

type CatalogServiceApiItem = {
  codigoServico: number;
  nomeServico: string;
  codigoSecao?: number | null;
  nomeSecao?: string | null;
  codigoDivisao?: number | null;
  nomeDivisao?: string | null;
  codigoGrupo?: number | null;
  nomeGrupo?: string | null;
  codigoClasse?: number | null;
  nomeClasse?: string | null;
  codigoSubclasse?: number | null;
  nomeSubclasse?: string | null;
  codigoCpc?: number | null;
  exclusivoCentralCompras?: boolean | null;
  statusServico?: boolean | null;
  dataHoraAtualizacao?: string | null;
};

export function normalizeCatalogText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function extractEquivalentTerms(text: string, limit = 8) {
  const stopwords = new Set([
    "com",
    "sem",
    "para",
    "por",
    "das",
    "dos",
    "uma",
    "tipo",
    "material",
    "aplicacao",
    "caracteristicas",
    "adicionais",
    "servico",
    "servicos",
  ]);

  return [...new Set(normalizeCatalogText(text).split(" "))]
    .filter((term) => term.length >= 4 && !stopwords.has(term) && !/^\d+$/.test(term))
    .slice(0, limit);
}

function rankCatalogSuggestion(input: {
  query: string;
  code: number;
  description: string;
  groupName?: string | null;
  className?: string | null;
  pdmName?: string | null;
}) {
  const normalizedQuery = normalizeCatalogText(input.query);
  const normalizedDescription = normalizeCatalogText(input.description);
  const normalizedGroup = normalizeCatalogText(input.groupName ?? "");
  const normalizedClass = normalizeCatalogText(input.className ?? "");
  const normalizedPdm = normalizeCatalogText(input.pdmName ?? "");
  let score = 0;

  if (/^\d+$/.test(normalizedQuery) && Number(normalizedQuery) === input.code) score += 100;
  if (normalizedDescription.includes(normalizedQuery)) score += 70;
  if (normalizedPdm.includes(normalizedQuery)) score += 55;
  if (normalizedClass.includes(normalizedQuery)) score += 45;
  if (normalizedGroup.includes(normalizedQuery)) score += 35;

  for (const token of normalizedQuery.split(" ").filter(Boolean)) {
    if (normalizedDescription.includes(token)) score += 8;
    if (normalizedPdm.includes(token)) score += 6;
    if (normalizedClass.includes(token)) score += 5;
    if (normalizedGroup.includes(token)) score += 4;
  }

  return score;
}

function buildCatalogUrl(type: CatalogType, params: Record<string, string | number | boolean>) {
  const endpoint = type === "CATMAT" ? MATERIAL_ENDPOINT : SERVICE_ENDPOINT;
  const url = new URL(endpoint, COMPRAS_DADOS_ABERTOS_URL);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function fetchOfficialCatalog<T>(
  type: CatalogType,
  params: Record<string, string | number | boolean>
) {
  const url = buildCatalogUrl(type, params);
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS),
      });

      if (response.ok) {
        return (await response.json()) as CatalogApiResponse<T>;
      }

      const body = await response.text().catch(() => "");
      const error = new Error(
        `Compras.gov.br catálogo ${type} falhou (${response.status}): ${body.slice(0, 240)}`
      );
      if (response.status !== 429 && response.status < 500) {
        throw error;
      }
      lastError = error;
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Compras.gov.br catálogo ${type} falhou.`);
}

function parseCatalogDate(value?: string | null) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function materialToSuggestion(item: {
  code: number;
  description: string;
  groupCode: number | null;
  groupName: string | null;
  classCode: number | null;
  className: string | null;
  pdmCode: number | null;
  pdmName: string | null;
}, query: string): CatalogSuggestion {
  return {
    type: "CATMAT",
    code: item.code,
    description: item.description,
    groupCode: item.groupCode,
    groupName: item.groupName,
    classCode: item.classCode,
    className: item.className,
    pdmCode: item.pdmCode,
    pdmName: item.pdmName,
    score: rankCatalogSuggestion({
      query,
      code: item.code,
      description: item.description,
      groupName: item.groupName,
      className: item.className,
      pdmName: item.pdmName,
    }),
    equivalentTerms: extractEquivalentTerms(`${item.description} ${item.pdmName ?? ""}`),
  };
}

function serviceToSuggestion(item: {
  code: number;
  name: string;
  groupCode: number | null;
  groupName: string | null;
  classCode: number | null;
  className: string | null;
}, query: string): CatalogSuggestion {
  return {
    type: "CATSER",
    code: item.code,
    description: item.name,
    groupCode: item.groupCode,
    groupName: item.groupName,
    classCode: item.classCode,
    className: item.className,
    serviceName: item.name,
    score: rankCatalogSuggestion({
      query,
      code: item.code,
      description: item.name,
      groupName: item.groupName,
      className: item.className,
    }),
    equivalentTerms: extractEquivalentTerms(item.name),
  };
}

function suggestionSearchText(suggestion: CatalogSuggestion) {
  return normalizeCatalogText(
    [
      suggestion.code,
      suggestion.description,
      suggestion.groupName,
      suggestion.className,
      suggestion.pdmName,
      suggestion.serviceName,
      ...suggestion.equivalentTerms,
    ]
      .filter(Boolean)
      .join(" ")
  );
}

function dedupeCatalogSuggestions(suggestions: CatalogSuggestion[]) {
  const seen = new Set<string>();

  return suggestions.filter((suggestion) => {
    const key = `${suggestion.type}:${suggestion.code}`;
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function hasCatalogQueryEvidence(suggestion: CatalogSuggestion, query: string) {
  const normalized = normalizeCatalogText(query);
  if (!normalized) return false;
  if (/^\d+$/.test(normalized)) return Number(normalized) === suggestion.code;

  const tokens = normalized.split(" ").filter((token) => token.length >= 2);
  const text = suggestionSearchText(suggestion);

  if (tokens.length <= 1) {
    const token = tokens[0] ?? normalized;
    return text.includes(token) && suggestion.score > 0;
  }

  const hits = tokens.filter((token) => text.includes(token)).length;
  const requiredHits = Math.max(2, Math.ceil(tokens.length * 0.5));
  return hits >= requiredHits;
}

async function upsertMaterial(item: CatalogMaterialApiItem) {
  const normalizedSearchText = normalizeCatalogText(
    [item.codigoItem, item.descricaoItem, item.nomeGrupo, item.nomeClasse, item.nomePdm]
      .filter(Boolean)
      .join(" ")
  );

  await prisma.catalogMaterial.upsert({
    where: { code: item.codigoItem },
    update: {
      description: item.descricaoItem,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      pdmCode: item.codigoPdm ?? null,
      pdmName: item.nomePdm ?? null,
      status: item.statusItem ?? null,
      sustainable: item.itemSustentavel ?? null,
      ncmCode: item.codigo_ncm ?? null,
      ncmDescription: item.descricao_ncm ?? null,
      normalizedSearchText,
      rawData: item as Prisma.InputJsonValue,
      sourceUpdatedAt: parseCatalogDate(item.dataHoraAtualizacao),
    },
    create: {
      code: item.codigoItem,
      description: item.descricaoItem,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      pdmCode: item.codigoPdm ?? null,
      pdmName: item.nomePdm ?? null,
      status: item.statusItem ?? null,
      sustainable: item.itemSustentavel ?? null,
      ncmCode: item.codigo_ncm ?? null,
      ncmDescription: item.descricao_ncm ?? null,
      normalizedSearchText,
      rawData: item as Prisma.InputJsonValue,
      sourceUpdatedAt: parseCatalogDate(item.dataHoraAtualizacao),
    },
  });
}

async function upsertServiceItem(item: CatalogServiceApiItem) {
  const normalizedSearchText = normalizeCatalogText(
    [
      item.codigoServico,
      item.nomeServico,
      item.nomeGrupo,
      item.nomeClasse,
      item.nomeSubclasse,
      item.nomeSecao,
      item.nomeDivisao,
    ]
      .filter(Boolean)
      .join(" ")
  );

  await prisma.catalogServiceItem.upsert({
    where: { code: item.codigoServico },
    update: {
      name: item.nomeServico,
      sectionCode: item.codigoSecao ?? null,
      sectionName: item.nomeSecao ?? null,
      divisionCode: item.codigoDivisao ?? null,
      divisionName: item.nomeDivisao ?? null,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      subclassCode: item.codigoSubclasse ?? null,
      subclassName: item.nomeSubclasse ?? null,
      cpcCode: item.codigoCpc ?? null,
      centralPurchasingOnly: item.exclusivoCentralCompras ?? null,
      status: item.statusServico ?? null,
      normalizedSearchText,
      rawData: item as Prisma.InputJsonValue,
      sourceUpdatedAt: parseCatalogDate(item.dataHoraAtualizacao),
    },
    create: {
      code: item.codigoServico,
      name: item.nomeServico,
      sectionCode: item.codigoSecao ?? null,
      sectionName: item.nomeSecao ?? null,
      divisionCode: item.codigoDivisao ?? null,
      divisionName: item.nomeDivisao ?? null,
      groupCode: item.codigoGrupo ?? null,
      groupName: item.nomeGrupo ?? null,
      classCode: item.codigoClasse ?? null,
      className: item.nomeClasse ?? null,
      subclassCode: item.codigoSubclasse ?? null,
      subclassName: item.nomeSubclasse ?? null,
      cpcCode: item.codigoCpc ?? null,
      centralPurchasingOnly: item.exclusivoCentralCompras ?? null,
      status: item.statusServico ?? null,
      normalizedSearchText,
      rawData: item as Prisma.InputJsonValue,
      sourceUpdatedAt: parseCatalogDate(item.dataHoraAtualizacao),
    },
  });
}

async function hydrateExactCode(query: string) {
  const normalized = normalizeCatalogText(query);
  if (!/^\d+$/.test(normalized)) return;

  const code = Number(normalized);
  const [material, service] = await Promise.all([
    prisma.catalogMaterial.findUnique({ where: { code } }),
    prisma.catalogServiceItem.findUnique({ where: { code } }),
  ]);

  if (material || service) return;

  const [materialResult, serviceResult] = await Promise.allSettled([
    fetchOfficialCatalog<CatalogMaterialApiItem>("CATMAT", {
      pagina: 1,
      tamanhoPagina: 10,
      codigoItem: code,
    }),
    fetchOfficialCatalog<CatalogServiceApiItem>("CATSER", {
      pagina: 1,
      tamanhoPagina: 10,
      codigoServico: code,
    }),
  ]);

  if (materialResult.status === "fulfilled") {
    for (const item of materialResult.value.resultado ?? []) await upsertMaterial(item);
  }
  if (serviceResult.status === "fulfilled") {
    for (const item of serviceResult.value.resultado ?? []) await upsertServiceItem(item);
  }
}

export async function searchCatalogSuggestions(query: string, limit = 8) {
  const trimmedQuery = query.trim();
  if (trimmedQuery.length < 2) return [] as CatalogSuggestion[];

  await hydrateExactCode(trimmedQuery);

  const normalized = normalizeCatalogText(trimmedQuery);
  const tokens = normalized.split(" ").filter((token) => token.length >= 2).slice(0, 6);
  const numericCode = /^\d+$/.test(normalized) ? Number(normalized) : null;

  const [materials, services] = await Promise.all([
    prisma.catalogMaterial.findMany({
      where: {
        OR: [
          ...(numericCode ? [{ code: numericCode }] : []),
          { normalizedSearchText: { contains: normalized, mode: "insensitive" } },
          ...tokens.map((token) => ({
            normalizedSearchText: { contains: token, mode: "insensitive" as const },
          })),
        ],
      },
      take: limit * 3,
    }),
    prisma.catalogServiceItem.findMany({
      where: {
        OR: [
          ...(numericCode ? [{ code: numericCode }] : []),
          { normalizedSearchText: { contains: normalized, mode: "insensitive" } },
          ...tokens.map((token) => ({
            normalizedSearchText: { contains: token, mode: "insensitive" as const },
          })),
        ],
      },
      take: limit * 3,
    }),
  ]);

  const localSuggestions = [
    ...materials.map((item) => materialToSuggestion(item, trimmedQuery)),
    ...services.map((item) => serviceToSuggestion(item, trimmedQuery)),
  ]
    .filter((item) => hasCatalogQueryEvidence(item, trimmedQuery) || (numericCode && numericCode === item.code))
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);

  if (localSuggestions.length > 0) return dedupeCatalogSuggestions(localSuggestions);

  if (numericCode) return localSuggestions;

  try {
    const [matResult, servResult] = await Promise.allSettled([
      fetchOfficialCatalog<CatalogMaterialApiItem>("CATMAT", {
        pagina: 1,
        tamanhoPagina: 10,
        descricao: trimmedQuery,
        situacao: "Ativo"
      }),
      fetchOfficialCatalog<CatalogServiceApiItem>("CATSER", {
        pagina: 1,
        tamanhoPagina: 10,
        descricao: trimmedQuery,
        situacao: "Ativa"
      })
    ]);

    const apiItems: CatalogSuggestion[] = [];

    if (matResult.status === "fulfilled" && matResult.value.resultado) {
      for (const item of matResult.value.resultado.slice(0, 5)) {
        await upsertMaterial(item);
        const dbItem = await prisma.catalogMaterial.findUnique({ where: { code: item.codigoItem } });
        if (dbItem) apiItems.push(materialToSuggestion(dbItem, trimmedQuery));
      }
    }

    if (servResult.status === "fulfilled" && servResult.value.resultado) {
      for (const item of servResult.value.resultado.slice(0, 5)) {
        await upsertServiceItem(item);
        const dbItem = await prisma.catalogServiceItem.findUnique({ where: { code: item.codigoServico } });
        if (dbItem) apiItems.push(serviceToSuggestion(dbItem, trimmedQuery));
      }
    }

    return dedupeCatalogSuggestions(apiItems)
      .filter((item) => hasCatalogQueryEvidence(item, trimmedQuery))
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function syncCatalog(options: CatalogSyncOptions) {
  const startPage = options.page ?? 1;
  const maxPages = Math.max(1, Math.min(options.maxPages ?? 1, 50));
  const pageSize = Math.max(10, Math.min(options.pageSize ?? 500, 500));
  let pagesSynced = 0;
  let recordsRead = 0;
  let recordsSaved = 0;

  for (let page = startPage; page < startPage + maxPages; page++) {
    const sourceUrl = buildCatalogUrl(options.type, { pagina: page, tamanhoPagina: pageSize });
    const log = await prisma.catalogSyncLog.create({
      data: { type: options.type, status: "RUNNING", sourceUrl, page },
    });

    try {
      const response =
        options.type === "CATMAT"
          ? await fetchOfficialCatalog<CatalogMaterialApiItem>("CATMAT", {
              pagina: page,
              tamanhoPagina: pageSize,
            })
          : await fetchOfficialCatalog<CatalogServiceApiItem>("CATSER", {
              pagina: page,
              tamanhoPagina: pageSize,
            });
      const items = response.resultado ?? [];
      recordsRead += items.length;
      pagesSynced++;

      if (options.type === "CATMAT") {
        for (const item of items as CatalogMaterialApiItem[]) {
          await upsertMaterial(item);
          recordsSaved++;
        }
      } else {
        for (const item of items as CatalogServiceApiItem[]) {
          await upsertServiceItem(item);
          recordsSaved++;
        }
      }

      await prisma.catalogSyncLog.update({
        where: { id: log.id },
        data: {
          status: "SUCCESS",
          recordsRead: items.length,
          recordsSaved: items.length,
          finishedAt: new Date(),
        },
      });

      if ((response.paginasRestantes ?? 0) <= 0 || items.length === 0) break;
    } catch (error) {
      catalogLogger.warn("Falha ao sincronizar catálogo oficial.", {
        type: options.type,
        page,
        error,
      });
      await prisma.catalogSyncLog.update({
        where: { id: log.id },
        data: {
          status: "ERROR",
          errorMessage: error instanceof Error ? error.message : "Erro desconhecido",
          finishedAt: new Date(),
        },
      });
      throw error;
    }
  }

  return { type: options.type, pagesSynced, recordsRead, recordsSaved };
}
