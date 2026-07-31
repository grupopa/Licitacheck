/**
 * AnalysisPort — Contract defining what Radar needs from Analysis.
 *
 * This interface breaks the circular dependency between Radar and Analysis.
 * Radar depends on this contract (interface), not on the concrete AnalysisService.
 * The concrete implementation is injected at composition root.
 *
 * Domain rule: Radar orchestration should not know about Analysis internals.
 * It only needs to:
 * 1. Create an analysis
 * 2. Ingest documents
 * 3. Refresh snapshots
 * 4. Rerun analysis
 */

export type CreateAnalysisInput = {
  userId: string;
  kind: string;
  caseName?: string;
  agency?: string;
  editalNumber?: string;
  sessionDate?: string;
  sourceReferences?: unknown;
  objectSummary?: string;
  publicBiddingIdentity?: Record<string, unknown>;
};

export type IngestDocumentInput = {
  analysisId: string;
  fileName: string;
  buffer: Buffer;
  mimeType: string;
  bucket?: string;
};

export type RefreshSnapshotInput = {
  analysisId: string;
  userId: string;
};

export type RerunAnalysisInput = {
  analysisId: string;
  userId: string;
};

/**
 * Port interface — Radar calls these methods to interact with Analysis.
 * Implementations are injected at composition root (not directly imported).
 */
export interface AnalysisPort {
  /**
   * Creates a new analysis for an opportunity.
   */
  createAnalysis(input: CreateAnalysisInput): Promise<{ id: string }>;

  /**
   * Ingests a document into an existing analysis.
   */
  ingestDocument(input: IngestDocumentInput): Promise<{ documentId: string }>;

  /**
   * Refreshes the analysis snapshot (report).
   */
  refreshSnapshot(input: RefreshSnapshotInput): Promise<void>;

  /**
   * Reruns the analysis from scratch.
   */
  rerunAnalysis(input: RerunAnalysisInput): Promise<void>;
}
