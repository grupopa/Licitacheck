/**
 * City Detection Utilities
 * 
 * Detects when a search query looks like a city name and provides
 * smart suggestions for city-based filtering.
 */

// Common Brazilian state abbreviations
const UF_ABBREVIATIONS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO"
]);

// Common city prefixes/suffixes that indicate city search
const CITY_INDICATORS = [
  /^(?:cidade|cidade\s+de|municipio|mun\.|município|prefeitura|prefeitura\s+de)\s+/i,
  /\s+(?:\/\s*[A-Z]{2})$/,  // "São Paulo / SP"
  /\s+[-–]\s+[A-Z]{2}$/     // "São Paulo – SP"
];

// Patterns that suggest this is NOT a city search
const NOT_CITY_PATTERNS = [
  /\b(?:pregao|pregão|edital|licitacao|licitação|contratacao|contratação|aquisicao|aquisição)\b/i,
  /\b(?:servico|serviço|produto|material|equipamento|software|hardware)\b/i,
  /\b(?:empresa|fornecedor|ornecedor|contratada|vencedora)\b/i,
  /\b(?:lei|decreto|portaria|norma|regulamento)\b/i,
  /\d{4,}/,  // Contains 4+ digits (likely CATMAT, CNPJ, etc.)
  /[A-Z]{4,}/  // Contains 4+ uppercase letters (likely acronym)
];

export type CityDetectionResult = {
  isLikelyCity: boolean;
  confidence: 'high' | 'medium' | 'low';
  detectedCity: string | null;
  detectedUf: string | null;
  reason: string;
};

/**
 * Analyzes a search query to determine if it looks like a city name
 */
export function detectCityQuery(query: string): CityDetectionResult {
  const trimmed = query.trim();
  
  if (trimmed.length < 2) {
    return {
      isLikelyCity: false,
      confidence: 'low',
      detectedCity: null,
      detectedUf: null,
      reason: 'Query muito curta'
    };
  }

  // Check for explicit city indicators
  for (const pattern of CITY_INDICATORS) {
    const match = trimmed.match(pattern);
    if (match) {
      const city = trimmed.replace(pattern, '').trim();
      if (city.length >= 2) {
        return {
          isLikelyCity: true,
          confidence: 'high',
          detectedCity: city,
          detectedUf: null,
          reason: 'Prefixo de cidade detectado'
        };
      }
    }
  }

  // Check for "City / UF" or "City - UF" pattern
  const ufSuffixMatch = trimmed.match(/^(.+?)\s*[\/–-]\s*([A-Z]{2})$/);
  if (ufSuffixMatch) {
    const [, city, uf] = ufSuffixMatch;
    if (UF_ABBREVIATIONS.has(uf)) {
      return {
        isLikelyCity: true,
        confidence: 'high',
        detectedCity: city!.trim(),
        detectedUf: uf,
        reason: 'Cidade + UF detectados'
      };
    }
  }

  // Check for NOT city patterns
  for (const pattern of NOT_CITY_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        isLikelyCity: false,
        confidence: 'high',
        detectedCity: null,
        detectedUf: null,
        reason: 'Contém termos de licitação/produto'
      };
    }
  }

  // Heuristic: If it's 2-3 words, each starting with uppercase, and no common licitação terms
  const words = trimmed.split(/\s+/);
  if (words.length >= 2 && words.length <= 4) {
    const allCapitalized = words.every(w => /^[A-ZÀ-Ú]/.test(w));
    const hasNoLicenseTerms = !words.some(w => 
      /^(?:de|do|da|dos|das|para|com|em|no|na)$/i.test(w)
    );
    
    if (allCapitalized && hasNoLicenseTerms) {
      return {
        isLikelyCity: true,
        confidence: 'medium',
        detectedCity: trimmed,
        detectedUf: null,
        reason: 'Nome com múltiplas palavras maiúsculas (possível cidade)'
      };
    }
  }

  // Single word, capitalized, not too long
  if (words.length === 1 && /^[A-ZÀ-Ú][a-zà-ú]+$/.test(trimmed) && trimmed.length >= 4) {
    return {
      isLikelyCity: false,
      confidence: 'low',
      detectedCity: null,
      detectedUf: null,
      reason: 'Uma palavra apenas (pode ser cidade ou produto)'
    };
  }

  return {
    isLikelyCity: false,
    confidence: 'low',
    detectedCity: null,
    detectedUf: null,
    reason: 'Não identificado como cidade'
  };
}

/**
 * Extracts city and UF from a search query
 */
export function extractCityAndUf(query: string): { city: string; uf: string | null } | null {
  const detection = detectCityQuery(query);
  
  if (detection.isLikelyCity && detection.detectedCity) {
    return {
      city: detection.detectedCity,
      uf: detection.detectedUf
    };
  }
  
  return null;
}
