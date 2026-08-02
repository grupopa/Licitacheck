/**
 * AnalysisPort — Contract defining what Radar needs from Analysis.
 *
 * This interface breaks the circular dependency between Radar and Analysis.
 * Radar depends on this contract (interface), not on the concrete AnalysisService.
 * The concrete implementation is injected at composition root.
 *
 * Domain rule: Radar orchestration should not know about Analysis internals.
 */

// ─── Input Types ────────────────────────────────────────────────────────────

export type CreateAnalysisInput = {
  userId: string;
  kind?: "COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT";
  caseName: string;
  agency: string;
  editalNumber: string;
  publicBiddingLabel?: string | null;
  publicBiddingNumber?: string | null;
  publicBiddingYear?: string | null;
  publicBiddingModality?: string | null;
  publicBiddingType?: string | null;
  publicBiddingIdentitySource?: string | null;
  publicBiddingIdentityConfidence?: string | null;
  pncpControlNumber?: string | null;
  pncpVisibleTitle?: string | null;
  pncpEstimatedValue?: number | string | null;
  pncpProposalStartAt?: string | Date | null;
  pncpProposalEndAt?: string | Date | null;
  pncpDisputeMode?: string | null;
  pncpPriceRegistration?: boolean | null;
  pncpBuyerName?: string | null;
  pncpBuyerUnit?: string | null;
  pncpLocation?: string | null;
  pncpRawData?: unknown;
  sessionDate: string;
  competitorCnpj?: string;
  notes?: string;
  skipInitialReport?: boolean;
  sourceReferences?: Array<Record<string, unknown>>;
};

export type IngestDocumentInput = {
  userId: string;
  analysisId: string;
  bucket: string;
  originalName: string;
  mimeType?: string;
  buffer: Buffer;
};

export type RefreshSnapshotInput = {
  userId: string;
  analysisId: string;
  aiMode?: string;
  requireAiInsight?: boolean;
  skipAiLab?: boolean;
};

export type RerunAnalysisInput = {
  userId: string;
  analysisId: string;
};

// ─── Output Types ───────────────────────────────────────────────────────────

export type CreateAnalysisResult = {
  id: string;
};

export type IngestDocumentResult = {
  id: string;
  storagePath: string;
  mimeType: string;
};

// ─── Port Interface ─────────────────────────────────────────────────────────

export interface AnalysisPort {
  /**
   * Creates a new analysis for an opportunity.
   */
  createAnalysis(input: CreateAnalysisInput): Promise<CreateAnalysisResult>;

  /**
   * Ingests a document into an existing analysis.
   */
  ingestDocument(input: IngestDocumentInput): Promise<IngestDocumentResult>;

  /**
   * Refreshes the analysis snapshot (report).
   */
  refreshSnapshot(input: RefreshSnapshotInput): Promise<unknown>;

  /**
   * Reruns the analysis from scratch.
   */
  rerunAnalysis(input: RerunAnalysisInput): Promise<unknown>;
}
