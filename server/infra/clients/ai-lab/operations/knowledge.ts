/**
 * knowledge.ts
 *
 * Orquestração de busca e upload de knowledge base via AI Lab.
 */

import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "../config";
import { aiLabRequest } from "../client";
import { adaptSearchResponse } from "../adapters/search-adapter";
import type { SearchInput, SearchOutput, KnowledgeStats } from "../contracts";

const operationLogger = logger.child({ scope: "ai-lab:knowledge" });

/**
 * Busca na base de conhecimento do AI Lab
 */
export async function searchKnowledge(
  input: SearchInput,
  apiKey: string
): Promise<SearchOutput | null> {
  if (!aiLabConfig.searchEnabled()) {
    operationLogger.info("Busca knowledge AI Lab desabilitada.");
    return null;
  }

  const startTime = Date.now();

  try {
    operationLogger.info("Buscando na base de conhecimento AI Lab.", {
      query: input.query.substring(0, 100),
      filters: input.filters,
    });

    const rawResponse = await aiLabRequest<{
      resultados?: Array<Record<string, unknown>>;
      results?: Array<Record<string, unknown>>;
      totalResults?: number;
    }>({
      method: "POST",
      path: "/api/search",
      body: {
        query: input.query,
        filters: input.filters,
      },
      apiKey,
    });

    const adapted = adaptSearchResponse(rawResponse);

    operationLogger.info("Busca knowledge AI Lab concluída.", {
      query: input.query.substring(0, 100),
      resultCount: adapted.results.length,
      latencyMs: Date.now() - startTime,
    });

    return adapted;
  } catch (error) {
    operationLogger.error("Erro na busca knowledge via AI Lab.", {
      query: input.query.substring(0, 100),
      error,
      latencyMs: Date.now() - startTime,
    });
    return null;
  }
}

/**
 * Obtém estatísticas da base de conhecimento
 */
export async function getKnowledgeStats(
  apiKey: string
): Promise<KnowledgeStats | null> {
  try {
    const response = await aiLabRequest<{
      documents?: number;
      chunks?: number;
      embeddings?: number;
    }>({
      method: "GET",
      path: "/api/knowledge/stats",
      apiKey,
    });

    return {
      documents: response.documents ?? 0,
      chunks: response.chunks ?? 0,
      embeddings: response.embeddings ?? 0,
    };
  } catch (error) {
    operationLogger.error("Erro ao obter stats knowledge AI Lab.", { error });
    return null;
  }
}
