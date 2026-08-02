/**
 * catalog-inference-service.ts
 *
 * Usa IA para inferir códigos CATMAT/CATSER a partir de descrições textuais.
 * Complementa a busca local no catálogo governamental.
 */

import { z } from "zod";
import { aiLabConfig } from "@/server/infra/clients/ai-lab/config";
import { aiLabRequest } from "@/server/infra/clients/ai-lab/client";
import { logger } from "@/server/infra/logging/logger";
import { prisma } from "@/server/infra/database/db";

const catalogInferenceLogger = logger.child({ scope: "catalog-inference" });

// Cache em memória para inferências já feitas
const inferenceCache = new Map<string, CatalogInferenceResult>();
const INFERENCE_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 horas

export const CatalogCodeSchema = z.object({
  type: z.enum(["CATMAT", "CATSER"]),
  code: z.number().int().positive(),
  description: z.string(),
  confidence: z.enum(["HIGH", "MEDIUM", "LOW"]).default("MEDIUM"),
});

export const CatalogInferenceRequestSchema = z.object({
  descriptions: z.array(z.string()).min(1).max(10),
  context: z.string().optional(),
});

export const CatalogInferenceResponseSchema = z.object({
  results: z.array(
    z.object({
      input: z.string(),
      catalogCode: CatalogCodeSchema.nullable(),
      alternativeCodes: z
        .array(
          z.object({
            type: z.enum(["CATMAT", "CATSER"]),
            code: z.number().int().positive(),
            description: z.string(),
            confidence: z.enum(["HIGH", "MEDIUM", "LOW"]),
          })
        )
        .max(5)
        .optional(),
    })
  ),
});

export type CatalogCode = z.infer<typeof CatalogCodeSchema>;
export type CatalogInferenceRequest = z.infer<typeof CatalogInferenceRequestSchema>;
export type CatalogInferenceResponse = z.infer<typeof CatalogInferenceResponseSchema>;

export type CatalogInferenceResult = {
  type: "CATMAT" | "CATSER";
  code: number;
  description: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  alternatives?: Array<{
    type: "CATMAT" | "CATSER";
    code: number;
    description: string;
    confidence: "HIGH" | "MEDIUM" | "LOW";
  }>;
};

/**
 * Expande uma descrição para busca mais abrangente no PNCP.
 * Inclui sinônimos e termos relacionados.
 */
function expandSearchTerms(description: string): string[] {
  const terms: string[] = [description];

  // Sinônimos comuns em licitações
  const synonyms: Record<string, string[]> = {
    notebook: ["computador portátil", "laptop", "microcomputador", "pc portátil"],
    computador: ["computador de mesa", "desktop", "microcomputador", "microcomputador de mesa"],
    mesa: ["tavolo", "bancada", "painel"],
    cadeira: ["assento", "poltrona"],
    impressora: ["impressor", "dispositivo de impressão"],
    papel: ["sulfite", "papelaria", "resma"],
    tinta: ["cartucho", "toner", "insumo impressão"],
    limpeza: ["higienização", "produto limpeza", "material limpeza"],
    escritório: ["escritório", "papelaria"],
    serviço: ["serviços", "prestação"],
    manutenção: ["manutencao", "conserto", "reparo"],
    desenvolvimento: ["software", "sistema", "programação", "programacao"],
    consultoria: ["assessoria"],
    treinamento: ["treinamento", "capacitação", "capacitacao", "curso"],
    locação: ["locacao", "aluguel", "arrendamento"],
    leasing: ["arrendamento mercantil"],
    segurança: ["seguranca", "proteção", "protecao"],
    vigilância: ["vigilancia", "monitoramento", "guarda"],
    transporte: ["frete", "logística", "logistica"],
    construção: ["construcao", "obra", "edificação", "edificacao"],
    reforma: ["reforma", "reparação", "reparacao", "adequação", "adequacao"],
  };

  const normalized = description.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  for (const [key, values] of Object.entries(synonyms)) {
    if (normalized.includes(key)) {
      terms.push(...values);
    }
  }

  // Remove duplicatas e retorna
  return [...new Set(terms.map((t) => t.trim()).filter(Boolean))];
}

/**
 * Busca local no banco de dados do catálogo.
 * Usa busca por similaridade textual.
 */
