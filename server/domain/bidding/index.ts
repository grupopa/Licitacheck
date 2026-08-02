/**
 * Bidding Identity Domain Module.
 *
 * Canonical representation of public bidding identity.
 * Consumed by Radar, Analysis, Proposals, and API layers.
 */

export { BiddingIdentityVO } from "./bidding-identity";
export type {
  BiddingIdentity,
  BiddingIdentityCandidate,
  BiddingIdentityConfidence,
  BiddingIdentityInput,
  BiddingIdentityResolutionResult,
  BiddingIdentitySource,
} from "./bidding-identity.types";
export { findPattern, FULL_PATTERNS } from "./bidding-identity.patterns";
export type { PatternMatch } from "./bidding-identity.patterns";
