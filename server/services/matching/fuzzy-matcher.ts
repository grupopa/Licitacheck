/**
 * Fuzzy Matcher - Busca por similaridade textual
 * 
 * Usa distância de Levenshtein e outros algoritmos para encontrar
 * correspondências aproximadas em textos.
 */

import { logger } from "@/server/infra/logging/logger";

const fuzzyLogger = logger.child({ scope: "fuzzy-matcher" });

export interface FuzzyMatch {
  id: string;
  score: number; // 0-100
  matchedTerms: Array<{
    term: string;
    matchedWith: string;
    similarity: number;
  }>;
  metadata?: Record<string, any>;
}

export interface FuzzyOptions {
  threshold?: number; // Score mínimo (0-100), default: 60
  limit?: number;
  boostExactMatch?: boolean; // Bonus para matches exatos
}

/**
 * Calcula distância de Levenshtein entre duas strings
 */
function levenshteinDistance(str1: string, str2: string): number {
  const m = str1.length;
  const n = str2.length;
  
  // Se uma das strings é vazia, a distância é o tamanho da outra
  if (m === 0) return n;
  if (n === 0) return m;
  
  // Cria matriz (m+1) x (n+1)
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array.from({ length: n + 1 }, () => 0)
  );
  
  // Inicializa primeira linha e coluna
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  
  // Preenche o resto da matriz
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1, // Deleção
        dp[i][j - 1] + 1, // Inserção
        dp[i - 1][j - 1] + cost // Substituição
      );
    }
  }
  
  return dp[m][n];
}

/**
 * Calcula similaridade entre duas strings (0-100)
 */
function stringSimilarity(str1: string, str2: string): number {
  if (str1 === str2) return 100;
  
  const distance = levenshteinDistance(str1.toLowerCase(), str2.toLowerCase());
  const maxLen = Math.max(str1.length, str2.length);
  
  if (maxLen === 0) return 0;
  
  return Math.round((1 - distance / maxLen) * 100);
}

/**
 * Encontra o melhor match de uma substring
 */
function findBestMatch(substring: string, target: string): { matchedWith: string; similarity: number } {
  const words = target.split(/\s+/);
  let bestMatch = { matchedWith: "", similarity: 0 };
  
  for (const word of words) {
    const similarity = stringSimilarity(substring, word);
    if (similarity > bestMatch.similarity) {
      bestMatch = { matchedWith: word, similarity };
    }
  }
  
  return bestMatch;
}

/**
 * Tokeniza e limpa texto
 */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

/**
 * Fuzzy Matcher - busca por similaridade textual
 */
export class FuzzyMatcher {
  private documents: Map<string, { text: string; tokens: string[]; metadata?: Record<string, any> }> = new Map();

  /**
   * Adiciona um documento ao índice
   */
  addDocument(id: string, text: string, metadata?: Record<string, any>): void {
    this.documents.set(id, {
      text,
      tokens: tokenize(text),
      metadata,
    });
  }

  /**
   * Indexa múltiplos documentos
   */
  indexDocuments(documents: Array<{ id: string; text: string; metadata?: Record<string, any> }>): void {
    fuzzyLogger.info(`Indexing ${documents.length} documents for fuzzy search`);
    
    for (const doc of documents) {
      this.addDocument(doc.id, doc.text, doc.metadata);
    }
    
    fuzzyLogger.info("Fuzzy indexing complete");
  }

  /**
   * Busca documentos similares à query
   */
  search(query: string, options: FuzzyOptions = {}): FuzzyMatch[] {
    const { threshold = 60, limit = 20, boostExactMatch = true } = options;
    
    if (this.documents.size === 0) {
      fuzzyLogger.warn("Fuzzy index not initialized");
      return [];
    }

    const queryTokens = tokenize(query);
    const results: FuzzyMatch[] = [];

    for (const [id, doc] of this.documents) {
      const matchedTerms: FuzzyMatch["matchedTerms"] = [];
      let totalSimilarity = 0;
      let matchedCount = 0;

      for (const queryToken of queryTokens) {
        const bestMatch = findBestMatch(queryToken, doc.text);
        
        if (bestMatch.similarity >= threshold) {
          matchedTerms.push({
            term: queryToken,
            matchedWith: bestMatch.matchedWith,
            similarity: bestMatch.similarity,
          });
          totalSimilarity += bestMatch.similarity;
          matchedCount++;
        }
      }

      if (matchedCount > 0) {
        // Score baseado na média de similaridade dos termos que matcharam
        let score = totalSimilarity / matchedCount;
        
        // Boost para coverage (quantos % dos termos da query foram encontrados)
        const coverage = matchedCount / queryTokens.length;
        score = score * (0.5 + 0.5 * coverage);
        
        // Boost para matches exatos
        if (boostExactMatch) {
          const exactMatches = matchedTerms.filter((m) => m.similarity === 100).length;
          score += exactMatches * 10;
        }
        
        score = Math.min(100, Math.round(score));

        if (score >= threshold) {
          results.push({
            id,
            score,
            matchedTerms,
            metadata: doc.metadata,
          });
        }
      }
    }

    // Ordena por score
    results.sort((a, b) => b.score - a.score);

    return results.slice(0, limit);
  }

  /**
   * Busca com filtros estruturados aplicados
   */
  searchWithFilters(
    query: string,
    filters: {
      ufs?: string[];
      modalities?: string[];
      minValue?: number;
      maxValue?: number;
    },
    options: FuzzyOptions = {}
  ): FuzzyMatch[] {
    let results = this.search(query, options);

    // Aplica filtros nos metadados
    if (filters.ufs && filters.ufs.length > 0) {
      results = results.filter((r) => {
        const uf = r.metadata?.uf?.toUpperCase();
        return uf && filters.ufs!.includes(uf);
      });
    }

    if (filters.modalities && filters.modalities.length > 0) {
      results = results.filter((r) => {
        const modality = r.metadata?.modality?.toLowerCase();
        return modality && filters.modalities!.some((m) => modality.includes(m.toLowerCase()));
      });
    }

    if (filters.minValue !== undefined || filters.maxValue !== undefined) {
      results = results.filter((r) => {
        const value = r.metadata?.value || 0;
        if (filters.minValue !== undefined && value < filters.minValue) return false;
        if (filters.maxValue !== undefined && value > filters.maxValue) return false;
        return true;
      });
    }

    return results;
  }

  /**
   * Limpa o índice
   */
  clear(): void {
    this.documents.clear();
  }
}

/**
 * Singleton global
 */
let globalFuzzyMatcher: FuzzyMatcher | null = null;

export function getGlobalFuzzyMatcher(): FuzzyMatcher {
  if (!globalFuzzyMatcher) {
    globalFuzzyMatcher = new FuzzyMatcher();
  }
  return globalFuzzyMatcher;
}