async function searchLocalCatalog(
  query: string,
  limit = 5
): Promise<CatalogInferenceResult[]> {
  const normalizedQuery = query
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();

  const tokens = normalizedQuery.split(/\s+/).filter((t) => t.length >= 3);

  if (tokens.length === 0) {
    return [];
  }

  const [materials, services] = await Promise.all([
    prisma.catalogMaterial.findMany({
      where: {
        OR: [
          { description: { contains: query, mode: "insensitive" } },
          { pdmName: { contains: query, mode: "insensitive" } },
          { className: { contains: query, mode: "insensitive" } },
          { groupName: { contains: query, mode: "insensitive" } },
          { normalizedSearchText: { contains: tokens[0], mode: "insensitive" } },
        ],
      },
      take: limit,
      orderBy: { code: "asc" },
    }),
    prisma.catalogServiceItem.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          { subclassName: { contains: query, mode: "insensitive" } },
          { className: { contains: query, mode: "insensitive" } },
          { groupName: { contains: query, mode: "insensitive" } },
          { normalizedSearchText: { contains: tokens[0], mode: "insensitive" } },
        ],
      },
      take: limit,
      orderBy: { code: "asc" },
    }),
  ]);

  const results: CatalogInferenceResult[] = [];

  for (const m of materials) {
    results.push({
      type: "CATMAT",
      code: m.code,
      description: m.description,
      confidence: m.status === false ? "LOW" : "MEDIUM",
    });
  }

  for (const s of services) {
    results.push({
      type: "CATSER",
      code: s.code,
      description: s.name,
      confidence: s.status === false ? "LOW" : "MEDIUM",
    });
  }

  return results;
}

/**
 * Usa IA para inferir código CATMAT/CATSER a partir de uma descrição.
 * Fallback em cascata: banco local → API Compras.gov
 * 
 * NOTA: AI Lab desabilitado pois requer modelo de visão que não aceita texto puro.
 */
export async function inferCatalogCodeFromDescription(
  description: string,
  options?: {
    useAI?: boolean;
    fallbackToLocal?: boolean;
  }
): Promise<CatalogInferenceResult | null> {
  const cacheKey = `infer:${description.toLowerCase().trim()}`;
  const cached = inferenceCache.get(cacheKey);

  if (cached) {
    return cached;
  }

  // Busca local primeiro (sempre)
  const localResults = await searchLocalCatalog(description, 3);
  if (localResults.length > 0) {
    const result = localResults[0];
    inferenceCache.set(cacheKey, result);
    return result;
  }

  // Se banco local vazio, busca diretamente na API do Compras.gov
  catalogInferenceLogger.info("Local catalog empty, searching Compras.gov API directly", {
    description,
  });
  try {
    const apiResult = await searchComGovApiForCode(description);
    if (apiResult) {
      inferenceCache.set(cacheKey, apiResult);
      return apiResult;
    }
  } catch (error) {
    catalogInferenceLogger.warn("Compras.gov API search failed", {
      description,
      error,
    });
  }

  return null;
}

/**
 * Inferência via AI Lab.
 */
async function inferCatalogCodeViaAI(
  description: string
): Promise<CatalogInferenceResult | null> {
  const apiKey = aiLabConfig.adminKey();

  if (!apiKey) {
    catalogInferenceLogger.warn("AI Lab admin key not configured");
    return null;
  }

  try {
    const response = await aiLabRequest<CatalogInferenceResponse>({
      method: "POST",
      path: "/api/v1/catalog/infer",
      apiKey,
      body: {
        descriptions: [description],
      },
      timeoutMs: 30_000,
    });

    if (response.results?.[0]?.catalogCode) {
      const code = response.results[0].catalogCode;
      return {
        type: code.type,
        code: code.code,
        description: code.description,
        confidence: code.confidence,
        alternatives: response.results[0].alternativeCodes?.map((alt) => ({
          type: alt.type,
          code: alt.code,
          description: alt.description,
          confidence: alt.confidence,
        })),
      };
    }
  } catch (error) {
    catalogInferenceLogger.warn("AI Lab inference request failed", {
      description,
      error,
    });
  }

  return null;
}

/**
 * Busca direta na API do Compras.gov para inferir código CATMAT/CATSER.
 * Usa uma abordagem de busca por páginas até encontrar matches relevantes.
 */
