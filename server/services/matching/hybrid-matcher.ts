/**
 * Hybrid Matcher - Combina TF-IDF, Fuzzy e Embeddings
 * 
 * Implementação inspirada no radar-licitacoes (luuuuan)
 * Camadas de matching:
 * 1. Código exato (CATMAT/NCM) -> score 1.0
 * 2. TF-IDF + cosseno
 * 3. Fuzzy matching
 * 4. Embeddings semânticos (se disponível)
 */

import { logger } from "@/server/infra/logging/logger";
import { TFIDFMatcher, getGlobalTFIDFMatcher, type TFIDFMatch } from "./tfidf-matcher";
import { FuzzyMatcher, getGlobalFuzzyMatcher, type FuzzyMatch } from "./fuzzy-matcher";

const hybridLogger = logger.child({ scope: "hybrid-matcher" });

export interface HybridMatch {
  id: string;
  finalScore: number;
  breakdown: {
    exactMatch: number;      // Score de match exato (código)
    tfidfScore: number;     // Score TF-IDF
    fuzzyScore: number;      // Score Fuzzy
    semanticScore: number;   // Score de embeddings
  };
  matchedTerms: string[];
  metadata?: Record<string, any>;
}

export interface HybridSearchOptions {
  // Pesos de cada camada (devem somar 1.0)
  weights?: {
    exact?: number;     // default: 0.3
    tfidf?: number;     // default: 0.3
    fuzzy?: number;      // default: 0.2
    semantic?: number;   // default: 0.2
  };
  
  // Limites
  limit?: number;
  minScore?: number;
  
  // Quais camadas usar
  useLayers?: {
    exact?: boolean;
    tfidf?: boolean;
    fuzzy?: boolean;
    semantic?: boolean;
  };
}

export interface HybridDocument {
  id: string;
  text: string;           // Texto para TF-IDF e Fuzzy
  embedding?: number[];   // Embedding vetorial (opcional)
  codes?: string[];       // Códigos CATMAT/NCM para match exato
  metadata?: Record<string, any>;
}

/**
 * Normaliza texto para busca
 */
