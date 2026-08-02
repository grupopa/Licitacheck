import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

const pcaLogger = logger.child({ scope: "pca-service" });

const PNCP_API_BASE = "https://pncp.gov.br/api/pncp";
const PCA_ITENS_ENDPOINT = "/v1/orgaos/{orgaoId}/pca/{ano}/{sequencial}/itens";
const PCA_CSV_ENDPOINT = "/v1/orgaos/{orgaoId}/pca/{ano}/csv";
const PCA_SEQUENCIAL_ENDPOINT = "/v1/orgaos/{orgaoId}/pca/{uasg}/{ano}/sequenciaisplano";
const PCA_TIMEOUT_MS = 15_000;
const PCA_MAX_RETRIES = 3;

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type PcaItemInput = {
  orgaoId: string;
  uasg: string;
  ano: number;
  sequencialPlano: number;
  numeroItem: number;
  descricao: string;
  descricaoDetalhada?: string | null;
  classeCodigo?: string | null;
  classeNome?: string | null;
  grupoContratacaoCodigo?: string | null;
  grupoContratacaoNome?: string | null;
  unidadeFornecimento?: string | null;
  quantidadeEstimada?: string | null;
  valorUnitarioEstimado?: Prisma.Decimal | null;
  valorTotalEstimado?: Prisma.Decimal | null;
  criterioJulgamento?: string | null;
  naturezaItem?: string | null;
  categoria?: string | null;
  estrategiaContratacao?: string | null;
  dataPublicacaoPncp?: Date | null;
  cnpjOrgao?: string | null;
  nomeOrgao?: string | null;
  rawData?: Record<string, unknown>;
};

export type PcaSyncResult = {
  orgaoId: string;
  ano: number;
  sequencial: number;
  itemsRead: number;
  itemsSaved: number;
  itemsUpdated: number;
  errors: string[];
  durationMs: number;
};

