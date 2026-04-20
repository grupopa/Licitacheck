import { z } from "zod";

import {
  DecisionFinal,
  EvidenceType,
  OpportunityClassification,
  ReviewFlagType,
  RiskLevel,
  RiskType
} from "@/src/modules/decision-engine/domain/decision.enums";

export const decisionSourceTypeSchema = z.enum(["edital", "item", "lote", "oportunidade"]);

export const decisionEngineInputSchema = z.object({
  analysisId: z.string().trim().min(1).optional(),
  sourceType: decisionSourceTypeSchema.optional(),
  rawText: z.string().optional(),
  summary: z.string().optional(),
  objectDescription: z.string().optional(),
  organName: z.string().optional(),
  modality: z.string().optional(),
  estimatedValue: z.number().finite().nullable().optional(),
  deliveryLocation: z.string().nullable().optional(),
  deadlines: z
    .object({
      proposal: z.string().nullable().optional(),
      session: z.string().nullable().optional(),
      delivery: z.string().nullable().optional()
    })
    .optional(),
  companyContext: z
    .object({
      companyName: z.string().optional(),
      cnpj: z.string().optional(),
      businessProfile: z.array(z.string()).optional(),
      preferredCategories: z.array(z.string()).optional(),
      forbiddenCategories: z.array(z.string()).optional(),
      capabilities: z.array(z.string()).optional(),
      documentsAvailable: z.array(z.string()).optional(),
      commercialConstraints: z
        .object({
          minMarginPercent: z.number().finite().nullable().optional(),
          maxDeliveryDays: z.number().finite().nullable().optional(),
          requiresManufacturerSupport: z.boolean().nullable().optional()
        })
        .optional()
    })
    .optional(),
  extractedRequirements: z.array(z.string()).optional(),
  extractedDocuments: z.array(z.string()).optional(),
  extractedRisks: z.array(z.string()).optional(),
  signals: z
    .object({
      commercialScore: z.number().finite().nullable().optional(),
      technicalScore: z.number().finite().nullable().optional(),
      documentalScore: z.number().finite().nullable().optional(),
      strategicScore: z.number().finite().nullable().optional(),
      clarificationCount: z.number().int().nullable().optional(),
      impugnationCount: z.number().int().nullable().optional(),
      missingQuantityCount: z.number().int().nullable().optional(),
      requirementCount: z.number().int().nullable().optional(),
      competitionLevel: z.string().nullable().optional(),
      hasMarketEvidence: z.boolean().nullable().optional(),
      sourceNotes: z.array(z.string()).optional()
    })
    .optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
});

export const decisionScoreBreakdownSchema = z.object({
  opportunityScore: z.number().min(0).max(100),
  riskScore: z.number().min(0).max(100),
  adherenceScore: z.number().min(0).max(100),
  technicalScore: z.number().min(0).max(100).optional(),
  documentalScore: z.number().min(0).max(100).optional(),
  commercialScore: z.number().min(0).max(100).optional(),
  strategicScore: z.number().min(0).max(100).optional()
});

export const decisionEngineOutputSchema = z.object({
  version: z.string().min(1),
  generatedAt: z.string().min(1),
  decision: z.enum(DecisionFinal),
  classification: z.enum(OpportunityClassification),
  score: decisionScoreBreakdownSchema,
  headline: z.string(),
  subheadline: z.string(),
  commercialVerdict: z.string(),
  executiveMessage: z.string(),
  nextAction: z.string(),
  actionableChecks: z.array(z.string()),
  additionalInsights: z.array(z.string()),
  riskHighlights: z.array(z.string()),
  executiveSummary: z.string(),
  mainReasons: z.array(z.string()),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  risks: z.array(
    z.object({
      id: z.string(),
      type: z.enum(RiskType),
      level: z.enum(RiskLevel),
      title: z.string(),
      description: z.string(),
      affectedArea: z.string().optional(),
      recommendation: z.string().optional()
    })
  ),
  evidences: z.array(
    z.object({
      id: z.string(),
      type: z.enum(EvidenceType),
      title: z.string(),
      description: z.string(),
      sourceExcerpt: z.string().optional(),
      weight: z.number().optional()
    })
  ),
  reviewFlags: z.array(
    z.object({
      id: z.string(),
      type: z.enum(ReviewFlagType),
      title: z.string(),
      description: z.string(),
      mandatory: z.boolean()
    })
  ),
  alerts: z.array(z.string()),
  recommendation: z.object({
    nextStep: z.string(),
    actionSummary: z.string(),
    requiresHumanReview: z.boolean(),
    recommendedPriority: z.enum(["baixa", "media", "alta", "critica"]).optional()
  }),
  confidence: z.number().min(0).max(100),
  sourceType: z.string().optional(),
  analysisId: z.string().optional(),
  debug: z
    .object({
      usedMock: z.boolean(),
      notes: z.array(z.string()).optional()
    })
    .optional()
});