function normalizeQuery(query: string): string {
  return query
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extrai códigos da query (CATMAT: 8 dígitos, NCM: 8 dígitos)
 */
function extractCodes(query: string): string[] {
  const normalized = normalizeQuery(query);
  // CATMAT: 8 dígitos sequenciais
  const catmatMatches = normalized.match(/\d{8}/g) || [];
  // NCM: 8 dígitos (pode ter ponto)
  const ncmMatches = normalized.match(/\d{4}\.?\d{4}/g) || [];
  
  return [...catmatMatches.map(c => c.replace(/\D/g, "")), ...ncmMatches.map(c => c.replace(/\D/g, ""))];
}

/**
 * Hybrid Matcher - combina múltiplas estratégias de busca
 */
export class HybridMatcher {
  private tfidfMatcher: TFIDFMatcher;
  private fuzzyMatcher: FuzzyMatcher;
  private documents: Map<string, HybridDocument> = new Map();
  private embeddingsIndex: Map<string, number[]> = new Map();

  constructor() {
    this.tfidfMatcher = new TFIDFMatcher();
    this.fuzzyMatcher = new FuzzyMatcher();
  }

  /**
   * Indexa documentos para busca
   */
  indexDocuments(documents: HybridDocument[]): void {
    hybridLogger.info(`Indexing ${documents.length} documents for hybrid search`);

    const tfidfDocs = documents.map((doc) => ({
      id: doc.id,
      text: doc.text,
      metadata: doc.metadata,
    }));

    const fuzzyDocs = documents.map((doc) => ({
      id: doc.id,
      text: doc.text,
      metadata: doc.metadata,
    }));

    this.tfidfMatcher.indexDocuments(tfidfDocs);
    this.fuzzyMatcher.indexDocuments(fuzzyDocs);

    // Indexa embeddings se disponíveis
    for (const doc of documents) {
      if (doc.embedding) {
        this.embeddingsIndex.set(doc.id, doc.embedding);
      }
    }

    // Armazena documentos
    for (const doc of documents) {
      this.documents.set(doc.id, doc);
    }

    hybridLogger.info("Hybrid indexing complete");
  }

  /**
   * Adiciona um único documento
   */
  addDocument(doc: HybridDocument): void {
    this.documents.set(doc.id, doc);
    this.tfidfMatcher.indexDocuments([{ id: doc.id, text: doc.text, metadata: doc.metadata }]);
    this.fuzzyMatcher.indexDocuments([{ id: doc.id, text: doc.text, metadata: doc.metadata }]);
    if (doc.embedding) {
      this.embeddingsIndex.set(doc.id, doc.embedding);
    }
  }

  /**
   * Busca híbrida combinando múltiplas estratégias
   */
  search(query: string, options: HybridSearchOptions = {}): HybridMatch[] {
    const {
      weights = { exact: 0.3, tfidf: 0.3, fuzzy: 0.2, semantic: 0.2 },
      limit = 20,
      minScore = 0.1,
      useLayers = { exact: true, tfidf: true, fuzzy: true, semantic: true },
    } = options;

    hybridLogger.debug("Hybrid search", { query: query.substring(0, 50), options });

    const results = new Map<string, HybridMatch>();
    const queryCodes = extractCodes(query);
    const queryNormalized = normalizeQuery(query);

    // Layer 1: Match exato por código
    if (useLayers.exact && queryCodes.length > 0) {
      for (const [id, doc] of this.documents) {
        if (!doc.codes) continue;

        const matchedCodes = queryCodes.filter((code) => doc.codes!.includes(code));
        
        if (matchedCodes.length > 0) {
          const exactScore = matchedCodes.length / Math.max(queryCodes.length, 1);
          
          const existing = results.get(id);
          if (existing) {
            existing.finalScore += exactScore * weights.exact!;
            existing.breakdown.exactMatch = Math.max(existing.breakdown.exactMatch, exactScore);
          } else {
            results.set(id, {
              id,
              finalScore: exactScore * weights.exact!,
              breakdown: { exactMatch: exactScore, tfidfScore: 0, fuzzyScore: 0, semanticScore: 0 },
              matchedTerms: matchedCodes,
              metadata: doc.metadata,
            });
          }
        }
      }
    }

    // Layer 2: TF-IDF
    if (useLayers.tfidf) {
      const tfidfResults = this.tfidfMatcher.search(query, { limit: limit * 2 });
      
      for (const result of tfidfResults) {
        const weight = weights.tfidf!;
        const score = result.score * weight;
        
        const existing = results.get(result.id);
        if (existing) {
          existing.finalScore += score;
          existing.breakdown.tfidfScore = result.score;
          existing.matchedTerms = [...new Set([...existing.matchedTerms, ...result.matchedTerms])];
        } else {
          results.set(result.id, {
            id: result.id,
            finalScore: score,
            breakdown: { exactMatch: 0, tfidfScore: result.score, fuzzyScore: 0, semanticScore: 0 },
            matchedTerms: result.matchedTerms,
            metadata: result.metadata,
          });
        }
      }
    }

    // Layer 3: Fuzzy
    if (useLayers.fuzzy) {
      const fuzzyResults = this.fuzzyMatcher.search(query, { threshold: 50, limit: limit * 2 });
      
      for (const result of fuzzyResults) {
        const score = (result.score / 100) * weights.fuzzy!;
        
        const existing = results.get(result.id);
        if (existing) {
          existing.finalScore += score;
          existing.breakdown.fuzzyScore = result.score / 100;
        } else {
          results.set(result.id, {
            id: result.id,
            finalScore: score,
            breakdown: { exactMatch: 0, tfidfScore: 0, fuzzyScore: result.score / 100, semanticScore: 0 },
            matchedTerms: result.matchedTerms.map((m) => m.term),
            metadata: result.metadata,
          });
        }
      }
    }

    // Layer 4: Semantic (embeddings) - usado via EmbeddingService externo
    // Esta camada será chamada separadamente se embeddings estiverem disponíveis

    // Normaliza scores e ordena
    const finalResults = Array.from(results.values())
      .filter((r) => r.finalScore >= minScore)
      .map((r) => ({
        ...r,
        finalScore: Math.min(1, r.finalScore),
      }))
      .sort((a, b) => b.finalScore - a.finalScore)
      .slice(0, limit);

    hybridLogger.debug("Hybrid search complete", { 
      results: finalResults.length,
      topScore: finalResults[0]?.finalScore,
    });

    return finalResults;
  }

  /**
   * Busca híbrida com embeddings externos
   */
  async searchWithEmbeddings(
    query: string,
    queryEmbedding: number[],
    options: HybridSearchOptions = {}
  ): Promise<HybridMatch[]> {
    // Primeiro faz a busca híbrida semânticos
    const baseResults = this.search(query, {
      ...options,
      useLayers: { ...options.useLayers, semantic: false },
    });

    // Calcula similaridade de cosseno com embeddings
    const weights = options.weights || { exact: 0.3, tfidf: 0.3, fuzzy: 0.2, semantic: 0.2 };
    const semanticWeight = weights.semantic || 0.2;

    const results = new Map<string, HybridMatch>();

    // Copia resultados base
    for (const result of baseResults) {
      results.set(result.id, result);
    }

    // Adiciona score semântico
    for (const [id, embedding] of this.embeddingsIndex) {
      const similarity = this.cosineSimilarity(queryEmbedding, embedding);
      
      const existing = results.get(id);
      if (existing) {
        existing.finalScore += similarity * semanticWeight;
        existing.breakdown.semanticScore = similarity;
      } else {
        results.set(id, {
          id,
          finalScore: similarity * semanticWeight,
          breakdown: { exactMatch: 0, tfidfScore: 0, fuzzyScore: 0, semanticScore: similarity },
          matchedTerms: [],
          metadata: this.documents.get(id)?.metadata,
        });
      }
    }

    // Re-ordena e retorna
    return Array.from(results.values())
      .filter((r) => r.finalScore >= (options.minScore || 0.1))
      .sort((a, b) => b.finalScore - a.finalScore)
      .slice(0, options.limit || 20);
  }

  /**
   * Calcula similaridade de cosseno entre dois vetores
   */
  private cosineSimilarity(vec1: number[], vec2: number[]): number {
    if (vec1.length !== vec2.length) return 0;

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < vec1.length; i++) {
      dotProduct += vec1[i] * vec2[i];
      norm1 += vec1[i] * vec1[i];
      norm2 += vec2[i] * vec2[i];
    }

    if (norm1 === 0 || norm2 === 0) return 0;

    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  /**
   * Retorna documento por ID
   */
  getDocument(id: string): HybridDocument | undefined {
    return this.documents.get(id);
  }

  /**
   * Limpa o índice
   */
  clear(): void {
    this.documents.clear();
    this.embeddingsIndex.clear();
    this.tfidfMatcher = new TFIDFMatcher();
    this.fuzzyMatcher = new FuzzyMatcher();
  }
}

/**
 * Singleton global
 */
let globalHybridMatcher: HybridMatcher | null = null;

export function getGlobalHybridMatcher(): HybridMatcher {
  if (!globalHybridMatcher) {
    globalHybridMatcher = new HybridMatcher();
  }
  return globalHybridMatcher;
}