// ─── Fetch helpers ────────────────────────────────────────────────────────────

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  attempt = 1
): Promise<unknown> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PCA_TIMEOUT_MS);

    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        accept: "application/json",
        ...options.headers,
      },
    });

    clearTimeout(timeout);

    if (response.status === 429 || response.status === 503) {
      const retryAfter = Number(response.headers.get("Retry-After") ?? "5");
      pcaLogger.warn("Rate limited by PNCP", { url, attempt, retryAfter, status: response.status });
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
      return fetchWithRetry(url, options, attempt + 1);
    }

    if (!response.ok && attempt < PCA_MAX_RETRIES) {
      const delay = Math.min(1000 * 2 ** attempt, 8000);
      pcaLogger.warn("Retrying after error", { url, attempt, delay, status: response.status });
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithRetry(url, options, attempt + 1);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "unknown");
      throw new Error(`PNCP ${response.status}: ${text.slice(0, 200)}`);
    }

    return response.json();
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Timeout after ${PCA_TIMEOUT_MS}ms fetching ${url}`);
    }
    if (attempt < PCA_MAX_RETRIES) {
      const delay = Math.min(1000 * 2 ** attempt, 8000);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithRetry(url, options, attempt + 1);
    }
    throw err;
  }
}

// ─── PNCP API calls ───────────────────────────────────────────────────────────

interface PncpPcaItem {
  numeroItem: number;
  descricao?: string | null;
  descricaoDetalhada?: string | null;
  classificacaoSuperiorCodigo?: string | null;
  classificacaoSuperiorNome?: string | null;
  grupoContratacaoCodigo?: string | null;
  grupoContratacaoNome?: string | null;
  unidadeFornecimento?: string | null;
  quantidade?: string | number | null;
  valorUnitario?: string | number | null;
  valorTotal?: string | number | null;
  valorOrcamentoExercicio?: string | number | null;
  criterioJulgamento?: string | null;
  nomeClassificacao?: string | null; // "Material" | "Serviço" | etc
  categoriaItemPcaNome?: string | null; // "Material" | "Serviço"
  dataPublicacaoPncp?: string | null;
  dataInclusao?: string | null;
  dataAtualizacao?: string | null;
  dataDesejada?: string | null;
  cnpj?: string | null;
  nomeUnidade?: string | null;
  anoPca?: number;
  sequencialPca?: number;
  // Campos de catálogo (nem sempre presentes)
  catalogoId?: number | null;
  codigoItem?: string | number | null;
  pdmCodigo?: string | number | null;
  pdmDescricao?: string | null;
}

interface PncpPcaSequencial {
  sequencialPlano: number;
}

async function fetchPcaItens(
  orgaoId: string,
  ano: number,
  sequencial: number
): Promise<PncpPcaItem[]> {
  const url = `${PNCP_API_BASE}${PCA_ITENS_ENDPOINT
    .replace("{orgaoId}", orgaoId)
    .replace("{ano}", String(ano))
    .replace("{sequencial}", String(sequencial))}`;

  pcaLogger.debug("Fetching PCA itens", { url });
  const data = await fetchWithRetry(url);
  if (Array.isArray(data)) return data as PncpPcaItem[];
  if (typeof data === "object" && data !== null && "data" in (data as object)) {
    return ((data as { data: PncpPcaItem[] }).data);
  }
  return [];
}

async function fetchPcaSequencial(
  orgaoId: string,
  uasg: string,
  ano: number
): Promise<number | null> {
  const url = `${PNCP_API_BASE}${PCA_SEQUENCIAL_ENDPOINT
    .replace("{orgaoId}", orgaoId)
    .replace("{uasg}", uasg)
    .replace("{ano}", String(ano))}`;

  pcaLogger.debug("Fetching PCA sequencial", { url });
  const data = await fetchWithRetry(url);
  if (Array.isArray(data) && data.length > 0) {
    const item = (data as PncpPcaSequencial[])[0];
    return item.sequencialPlano ?? null;
  }
  if (typeof data === "object" && data !== null && "sequencialPlano" in (data as object)) {
    return (data as PncpPcaSequencial).sequencialPlano ?? null;
  }
  return null;
}

// ─── Sync logic ──────────────────────────────────────────────────────────────

function toDecimal(value: string | number | undefined | null): Prisma.Decimal | null {
  if (value === null || value === undefined || value === "") return null;
  const str = String(value).trim().replace(/\./g, "").replace(",", ".");
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  return new Prisma.Decimal(num);
}

export async function syncPcaForOrgao(
  orgaoId: string,
  ano: number,
  sequencial: number,
  meta?: { cnpjOrgao?: string; nomeOrgao?: string }
): Promise<PcaSyncResult> {
  const start = Date.now();
  const errors: string[] = [];

  const logEntry = await prisma.pcaSyncLog.create({
    data: {
      orgaoId,
      ano,
      sequencial,
      status: "started",
      sourceUrl: `${PNCP_API_BASE}/v1/orgaos/${orgaoId}/pca/${ano}/${sequencial}/itens`,
    },
  });

  try {
    const rawItens = await fetchPcaItens(orgaoId, ano, sequencial);
    let itemsSaved = 0;
    let itemsUpdated = 0;

    for (const raw of rawItens) {
      const pcaId = `${orgaoId}-0-${sequencial}/${ano}`;
      const itemId = `${orgaoId}-${sequencial}/${ano}-${raw.numeroItem}`;

      try {
        const result = await prisma.pcaItem.upsert({
          where: { itemId },
          create: {
            orgaoId,
            uasg: orgaoId.slice(0, 6),
            ano,
            sequencialPlano: sequencial,
            pcaId,
            numeroItem: raw.numeroItem,
            itemId,
            // descricao pode vir null; fallback para grupoContratacaoNome
            descricao: raw.descricao ?? raw.grupoContratacaoNome ?? "Sem descrição",
            descricaoDetalhada: raw.descricaoDetalhada ?? null,
            classeCodigo: raw.classificacaoSuperiorCodigo ?? null,
            classeNome: raw.classificacaoSuperiorNome ?? null,
            grupoContratacaoCodigo: raw.grupoContratacaoCodigo ?? null,
            grupoContratacaoNome: raw.grupoContratacaoNome ?? null,
            unidadeFornecimento: raw.unidadeFornecimento ?? null,
            quantidadeEstimada: raw.quantidade != null ? String(raw.quantidade) : null,
            valorUnitarioEstimado: toDecimal(raw.valorUnitario),
            valorTotalEstimado: toDecimal(raw.valorTotal),
            criterioJulgamento: raw.criterioJulgamento ?? null,
            naturezaItem: raw.nomeClassificacao ?? raw.categoriaItemPcaNome ?? null,
            categoria: raw.categoriaItemPcaNome ?? null,
            estrategiaContratacao: null,
            dataPublicacaoPncp: raw.dataPublicacaoPncp
              ? new Date(raw.dataPublicacaoPncp)
              : null,
            cnpjOrgao: raw.cnpj ?? meta?.cnpjOrgao ?? null,
            nomeOrgao: raw.nomeUnidade ?? meta?.nomeOrgao ?? null,
            status: "planejado",
            rawData: raw as unknown as Prisma.InputJsonValue,
          },
          update: {
            descricao: raw.descricao ?? raw.grupoContratacaoNome ?? "Sem descrição",
            descricaoDetalhada: raw.descricaoDetalhada ?? null,
            classeCodigo: raw.classificacaoSuperiorCodigo ?? null,
            classeNome: raw.classificacaoSuperiorNome ?? null,
            grupoContratacaoCodigo: raw.grupoContratacaoCodigo ?? null,
            grupoContratacaoNome: raw.grupoContratacaoNome ?? null,
            unidadeFornecimento: raw.unidadeFornecimento ?? null,
            quantidadeEstimada: raw.quantidade != null ? String(raw.quantidade) : null,
            valorUnitarioEstimado: toDecimal(raw.valorUnitario),
            valorTotalEstimado: toDecimal(raw.valorTotal),
            criterioJulgamento: raw.criterioJulgamento ?? null,
            naturezaItem: raw.nomeClassificacao ?? raw.categoriaItemPcaNome ?? null,
            categoria: raw.categoriaItemPcaNome ?? null,
            rawData: raw as unknown as Prisma.InputJsonValue,
            updatedAt: new Date(),
          },
        });

        if (result.updatedAt.getTime() === result.createdAt.getTime()) {
          itemsSaved++;
        } else {
          itemsUpdated++;
        }
      } catch (itemErr) {
        const msg = itemErr instanceof Error ? itemErr.message : String(itemErr);
        errors.push(`Item ${raw.numeroItem}: ${msg}`);
        pcaLogger.error("Failed to upsert PCA item", { itemId, error: msg });
      }
    }

    await prisma.pcaSyncLog.update({
      where: { id: logEntry.id },
      data: {
        status: errors.length > 0 ? "partial" : "success",
        itemsRead: rawItens.length,
        itemsSaved,
        itemsUpdated,
        errorMessage: errors.length > 0 ? errors.join("; ").slice(0, 500) : null,
        finishedAt: new Date(),
      },
    });

    return {
      orgaoId,
      ano,
      sequencial,
      itemsRead: rawItens.length,
      itemsSaved,
      itemsUpdated,
      errors,
      durationMs: Date.now() - start,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await prisma.pcaSyncLog.update({
      where: { id: logEntry.id },
      data: {
        status: "failed",
        errorMessage: msg.slice(0, 500),
        finishedAt: new Date(),
      },
    });

    return {
      orgaoId,
      ano,
      sequencial,
      itemsRead: 0,
      itemsSaved: 0,
      itemsUpdated: 0,
      errors: [msg],
      durationMs: Date.now() - start,
    };
  }
}

// ─── Search ──────────────────────────────────────────────────────────────────

export type PcaSearchOptions = {
  query?: string;
  orgaoId?: string;
  naturezaItem?: string;
  status?: string;
  ano?: number;
  page?: number;
  pageSize?: number;
};

export async function searchPcaItens(opts: PcaSearchOptions = {}) {
  const {
    query,
    orgaoId,
    naturezaItem,
    status,
    ano,
    page = 1,
    pageSize = 30,
  } = opts;

  const where: Prisma.PcaItemWhereInput = {};

  if (orgaoId) where.orgaoId = orgaoId;
  if (naturezaItem) where.naturezaItem = naturezaItem;
  if (status) where.status = status;
  if (ano) where.ano = ano;
  if (query && query.trim()) {
    where.OR = [
      { descricao: { contains: query.trim(), mode: "insensitive" } },
      { descricaoDetalhada: { contains: query.trim(), mode: "insensitive" } },
      { nomeOrgao: { contains: query.trim(), mode: "insensitive" } },
      { classeNome: { contains: query.trim(), mode: "insensitive" } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.pcaItem.findMany({
      where,
      orderBy: [{ status: "asc" }, { dataPublicacaoPncp: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        orgaoId: true,
        uasg: true,
        ano: true,
        sequencialPlano: true,
        pcaId: true,
        numeroItem: true,
        itemId: true,
        descricao: true,
        descricaoDetalhada: true,
        classeCodigo: true,
        classeNome: true,
        grupoContratacaoCodigo: true,
        grupoContratacaoNome: true,
        unidadeFornecimento: true,
        quantidadeEstimada: true,
        valorUnitarioEstimado: true,
        valorTotalEstimado: true,
        criterioJulgamento: true,
        naturezaItem: true,
        categoria: true,
        estrategiaContratacao: true,
        dataPublicacaoPncp: true,
        cnpjOrgao: true,
        nomeOrgao: true,
        status: true,
        createdAt: true,
      },
    }),
    prisma.pcaItem.count({ where }),
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    },
  };
}

// ─── Linking PCA items to opportunities ───────────────────────────────────────

/**
 * Simple word-overlap similarity between two strings.
 * Returns a score from 0 to 1 based on how many significant words
 * from source appear in target.
 */
function textSimilarity(source: string, target: string): number {
  const stopWords = new Set([
    "de", "da", "do", "das", "dos", "a", "o", "e", "em", "para", "com", "sem",
    "por", "mais", "ao", "que", "se", "no", "na", "um", "uma", "ou", "seu",
    "sua", "para", "pela", "pelo", "ao", "aos", "as", "os", "como", "tipo",
    "modalidade", "contratacao", "aquisição", "prestacao", "servico", "material",
  ]);

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w));

  const sourceWords = new Set(normalize(source));
  const targetWords = normalize(target);

  if (sourceWords.size === 0) return 0;

  const overlap = targetWords.filter((w) => sourceWords.has(w)).length;
  return overlap / sourceWords.size;
}

const LINK_SIMILARITY_THRESHOLD = 0.35; // 35% word overlap → link

export type PcaLinkResult = {
  orgaoId: string;
  ano: number;
  itemsTotal: number;
  itemsLinked: number;
  itemsAlreadyLinked: number;
  opportunitiesFound: number;
  durationMs: number;
};

export async function linkPcaItemsToOpportunities(
  orgaoId: string,
  ano: number,
  options?: { similarityThreshold?: number; dryRun?: boolean }
): Promise<PcaLinkResult> {
  const start = Date.now();
  const threshold = options?.similarityThreshold ?? LINK_SIMILARITY_THRESHOLD;
  const dryRun = options?.dryRun ?? false;

  // Busca todas oportunidades do órgão (por CNPJ) que estejam abertas
  const opportunities = await prisma.radarOpportunityIndex.findMany({
    where: {
      cnpj: orgaoId,
      dataEncerramentoProposta: { gte: new Date() },
    },
    select: {
      id: true,
      numeroControlePncp: true,
      objetoCompra: true,
      pncpVisibleTitle: true,
    },
  });

  // Busca todos PCA items planejados do órgão/ano
  const pcaItems = await prisma.pcaItem.findMany({
    where: { orgaoId, ano, status: "planejado" },
    select: { id: true, itemId: true, descricao: true, grupoContratacaoNome: true, linkedOpportunityId: true },
  });

  let itemsLinked = 0;
  let itemsAlreadyLinked = 0;

  for (const pcaItem of pcaItems) {
    const pcaDescription = [
      pcaItem.descricao,
      pcaItem.grupoContratacaoNome ?? "",
    ]
      .join(" ")
      .trim();

    if (!pcaDescription) continue;

    // Se já tem linkedOpportunityId, conta mas não relinka
    if (pcaItem.linkedOpportunityId) {
      itemsAlreadyLinked++;
      continue;
    }

    // Para cada oportunidade, calcula similaridade
    let bestMatch: { oppId: string; score: number } | null = null;

    for (const opp of opportunities) {
      const oppText = [opp.objetoCompra, opp.pncpVisibleTitle]
        .filter(Boolean)
        .join(" ");

      if (!oppText) continue;

      const score = textSimilarity(pcaDescription, oppText);
      if (score >= threshold && (!bestMatch || score > bestMatch.score)) {
        bestMatch = { oppId: opp.id, score };
      }
    }

    if (bestMatch) {
      if (!dryRun) {
        await prisma.pcaItem.update({
          where: { id: pcaItem.id },
          data: {
            linkedOpportunityId: bestMatch.oppId,
            status: "licitado",
          },
        });
      }
      itemsLinked++;
      pcaLogger.debug("Linked PCA item to opportunity", {
        itemId: pcaItem.itemId,
        oppId: bestMatch.oppId,
        score: bestMatch.score,
      });
    }
  }

  return {
    orgaoId,
    ano,
    itemsTotal: pcaItems.length,
    itemsLinked,
    itemsAlreadyLinked,
    opportunitiesFound: opportunities.length,
    durationMs: Date.now() - start,
  };
}

// ─── Buscar sequenciais disponíveis para um órgão ──────────────────────────────

export type PcaSequencial = {
  sequencial: number;
  uasg: string;
  uasgNome?: string;
  totalItens?: number;
};

export async function listPcaSequenciais(
  orgaoId: string,
  ano: number
): Promise<PcaSequencial[]> {
  const items = await prisma.pcaItem.findMany({
    where: { orgaoId, ano },
    select: {
      sequencialPlano: true,
      uasg: true,
      nomeOrgao: true,
    },
    distinct: ["sequencialPlano"],
  });

  if (items.length > 0) {
    // Já temos no banco — retorna o que temos
    return items.map((item) => ({
      sequencial: item.sequencialPlano,
      uasg: item.uasg,
      uasgNome: item.nomeOrgao ?? undefined,
    }));
  }

  // Não temos — tenta buscar do PNCP
  try {
    const url = `${PNCP_API_BASE}/v1/orgaos/${orgaoId}/pca/${ano}/csv`;
    const data = await fetchWithRetry(url);
    if (Array.isArray(data) && data.length > 0) {
      return data.map((row: Record<string, unknown>) => ({
        sequencial: Number(row["sequencialPca"] ?? row["sequencial"] ?? 0),
        uasg: String(row["uasg"] ?? orgaoId.slice(0, 6)),
        uasgNome: String(row["nomeUnidade"] ?? row["orgao"] ?? ""),
      })).filter((s) => s.sequencial > 0);
    }
  } catch {
    pcaLogger.warn("Failed to fetch sequenciais from PNCP", { orgaoId, ano });
  }

  return [];
}
