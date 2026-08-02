/**
 * search-adapter.ts
 *
 * Transforma a resposta bruta do AI Lab para busca jurídica
 * no modelo interno do LicitaCheck.
 */

import type { SearchOutput, SearchResult } from "../contracts";

/**
 * Resposta bruta do AI Lab para busca
 */
interface AiLabSearchRawResponse {
  resultados?: Array<{
    titulo?: string;
    excerpt?: string;
    relevancia?: number;
    fonte?: string;
    chunkId?: string;
  }>;
  results?: Array<{
    title?: string;
    excerpt?: string;
    relevance?: number;
    source?: string;
    chunkId?: string;
  }>;
  totalResults?: number;
}

/**
 * Transforma resultado individual
 */
function adaptResult(raw: Record<string, unknown>): SearchResult {
  return {
    title: (raw.titulo as string) ?? (raw.title as string) ?? "",
    excerpt: (raw.excerpt as string) ?? "",
    relevance: (raw.relevancia as number) ?? (raw.relevance as number) ?? 0,
    source: (raw.fonte as string) ?? (raw.source as string) ?? "",
    chunkId: raw.chunkId as string | undefined,
  };
}

/**
 * Transforma resposta do AI Lab para modelo interno
 */
export function adaptSearchResponse(raw: AiLabSearchRawResponse): SearchOutput {
  const rawResults = raw.resultados ?? raw.results ?? [];

  return {
    results: rawResults.map(adaptResult),
    totalResults: raw.totalResults ?? rawResults.length,
  };
}
