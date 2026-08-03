/**
 * Relevance Classifier for Mining & Environmental Opportunities.
 *
 * Scores tender objects based on keyword presence with weighted tiers,
 * applies penalties for clearly unrelated subjects, and classifies
 * the final relevance level.
 */

import { normalizeText } from "./normalizer";
import type { RelevanceLevel } from "./types";

// ---------------------------------------------------------------------------
// Keyword tiers (weight → keywords)
// ---------------------------------------------------------------------------

const TIER_10: string[] = [
  "anm",
  "agencia nacional de mineracao",
  "licenciamento minerario",
  "guia de utilizacao",
  "alvara de pesquisa",
  "plano de fechamento de mina",
  "registro de extracao"
];

const TIER_8: string[] = [
  "prad",
  "prada",
  "plano de recuperacao de area degradada",
  "recuperacao de area degradada",
  "outorga de poco",
  "poco artesiano",
  "outorga de uso de agua"
];

const TIER_6: string[] = [
  "licenca ambiental",
  "licenciamento ambiental",
  "estudo ambiental",
  "relatorio ambiental",
  "controle ambiental",
  "estudos ambientais para mineracao"
];

const TIER_5: string[] = [
  "cadastro ambiental rural",
  "plano de atendimento ambiental",
  "relatorio anual de lavra"
];

// Terms that need word boundary matching (not substring)
const TIER_5_WORD_BOUNDARY: string[] = [
  "car",  // Must match "CAR" as whole word, not "carro"
  "pae"   // Must match "PAE" as whole word, not "paes"
];

const TIER_3: string[] = [
  "consultoria ambiental",
  "engenharia ambiental",
  "geologia",
  "hidrogeologia",
  "consultoria ambiental mineraria"
];

// ---------------------------------------------------------------------------
// Penalty terms (clearly unrelated)
// ---------------------------------------------------------------------------

const PENALTY_TERMS: string[] = [
  "coleta de lixo urbano",
  "jardinagem",
  "poda de arvores",
  "limpeza urbana",
  "educacao ambiental generica",
  "residuos hospitalares",
  "coleta seletiva",
  "servicos de dedetizacao",
  "locacao de cacambas",
  "varricao",
  "paisagismo"
];

// ---------------------------------------------------------------------------
// Protection terms — if present, do NOT apply penalty
// ---------------------------------------------------------------------------

const PROTECTION_TERMS: string[] = [
  "prad",
  "prada",
  "mineracao",
  "anm",
  "agencia nacional de mineracao",
  "licenca ambiental",
  "licenciamento ambiental",
  "outorga",
  "poco artesiano",
  "car",
  "cadastro ambiental rural",
  "recuperacao de area degradada"
];

// ---------------------------------------------------------------------------
// All monitored keywords (exported for use in search params)
// ---------------------------------------------------------------------------

export const MINING_ENVIRONMENTAL_KEYWORDS: string[] = [
  "Agência Nacional de Mineração",
  "ANM",
  "licenciamento ambiental",
  "licença ambiental",
  "licenciamento minerário",
  "PRAD",
  "PRADA",
  "plano de recuperação de área degradada",
  "recuperação de área degradada",
  "CAR",
  "Cadastro Ambiental Rural",
  "outorga de poço artesiano",
  "outorga de uso de água",
  "poço artesiano",
  "guia de utilização",
  "alvará de pesquisa",
  "plano de fechamento de mina",
  "PAE",
  "registro de extração",
  "relatório anual de lavra",
  "consultoria ambiental minerária",
  "estudos ambientais para mineração"
];

// ---------------------------------------------------------------------------
// Scoring engine
// ---------------------------------------------------------------------------

export type ClassificationResult = {
  score: number;
  level: RelevanceLevel;
  matchedKeywords: string[];
  penalties: string[];
};

export function classifyTenderRelevance(objetoRaw: string): ClassificationResult {
  const text = normalizeText(objetoRaw);
  let score = 0;
  const matchedKeywords: string[] = [];
  const penalties: string[] = [];

  // Score each tier
  score += scoreTier(text, TIER_10, 10, matchedKeywords);
  score += scoreTier(text, TIER_8, 8, matchedKeywords);
  score += scoreTier(text, TIER_6, 6, matchedKeywords);
  score += scoreTier(text, TIER_5, 5, matchedKeywords);
  score += scoreTierWordBoundary(text, TIER_5_WORD_BOUNDARY, 5, matchedKeywords);
  score += scoreTier(text, TIER_3, 3, matchedKeywords);

  // Apply penalties only if no protection term is present
  const hasProtection = PROTECTION_TERMS.some((term) => text.includes(term));

  if (!hasProtection) {
    for (const penalty of PENALTY_TERMS) {
      if (text.includes(penalty)) {
        score -= 5;
        penalties.push(penalty);
      }
    }
  }

  // Ensure score doesn't go below 0
  score = Math.max(0, score);

  // Classify level
  let level: RelevanceLevel;
  if (score >= 10) level = "alta";
  else if (score >= 6) level = "media";
  else if (score >= 3) level = "baixa";
  else level = "ignorar";

  return { score, level, matchedKeywords, penalties };
}

function scoreTier(
  text: string,
  keywords: string[],
  weight: number,
  matched: string[]
): number {
  let tierScore = 0;
  for (const kw of keywords) {
    if (text.includes(kw)) {
      tierScore += weight;
      matched.push(kw);
    }
  }
  return tierScore;
}

function scoreTierWordBoundary(
  text: string,
  keywords: string[],
  weight: number,
  matched: string[]
): number {
  let tierScore = 0;
  for (const kw of keywords) {
    // Use word boundary regex to avoid false matches (e.g., "car" in "carro")
    const regex = new RegExp(`\\b${kw}\\b`, "i");
    if (regex.test(text)) {
      tierScore += weight;
      matched.push(kw);
    }
  }
  return tierScore;
}

// ---------------------------------------------------------------------------
// Quick check: is this text potentially relevant? (fast pre-filter)
// ---------------------------------------------------------------------------

const ALL_POSITIVE_TERMS = [...TIER_10, ...TIER_8, ...TIER_6, ...TIER_5, ...TIER_5_WORD_BOUNDARY, ...TIER_3];

export function isPotentiallyRelevant(objetoRaw: string): boolean {
  const text = normalizeText(objetoRaw);
  return ALL_POSITIVE_TERMS.some((term) => text.includes(term));
}
