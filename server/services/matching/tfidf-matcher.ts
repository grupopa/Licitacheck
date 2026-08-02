/**
 * TF-IDF Matcher - Inspirado no radar-licitacoes (luuuuan)
 * 
 * Implementa busca por TF-IDF (Term Frequency-Inverse Document Frequency)
 * como fallback/complemento à busca semântica por embeddings.
 */

import { logger } from "@/server/infra/logging/logger";

const matcherLogger = logger.child({ scope: "tfidf-matcher" });

export interface TFIDFDocument {
  id: string;
  text: string;
  metadata?: Record<string, any>;
}

export interface TFIDFMatch {
  id: string;
  score: number;
  matchedTerms: string[];
  metadata?: Record<string, any>;
}

/**
 * Normaliza texto para matching
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove acentos
    .replace(/[^\w\s]/g, " ") // Remove pontuação
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Tokeniza texto em palavras
 */
function tokenize(text: string): string[] {
  const normalized = normalizeText(text);
  const tokens = normalized.split(/\s+/).filter((t) => t.length > 2);
  
  // Remove stopwords comuns
  const stopwords = new Set([
    "o", "a", "os", "as", "um", "uma", "de", "do", "da", "dos", "das",
    "em", "no", "na", "nos", "nas", "para", "com", "sem", "por", "ao",
    "e", "ou", "que", "se", "como", "mais", "menos", "muito", "pouco",
    "sobre", "entre", "ate", "desde", "apos", "antes", "durante",
  ]);
  
  return tokens.filter((t) => !stopwords.has(t));
}

/**
 * Calcula Term Frequency (TF) de cada termo no documento
 */
function calculateTF(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  const totalTerms = tokens.length;
  
  for (const token of tokens) {
    tf.set(token, (tf.get(token) || 0) + 1);
  }
  
  // Normaliza pela quantidade total de termos
  for (const [term, count] of tf.entries()) {
    tf.set(term, count / totalTerms);
  }
  
  return tf;
}

/**
 * Calcula Inverse Document Frequency (IDF) de cada termo no corpus
 */
function calculateIDF(documents: TFIDFDocument[]): Map<string, number> {
  const idf = new Map<string, number>();
  const docCount = documents.length;
  const termDocCount = new Map<string, number>();
  
  // Conta em quantos documentos cada termo aparece
  for (const doc of documents) {
    const tokens = new Set(tokenize(doc.text));
    for (const token of tokens) {
      termDocCount.set(token, (termDocCount.get(token) || 0) + 1);
    }
  }
  
  // Calcula IDF: log(N / df)
  for (const [term, df] of termDocCount.entries()) {
    idf.set(term, Math.log(docCount / df));
  }
  
  return idf;
}

/**
 * Calcula vetor TF-IDF de um documento
 */
function calculateTFIDF(
  tokens: string[],
  idf: Map<string, number>
): Map<string, number> {
  const tf = calculateTF(tokens);
  const tfidf = new Map<string, number>();
  
  for (const [term, tfValue] of tf.entries()) {
    const idfValue = idf.get(term) || 0;
    tfidf.set(term, tfValue * idfValue);
  }
  
  return tfidf;
}

/**
 * Calcula similaridade de cosseno entre dois vetores TF-IDF
 */
function cosineSimilarity(
  vec1: Map<string, number>,
  vec2: Map<string, number>
): number {
  let dotProduct = 0;
  let norm1 = 0;
  let norm2 = 0;
  
  // Dot product
  for (const [term, value1] of vec1.entries()) {
    const value2 = vec2.get(term) || 0;
    dotProduct += value1 * value2;
  }
  
  // Normas
  for (const value of vec1.values()) {
    norm1 += value * value;
  }
  for (const value of vec2.values()) {
    norm2 += value * value;
  }
  
  if (norm1 === 0 || norm2 === 0) return 0;
  
  return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
}

/**
 * Busca TF-IDF
 */
export class TFIDFMatcher {
  private idf: Map<string, number> | null = null;
  private documents: TFIDFDocument[] = [];
  
  /**
   * Indexa documentos para busca
   */
  indexDocuments(documents: TFIDFDocument[]): void {
    matcherLogger.info(`Indexing ${documents.length} documents for TF-IDF`);
    
    this.documents = documents;
    this.idf = calculateIDF(documents);
    
    matcherLogger.info("TF-IDF indexing complete");
  }
  
  /**
   * Busca documentos similares à query
   */
  search(query: string, options: { limit?: number; minScore?: number } = {}): TFIDFMatch[] {
    const { limit = 20, minScore = 0.1 } = options;
    
    if (!this.idf || this.documents.length === 0) {
      matcherLogger.warn("TF-IDF index not initialized");
      return [];
    }
    
    const queryTokens = tokenize(query);
    const queryTFIDF = calculateTFIDF(queryTokens, this.idf);
    
    const results: TFIDFMatch[] = [];
    
    for (const doc of this.documents) {
      const docTokens = tokenize(doc.text);
      const docTFIDF = calculateTFIDF(docTokens, this.idf);
      
      const score = cosineSimilarity(queryTFIDF, docTFIDF);
      
      if (score >= minScore) {
        // Identifica termos que matcharam
        const matchedTerms = queryTokens.filter((term) =>
          docTokens.includes(term)
        );
        
        results.push({
          id: doc.id,
          score,
          matchedTerms: [...new Set(matchedTerms)],
          metadata: doc.metadata,
        });
      }
    }
    
    // Ordena por score decrescente
    results.sort((a, b) => b.score - a.score);
    
    return results.slice(0, limit);
  }
  
  /**
   * Busca com boost para termos específicos
   */
  searchWithBoost(
    query: string,
    boostTerms: Record<string, number>,
    options: { limit?: number; minScore?: number } = {}
  ): TFIDFMatch[] {
    const results = this.search(query, options);
    
    // Aplica boost baseado em termos específicos
    for (const result of results) {
      let boost = 1.0;
      
      for (const term of result.matchedTerms) {
        if (boostTerms[term]) {
          boost *= boostTerms[term];
        }
      }
      
      result.score *= boost;
    }
    
    // Re-ordena após boost
    results.sort((a, b) => b.score - a.score);
    
    return results;
  }
}

/**
 * Singleton global
 */
let globalMatcher: TFIDFMatcher | null = null;

export function getGlobalTFIDFMatcher(): TFIDFMatcher {
  if (!globalMatcher) {
    globalMatcher = new TFIDFMatcher();
  }
  return globalMatcher;
}
