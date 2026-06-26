// Shared UI components barrel export
// Re-export all shared components for convenient imports

export { DeadlineCounter, getDeadlineUrgency, getDeadlineLabel } from "./deadline-counter";
export type { DeadlineUrgency, DeadlineCounterProps } from "./deadline-counter";

export { ReadinessBar, computeReadinessLevel } from "./readiness-bar";
export type { ReadinessLevel, ReadinessBarProps } from "./readiness-bar";

export { OpportunityCardV2, OpportunityCardV2Skeleton } from "./opportunity-card-v2";
export type { OpportunityCardV2Props } from "./opportunity-card-v2";

export { ExecutiveSummary } from "./executive-summary";
export type {
  ExecutiveSummaryDecision,
  ExecutiveSummaryProps,
  ReadinessItem,
} from "./executive-summary";