async function searchComGovApiForCode(
  description: string
): Promise<CatalogInferenceResult | null> {
  const COMPRAS_API_URL = process.env.COMPRAS_DADOS_ABERTOS_URL ?? "https://dadosabertos.compras.gov.br";
  const TIMEOUT_MS = 10_000;
  const MAX_PAGES = 50; // Limite para não demorar muito
  const PAGE_SIZE = 500;

  // Normaliza a descrição para busca
  const normalizedDesc = description
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();

  const searchTokens = normalizedDesc.split(/\s+/).filter((t) => t.length >= 4).slice(0, 5);

  if (searchTokens.length === 0) {
    return null;
  }

  // Primeiro tenta CATMAT
  for (let page = 1; page <= MAX_PAGES; page++) {
    try {
      const url = `${COMPRAS_API_URL}/modulo-material/4_consultarItemMaterial?pagina=${page}&tamanhoPagina=${PAGE_SIZE}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

      const response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        break; // Para de tentar se a API voltar erro
      }

      const data = (await response.json()) as { resultado?: Array<{
        codigoItem: number;
        descricaoItem: string;
        nomeGrupo?: string;
        nomeClasse?: string;
        nomePdm?: string;
      }> };

      const items = data.resultado ?? [];
      if (items.length === 0) {
        break;
      }

      // Procura matches na página atual
      for (const item of items) {
        const itemNormalized = (item.descricaoItem ?? "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");

        const matches = searchTokens.filter((token) => itemNormalized.includes(token));
        if (matches.length >= Math.min(2, searchTokens.length)) {
          return {
            type: "CATMAT",
            code: item.codigoItem,
            description: item.descricaoItem,
            confidence: matches.length >= searchTokens.length ? "HIGH" : "MEDIUM",
          };
        }
      }
    } catch (error) {
      // Aborta se timeout ou erro
      if (error instanceof Error && error.name === "AbortError") {
        catalogInferenceLogger.warn("Timeout searching Compras.gov API for CATMAT", { page });
      }
      break;
    }
  }

  // Se não encontrou em CATMAT, tenta CATSER
  for (let page = 1; page <= MAX_PAGES; page++) {
    try {
      const url = `${COMPRAS_API_URL}/modulo-servico/6_consultarItemServico?pagina=${page}&tamanhoPagina=${PAGE_SIZE}`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

      const response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!response.ok) {
        break;
      }

      const data = (await response.json()) as { resultado?: Array<{
        codigoServico: number;
        nomeServico: string;
        nomeGrupo?: string;
        nomeClasse?: string;
      }> };

      const items = data.resultado ?? [];
      if (items.length === 0) {
        break;
      }

      for (const item of items) {
        const itemNormalized = (item.nomeServico ?? "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");

        const matches = searchTokens.filter((token) => itemNormalized.includes(token));
        if (matches.length >= Math.min(2, searchTokens.length)) {
          return {
            type: "CATSER",
            code: item.codigoServico,
            description: item.nomeServico,
            confidence: matches.length >= searchTokens.length ? "HIGH" : "MEDIUM",
          };
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        catalogInferenceLogger.warn("Timeout searching Compras.gov API for CATSER", { page });
      }
      break;
    }
  }

  return null;
}

/**
 * Versão simplificada que funciona mesmo sem IA.
 * Retorna descrições expandidas para busca no PNCP.
 */
export async function expandQueryForPncpSearch(
  query: string,
  options?: {
    includeCatalogCode?: boolean;
    maxTerms?: number;
  }
): Promise<{
  originalQuery: string;
  expandedTerms: string[];
  catalogCode: CatalogInferenceResult | null;
}> {
  const maxTerms = options?.maxTerms ?? 10;
  const expandedTerms = expandSearchTerms(query);

  // Tenta encontrar código do catálogo
  let catalogCode: CatalogInferenceResult | null = null;

  if (options?.includeCatalogCode !== false) {
    catalogCode = await inferCatalogCodeFromDescription(query, {
      useAI: false, // Primeiro tenta busca local
      fallbackToLocal: true,
    });
  }

  return {
    originalQuery: query,
    expandedTerms: expandedTerms.slice(0, maxTerms),
    catalogCode,
  };
}

/**
 * Limpa o cache de inferência.
 */
export function clearInferenceCache(): void {
  inferenceCache.clear();
}

/**
 * Limpa entradas expiradas do cache.
 */
export function pruneInferenceCache(): void {
  // Para uma implementação mais robusta, adicione timestamps
  // Por ora, apenas limpa tudo se muito grande
  if (inferenceCache.size > 1000) {
    inferenceCache.clear();
    catalogInferenceLogger.info("Inference cache cleared due to size limit");
  }
}
