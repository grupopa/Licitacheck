/**
 * Email Module — Decomposed email services for Radar.
 *
 * Each file has a single responsibility:
 * - digest-builder.ts: types, date/time helpers, constants
 * - email-renderer.ts: HTML/text rendering (pure, no Prisma)
 * - notification-queue.ts: queue processing, locks, dedup, retries
 * - opportunity-matcher.ts: scored selection, personalization, Prisma queries
 * - whatsapp-service.ts: WhatsApp alerts (delegates to existing service)
 */

// Types and helpers
export type {
  OpportunityEmailMode,
  CandidateRow,
  ScoredOpportunity,
  DispatchSummary,
  OpportunitySelectionResult,
  RankedOpportunityCandidate,
  OpportunityEmailDispatchResult,
  OpportunityEmailDispatchDiagnostics,
} from "./digest-builder";

export {
  mapDeliveryType,
  normalizeDeliveryMode,
  buildDispatchDiagnostic,
  buildWindow,
  isScheduledWindowDue,
  getSaoPauloDateParts,
  addDays,
  resolveUrgency,
} from "./digest-builder";

// Rendering
export {
  buildEmailForMode,
} from "./email-renderer";

export type {
  RenderedEmail,
} from "./email-renderer";

// Queue
export {
  acquireJobLock,
  finishJobLock,
  buildDedupKey,
  processOpportunityEmailQueue,
  recoverExpiredProcessingDeliveries,
} from "./notification-queue";

export type {
  JobLockResult,
} from "./notification-queue";

// Matching
export {
  selectScoredOpportunitiesForUser,
  filterAlreadyDeliveredItems,
  mapScoredOpportunity,
} from "./opportunity-matcher";
