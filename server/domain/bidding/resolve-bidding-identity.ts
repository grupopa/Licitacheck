/**
 * Bidding Identity Resolver — Compatibility function.
 *
 * This function wraps the Value Object to provide a flat result
 * that matches the legacy interface used by existing consumers.
 *
 * TEMP-COMPAT: This shim exists to ease migration. Once all consumers
 * use BiddingIdentityVO directly, this file should be removed.
 */

import { BiddingIdentityVO } from "./bidding-identity";
import type { BiddingIdentityInput } from "./bidding-identity.types";

/**
 * Legacy-compatible result shape.
 * TEMP-COMPAT — consumers should migrate to BiddingIdentityVO.value directly.
 */
export type PublicBiddingIdentity = {
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
  pncpControlNumber: string | null;
  pncpVisibleTitle: string | null;
  disputeMode: string | null;
  priceRegistration: boolean | null;
  buyerName: string | null;
  buyerUnit: string | null;
  location: string | null;
  proposalStartAt: string | null;
  proposalEndAt: string | null;
  estimatedValue: number | null;
  source: string;
  confidence: string;
  rawCandidates: Array<{ value: string; source: string; confidence: string; reason: string }>;
  publicLabel: string | null;
  publicNumber: string | null;
  publicYear: string | null;
  modality: string | null;
};

/**
 * TEMP-COMPAT shim: resolves a bidding identity from legacy input shape.
 * Consumers should migrate to BiddingIdentityVO.resolve() directly.
 */
export function resolvePublicBiddingIdentity(input: BiddingIdentityInput): PublicBiddingIdentity {
  const vo = BiddingIdentityVO.resolve(input);
  const v = vo.value;

  return {
    publicBiddingLabel: vo.publicBiddingLabel,
    publicBiddingNumber: v.publicBiddingNumber,
    publicBiddingYear: v.publicBiddingYear,
    publicBiddingModality: v.publicBiddingModality,
    publicBiddingType: v.publicBiddingType,
    pncpControlNumber: v.pncpControlNumber,
    pncpVisibleTitle: v.pncpVisibleTitle,
    disputeMode: v.disputeMode,
    priceRegistration: v.priceRegistration,
    buyerName: v.buyerName,
    buyerUnit: v.buyerUnit,
    location: v.location,
    proposalStartAt: v.proposalStartAt,
    proposalEndAt: v.proposalEndAt,
    estimatedValue: v.estimatedValue,
    source: v.source,
    confidence: v.confidence,
    rawCandidates: v.rawCandidates,
    publicLabel: vo.publicBiddingLabel,
    publicNumber: v.publicBiddingNumber,
    publicYear: v.publicBiddingYear,
    modality: v.publicBiddingType ?? v.publicBiddingModality,
  };
}

/**
 * TEMP-COMPAT shim: resolves from analysis fields.
 */
export function resolvePublicBiddingIdentityFromAnalysis(input: {
  publicBiddingLabel?: string | null;
  publicBiddingNumber?: string | null;
  publicBiddingYear?: string | null;
  publicBiddingModality?: string | null;
  publicBiddingType?: string | null;
  publicBiddingIdentitySource?: string | null;
  publicBiddingIdentityConfidence?: string | null;
  pncpControlNumber?: string | null;
  pncpVisibleTitle?: string | null;
  pncpDisputeMode?: string | null;
  pncpPriceRegistration?: boolean | null;
  pncpBuyerName?: string | null;
  pncpBuyerUnit?: string | null;
  pncpLocation?: string | null;
  pncpProposalStartAt?: string | Date | null;
  pncpProposalEndAt?: string | Date | null;
  pncpEstimatedValue?: unknown;
  editalNumber?: string | null;
  sourceReferences?: unknown;
  [key: string]: unknown;
}): PublicBiddingIdentity {
  if (input.publicBiddingLabel && input.publicBiddingIdentityConfidence !== "low") {
    const vo = BiddingIdentityVO.resolve({
      pncpControlNumber: input.pncpControlNumber,
      pncpVisibleTitle: input.pncpVisibleTitle,
      modalidadeNome: input.publicBiddingModality,
      modoDisputaNome: input.pncpDisputeMode,
      priceRegistration: input.pncpPriceRegistration,
      buyerName: input.pncpBuyerName,
      buyerUnit: input.pncpBuyerUnit,
      location: input.pncpLocation,
      proposalStartAt: input.pncpProposalStartAt ? String(input.pncpProposalStartAt) : null,
      proposalEndAt: input.pncpProposalEndAt ? String(input.pncpProposalEndAt) : null,
      estimatedValue: input.pncpEstimatedValue,
    });
    const v = vo.value;
    return {
      publicBiddingLabel: input.publicBiddingLabel,
      publicBiddingNumber: input.publicBiddingNumber ?? null,
      publicBiddingYear: input.publicBiddingYear ?? null,
      publicBiddingModality: input.publicBiddingModality ?? null,
      publicBiddingType: input.publicBiddingType ?? input.publicBiddingModality ?? null,
      pncpControlNumber: input.pncpControlNumber ?? null,
      pncpVisibleTitle: input.pncpVisibleTitle ?? null,
      disputeMode: input.pncpDisputeMode ?? null,
      priceRegistration: input.pncpPriceRegistration ?? null,
      buyerName: input.pncpBuyerName ?? null,
      buyerUnit: input.pncpBuyerUnit ?? null,
      location: input.pncpLocation ?? null,
      proposalStartAt: input.pncpProposalStartAt ? String(input.pncpProposalStartAt) : null,
      proposalEndAt: input.pncpProposalEndAt ? String(input.pncpProposalEndAt) : null,
      estimatedValue: typeof input.pncpEstimatedValue === "number" ? input.pncpEstimatedValue : null,
      source: input.publicBiddingIdentitySource || "manual",
      confidence: input.publicBiddingIdentityConfidence || "medium",
      rawCandidates: [],
      publicLabel: input.publicBiddingLabel,
      publicNumber: input.publicBiddingNumber ?? null,
      publicYear: input.publicBiddingYear ?? null,
      modality: input.publicBiddingType ?? input.publicBiddingModality ?? null,
    };
  }

  return resolvePublicBiddingIdentity({
    title: input.editalNumber,
    sourceReferences: input.sourceReferences,
    pncpControlNumber: input.pncpControlNumber,
    pncpVisibleTitle: input.pncpVisibleTitle,
    modalidadeNome: input.publicBiddingModality,
    modoDisputaNome: input.pncpDisputeMode,
    priceRegistration: input.pncpPriceRegistration,
    buyerName: input.pncpBuyerName,
    buyerUnit: input.pncpBuyerUnit,
    location: input.pncpLocation,
    proposalStartAt: input.pncpProposalStartAt ? String(input.pncpProposalStartAt) : null,
    proposalEndAt: input.pncpProposalEndAt ? String(input.pncpProposalEndAt) : null,
    estimatedValue: input.pncpEstimatedValue,
  });
}

/**
 * TEMP-COMPAT: display function.
 */
export function formatPublicBiddingDisplay(identity: PublicBiddingIdentity): string {
  if (identity.publicBiddingLabel) return identity.publicBiddingLabel;
  if (identity.publicBiddingType) return `${identity.publicBiddingType}: número não identificado`;
  if (identity.publicBiddingModality) return `${identity.publicBiddingModality}: número não identificado`;
  return "Número público não identificado";
}
