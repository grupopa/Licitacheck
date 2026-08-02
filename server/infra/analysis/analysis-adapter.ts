/**
 * AnalysisAdapter — Concrete implementation of AnalysisPort.
 *
 * Wraps the actual analysis-service functions to provide the AnalysisPort interface.
 * This adapter is injected at composition root to break the Radar ↔ Analysis cycle.
 */

import {
  createAnalysis as createAnalysisImpl,
  ingestDocumentFromBuffer as ingestDocumentFromBufferImpl,
  refreshAnalysisSnapshot as refreshAnalysisSnapshotImpl,
  rerunAnalysis as rerunAnalysisImpl,
} from "@/server/services/analysis-service";
import type {
  AnalysisPort,
  CreateAnalysisInput,
  CreateAnalysisResult,
  IngestDocumentInput,
  IngestDocumentResult,
  RefreshSnapshotInput,
  RerunAnalysisInput,
} from "@/server/domain/radar/analysis-port";

export function createAnalysisAdapter(): AnalysisPort {
  return {
    async createAnalysis(input: CreateAnalysisInput): Promise<CreateAnalysisResult> {
      const result = await createAnalysisImpl(input.userId, {
        kind: input.kind,
        caseName: input.caseName,
        agency: input.agency,
        editalNumber: input.editalNumber,
        publicBiddingLabel: input.publicBiddingLabel,
        publicBiddingNumber: input.publicBiddingNumber,
        publicBiddingYear: input.publicBiddingYear,
        publicBiddingModality: input.publicBiddingModality,
        publicBiddingType: input.publicBiddingType,
        publicBiddingIdentitySource: input.publicBiddingIdentitySource,
        publicBiddingIdentityConfidence: input.publicBiddingIdentityConfidence,
        pncpControlNumber: input.pncpControlNumber,
        pncpVisibleTitle: input.pncpVisibleTitle,
        pncpEstimatedValue: input.pncpEstimatedValue,
        pncpProposalStartAt: input.pncpProposalStartAt,
        pncpProposalEndAt: input.pncpProposalEndAt,
        pncpDisputeMode: input.pncpDisputeMode,
        pncpPriceRegistration: input.pncpPriceRegistration,
        pncpBuyerName: input.pncpBuyerName,
        pncpBuyerUnit: input.pncpBuyerUnit,
        pncpLocation: input.pncpLocation,
        pncpRawData: input.pncpRawData as any,
        sessionDate: input.sessionDate,
        competitorCnpj: input.competitorCnpj,
        notes: input.notes,
        skipInitialReport: input.skipInitialReport,
        sourceReferences: input.sourceReferences as any,
      });
      return { id: result.id };
    },

    async ingestDocument(input: IngestDocumentInput): Promise<IngestDocumentResult> {
      const result = await ingestDocumentFromBufferImpl({
        userId: input.userId,
        analysisId: input.analysisId,
        bucket: input.bucket as any,
        originalName: input.originalName,
        mimeType: input.mimeType,
        buffer: input.buffer,
      });
      return {
        id: result.id,
        storagePath: result.storagePath,
        mimeType: result.mimeType,
      };
    },

    async refreshSnapshot(input: RefreshSnapshotInput): Promise<unknown> {
      return refreshAnalysisSnapshotImpl(input.userId, input.analysisId, {
        aiMode: input.aiMode as any,
        requireAiInsight: input.requireAiInsight,
        skipAiLab: input.skipAiLab,
      });
    },

    async rerunAnalysis(input: RerunAnalysisInput): Promise<unknown> {
      return rerunAnalysisImpl(input.userId, input.analysisId);
    },
  };
}
