import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { finalDecisionV2Schema } from "@/lib/final-decision";

const DEFAULT_AI_CAUTION_NOTE =
  "Leitura assistiva gerada por IA. Valide os pontos críticos no edital oficial, anexos e documentos internos antes de protocolar proposta.";

export const editalStructuredAnalysisSchema = z.object({
  resumo: z.object({
    orgao: z.string().nullable(),
    numero_edital: z.string().nullable(),
    modalidade: z.string().nullable(),
    objeto: z.string().nullable(),
    valor_estimado: z.string().nullable(),
    criterio_julgamento: z.string().nullable(),
    modo_disputa: z.string().nullable(),
    plataforma: z.string().nullable()
  }),
  execucao: z.string().min(1),
  prazos: z.object({
    data_inicio_propostas: z.string().nullable(),
    data_fim_propostas: z.string().nullable(),
    data_sessao: z.string().nullable()
  }),
  classificacao: z.object({
    exclusivo_me_epp: z.string().nullable(),
    dividido_itens: z.string().nullable()
  }),
  analise: z.object({
    pontos_criticos: z.array(z.string()),
    pontos_favoraveis: z.array(z.string()),
    lacunas: z.array(z.string())
  }),
  decisao: finalDecisionV2Schema
});

export const aiAnalysisInsightSchema = z.object({
  provider: z.enum(["ollama", "gemini", "groq", "deepseek", "openai"]),
  model: z.string().min(1),
  generatedAt: z.string().min(1),
  inputHash: z.string().min(16).max(128).optional(),
  executiveHeadline: z.string().min(1).optional(),
  executiveSummary: z.string().min(1),
  fullReport: z.preprocess(
    (value) => (typeof value === "string" && value.trim() ? value : undefined),
    z.string().min(1).optional()
  ),
  structuredAnalysis: editalStructuredAnalysisSchema.optional(),
  finalDecision: finalDecisionV2Schema.optional(),
  difficultyLevel: z.enum(["BAIXO", "MEDIO", "ALTO"]).optional(),
  riskOutlook: z.string().min(1).optional(),
  evidenceHighlights: z.array(z.string()).optional(),
  criticalFindings: z.array(z.string()),
  manualReviewFocus: z.array(z.string()),
  appealSupportPoints: z.array(z.string()),
  nextSteps: z.array(z.string()),
  professionalReport: z.record(z.string(), z.unknown()).optional(),
  sectionAnalyses: z
    .array(
      z.object({
        section: z.string().min(1),
        status: z.enum(["OK", "ATENCAO", "RISCO", "INSUFICIENTE"]).optional(),
        confidence: z.number().min(0).max(1),
        summary: z.string().min(1),
        evidence: z.array(z.string())
      })
    )
    .max(15)
    .optional(),
  cautionNote: z.preprocess(
    (value) => (typeof value === "string" && value.trim() ? value : DEFAULT_AI_CAUTION_NOTE),
    z.string().min(1)
  ),
  generalInfo: z
    .object({
      objeto: z.string().min(1),
      orgao: z.string().min(1),
      modalidade: z.string().min(1),
      data: z.string().min(1),
      valorEstimado: z.string().min(1)
    })
    .optional(),
  finalScore: z.number().min(0).max(100).optional(),
  scoreBreakdown: z
    .object({
      compatibilidade: z.number().min(0).max(20),
      complexidade: z.number().min(0).max(15),
      habilitacao: z.number().min(0).max(15),
      margem: z.number().min(0).max(20),
      concorrencia: z.number().min(0).max(10),
      riscoJuridico: z.number().min(0).max(10),
      operacional: z.number().min(0).max(10)
    })
    .optional(),
  criticalAlerts: z.array(z.string()).optional(),
  pointsOfAttention: z.array(z.string()).optional(),
  technicalAnalysis: z.string().min(1).optional(),
  commercialViability: z.string().min(1).optional(),
  strategy: z.string().min(1).optional(),
  nonParticipationReasons: z.array(z.string()).optional(),
  finalConclusion: z.string().min(1).optional(),
  extractedSignals: z
    .object({
      objectSummary: z.string().min(1),
      technicalComplexity: z.enum(["high", "medium", "low"]),
      criticalRequirements: z.array(z.string()),
      deadlines: z.array(z.string()),
      qualificationRisks: z.array(z.string()),
      operationalRisks: z.array(z.string()),
      legalRisks: z.array(z.string()),
      targetingSignals: z.array(z.string()),
      estimatedMargin: z.enum(["high", "medium", "low"]),
      estimatedCompetition: z.enum(["high", "medium", "low"])
  })
    .optional(),
  datasImportantes: z.array(z.string()).optional(),
  valoresEConceitosFinanceiros: z.array(z.string()).optional(),
  documentosHabilitacao: z.array(z.string()).optional(),
  declaracoesObrigatorias: z.array(z.string()).optional(),
  riscosPrincipais: z.array(z.string()).optional(),
  recomendacoes: z.array(z.string()).optional()
});

const opportunityObjectDiagnosticsSchema = z.object({
  readabilityLevel: z.enum(["LOW", "MEDIUM", "HIGH"]),
  clarityScore: z.number().int().min(0).max(100),
  summary: z.string().min(1),
  strengths: z.array(z.string().min(1)).max(8),
  risks: z.array(z.string().min(1)).max(8),
  recommendedActions: z.array(z.string().min(1)).max(8)
});

