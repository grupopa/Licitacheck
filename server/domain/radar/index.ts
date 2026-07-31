/**
 * Radar Domain Module — Pure business rules.
 *
 * This module contains only domain logic with zero external dependencies
 * (no Prisma, no HTTP, no Next.js). All functions are pure and testable.
 */

// Normalization
export {
  removeAccents,
  normalizeSearchText,
  normalizeCnpj,
  normalizeNoticeNumber,
  normalizeProcessNumber,
  normalizeAgencyName,
  normalizeModalityName,
  normalizeObjectText,
  extractImportantObjectTokens,
  tokenOverlapSimilarity,
  compareOpportunityObjects,
  classifyOpportunityDuplicate,
} from "./normalization";

export type {
  DuplicateMatchKind,
  OpportunityDuplicateCandidate,
  OpportunityDuplicateMatch,
} from "./normalization";

// Fit Scoring
export {
  normalizeRadarLooseText,
  extractRadarFitTokens,
  buildRadarOpportunityFitContext,
  evaluateRadarOpportunityFit,
  buildRadarOpportunityDecision,
} from "./fit-scoring";

export type {
  RadarOpportunityFitContext,
  RadarOpportunityFitInput,
  RadarOpportunityFitTier,
  RadarOpportunityFitResult,
  RadarOpportunityDecisionAction,
  RadarOpportunityDecisionResult,
} from "./fit-scoring";

// Item Normalization
export {
  detectRequirementFlags,
  parseBrazilianNumber,
  summarizeNormalizedItems,
  normalizePcpOpportunityItem,
} from "./items-domain";

export type {
  RequirementFlags,
  NormalizedOpportunityItem,
  ItemSummary,
} from "./items-domain";

// Utils
export {
  isRecord,
  parsePncpDateTime,
  sanitizeShortText,
  sanitizeLongText,
  parseIntegerLike,
  parseNumberLike,
  normalizeTextOrNull,
  toEstimatedCents,
  parseNumeroControlePncp,
  sanitizePublicStatus,
  formatPncpDate,
  escapeSqlLikePattern,
} from "./utils";

// AnalysisPort — Contract for Radar ↔ Analysis dependency
export type {
  AnalysisPort,
  CreateAnalysisInput,
  IngestDocumentInput,
  RefreshSnapshotInput,
  RerunAnalysisInput,
} from "./analysis-port";