const opportunitySectionAnalysisSchema = z.object({
  section: z.string().min(1),
  status: z.enum(["OK", "ATENCAO", "RISCO", "INSUFICIENTE"]).optional(),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1),
  evidence: z.array(z.string().min(1)).max(8)
});

const criticalFieldEvidenceSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  editalValue: z.string().min(1),
  pncpValue: z.string().min(1),
  status: z.enum(["coerente", "divergente", "pendente"]),
  confidence: z.enum(["ALTA", "MEDIA", "BAIXA"]),
  sourcePage: z.number().int().positive().nullable(),
  sourceTextSnippet: z.string().nullable(),
  rationale: z.string().min(1)
});

const analysisQualityGateSchema = z.object({
  publishReady: z.boolean(),
  blockedReasons: z.array(z.string().min(1)).max(10),
  criticalDivergences: z.number().int().nonnegative(),
  missingCriticalFields: z.number().int().nonnegative(),
  computedAt: z.string().min(1)
});

export const analysisSnapshotSchema = z.object({
  snapshotKind: z
    .enum(["COMPETITOR_REVIEW", "OPPORTUNITY_SCOUT"])
    .default("COMPETITOR_REVIEW"),
  summary: z.string().min(1),
  statusCounts: z.object({
    COMPLIANT: z.number().int().nonnegative(),
    PARTIALLY_COMPLIANT: z.number().int().nonnegative(),
    NON_COMPLIANT: z.number().int().nonnegative(),
    MANUAL_REVIEW: z.number().int().nonnegative()
  }),
  criticalFindings: z.array(z.string()),
  missingDocuments: z.array(z.string()),
  manualReviewItems: z.array(z.string()),
  expiredItems: z.array(z.string()),
  opportunity: z
    .object({
      procurementObject: z.string().min(1),
      structuredAnalysis: editalStructuredAnalysisSchema.optional(),
      procurementContext: z.string().nullable(),
      competitionLevel: z.enum(["LOW", "MEDIUM", "HIGH", "MANUAL_REVIEW"]),
      competitionSummary: z.string().min(1),
      executiveStatus: z
        .enum(["PRIORIZAR", "ENTRAR_COM_CAUTELA", "NAO_PRIORIZAR"])
        .nullable()
        .optional(),
      commercialScore: z.number().int().nullable().optional(),
      finalDecision: finalDecisionV2Schema.optional(),
      commercialRecommendation: z.string().nullable().optional(),
      pricingPositioningSummary: z.string().nullable().optional(),
      marketSourceSummary: z.string().nullable().optional(),
      estimatedTotalValueCents: z.number().int().nullable().optional(),
      itemsCount: z.number().int().nonnegative().nullable().optional(),
      itemHighlights: z.array(z.string()).optional(),
      pricingHighlights: z.array(z.string()),
      objectDiagnostics: opportunityObjectDiagnosticsSchema.optional(),
      sectionAnalyses: z.array(opportunitySectionAnalysisSchema).max(8).optional(),
      criticalFieldEvidence: z.array(criticalFieldEvidenceSchema).max(12).optional(),
      analysisQuality: analysisQualityGateSchema.optional(),
      clarificationTitles: z.array(z.string()),
      impugnationTitles: z.array(z.string()),
      strategyActions: z.array(z.string()),
      requiredDocumentHighlights: z.array(z.string())
    })
    .nullish(),
  aiInsight: aiAnalysisInsightSchema.nullish()
});

export type AiAnalysisInsight = z.infer<typeof aiAnalysisInsightSchema>;
export type AnalysisSnapshot = z.infer<typeof analysisSnapshotSchema>;

function normalizeLegacySnapshotShape(value: Prisma.JsonValue | unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const snapshot = { ...(value as Record<string, unknown>) };

  if (!("snapshotKind" in snapshot) && "reportKind" in snapshot) {
    snapshot.snapshotKind = snapshot.reportKind;
  }

  const opportunity =
    snapshot.opportunity && typeof snapshot.opportunity === "object" && !Array.isArray(snapshot.opportunity)
      ? { ...(snapshot.opportunity as Record<string, unknown>) }
      : null;

  if (opportunity) {
    if (!("analysisQuality" in opportunity) && "reportQuality" in opportunity) {
      opportunity.analysisQuality = opportunity.reportQuality;
    }

    snapshot.opportunity = opportunity;
  }

  return snapshot;
}

export function parseAnalysisSnapshot(value: Prisma.JsonValue | unknown) {
  const parsed = analysisSnapshotSchema.safeParse(normalizeLegacySnapshotShape(value));

  return parsed.success ? parsed.data : null;
}

export function readAiInsightFromAnalysisSnapshot(value: Prisma.JsonValue | unknown) {
  const parsedSnapshot = parseAnalysisSnapshot(value);

  if (parsedSnapshot?.aiInsight) {
    return parsedSnapshot.aiInsight;
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const rawAiInsight = (value as Record<string, unknown>).aiInsight;
  const parsedAiInsight = aiAnalysisInsightSchema.safeParse(rawAiInsight);

  return parsedAiInsight.success ? parsedAiInsight.data : null;
}
