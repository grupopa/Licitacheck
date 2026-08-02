import type { ExtractedRequirement } from "@prisma/client";

import { logger } from "@/server/infra/logging/logger";
import { opportunityAssessmentService } from "@/server/services/opportunity/opportunity-assessment-service";
import { serverEnv } from "@/server/config/env";
import type { ParsedDocument } from "@/server/services/parser/parse-document";
import { prisma } from "@/server/infra/database/db";
import { AnalysisOrchestrator } from "@/server/services/analysis/agents/analysis-orchestrator";

import { runDecisionLlm } from "@/server/services/analysis/run-decision-llm";

const engineLogger = logger.child({
  scope: "opportunity-decision-engine"
});

const V1_RESULT_FIELDS = [
  "procurementObject",
  "procurementContext",
  "objectDiagnostics",
  "sectionAnalyses",
  "competitionLevel",
  "competitionSummary",
  "executiveStatus",
  "commercialScore",
  "commercialRecommendation",
  "pricingPositioningSummary",
  "marketSourceSummary",
  "estimatedTotalValueCents",
  "items",
  "pricingInsights",
  "clarificationPoints",
  "impugnationPoints",
  "strategyActions",
  "requiredDocumentHighlights",
  "technicalQualificationNote",
  "summary"
] as const;

type V1Result = Awaited<ReturnType<typeof runDecisionLlm>>;

function parsedDocumentToAssessmentText(parsedDocument: ParsedDocument): string {
  const sections: string[] = [];

  if (typeof parsedDocument.markdownReport === "string" && parsedDocument.markdownReport.trim().length > 0) {
    sections.push(parsedDocument.markdownReport);
  }

  if (typeof parsedDocument.uiSummary === "string" && parsedDocument.uiSummary.trim().length > 0) {
    sections.push(parsedDocument.uiSummary);
  }

  const fieldLines: string[] = [];
  for (const [key, parsedField] of Object.entries(parsedDocument.fields)) {
    if (parsedField && parsedField.status === "extracted" && parsedField.displayValue) {
      fieldLines.push(`${key}: ${parsedField.displayValue}`);
    }
  }
  if (fieldLines.length > 0) {
    sections.push(fieldLines.join("\n"));
  }

  const itemLines = parsedDocument.items.map((item) => {
    const parts = [
      item.itemLabel,
      item.description,
      item.itemCode ? `codigo ${item.itemCode}` : null,
      item.quantity != null ? `quantidade ${item.quantity}` : null,
      item.unit ? `unidade ${item.unit}` : null
    ].filter(Boolean);
    return parts.join(" - ");
  });
  if (itemLines.length > 0) {
    sections.push(`Itens:\n${itemLines.join("\n")}`);
  }

  const requirementGroups: Array<["fiscal" | "technical" | "economic" | "legal" | "other", ParsedDocument["requirements"][keyof ParsedDocument["requirements"]]]> = [
    ["fiscal", parsedDocument.requirements.fiscal],
    ["technical", parsedDocument.requirements.technical],
    ["economic", parsedDocument.requirements.economic],
    ["legal", parsedDocument.requirements.legal],
    ["other", parsedDocument.requirements.other]
  ];
  const requirementLines: string[] = [];
  for (const [group, requirements] of requirementGroups) {
    for (const requirement of requirements) {
      const description = requirement.description ?? requirement.title ?? "";
      if (description) {
        requirementLines.push(`[${group}] ${requirement.title ?? "exigencia"}: ${description}`);
      }
    }
  }
  if (requirementLines.length > 0) {
    sections.push(`Exigencias:\n${requirementLines.join("\n")}`);
  }

  if (sections.length === 0) {
    return "Documento sem texto estruturado disponivel para avaliacao.";
  }

  return sections.join("\n\n");
}

function mapV2ToV1Result(
  v2: Awaited<ReturnType<typeof opportunityAssessmentService.assess>>,
  parsedDocument: ParsedDocument
): V1Result {
  const fallbackObject =
    typeof parsedDocument.fields.main_object?.displayValue === "string"
      ? parsedDocument.fields.main_object.displayValue
      : "Objeto nao estruturado.";

  return {
    procurementObject: v2.procurementObject ?? fallbackObject,
    procurementContext: v2.procurementContext ?? "",
    objectDiagnostics: {
      clarityScore: v2.objectDiagnostics.clarityScore,
      readabilityLevel:
        v2.objectDiagnostics.readabilityLevel === "MEDIUM" ? "LOW" : v2.objectDiagnostics.readabilityLevel,
      summary: v2.objectDiagnostics.summary,
      strengths: v2.objectDiagnostics.strengths,
      risks: v2.objectDiagnostics.risks,
      recommendedActions: v2.objectDiagnostics.recommendedActions
    },
    sectionAnalyses: [],
    competitionLevel: v2.competitionLevel,
    competitionSummary: v2.competitionSummary,
    executiveStatus: v2.executiveStatus,
    commercialScore: v2.commercialScore,
    commercialRecommendation: v2.commercialRecommendation,
    pricingPositioningSummary: v2.pricingPositioningSummary,
    marketSourceSummary: v2.marketSourceSummary,
    estimatedTotalValueCents: v2.estimatedTotalValueCents,
    items: v2.items.map((item) => ({
      itemLabel: item.itemLabel,
      itemKind: item.itemKind,
      itemCode: item.itemCode,
      itemDescription: item.itemDescription,
      source: "DOCUMENT_TEXT" as const,
      sourceReference: null,
      quantity: item.quantity,
      unit: item.unit,
      confidence: item.confidence,
      notes: item.notes
    })),
    pricingInsights: [],
    clarificationPoints: v2.clarificationPoints.map((point) => ({
      title: point.title,
      description: point.description,
      severity: "attention" as const,
      suggestedAction: point.suggestedAction,
      legalBasis: point.legalBasis
    })),
    impugnationPoints: v2.impugnationPoints.map((point) => ({
      title: point.title,
      description: point.description,
      severity: "critical" as const,
      suggestedAction: point.suggestedAction,
      legalBasis: point.legalBasis
    })),
    strategyActions: v2.strategyActions,
    requiredDocumentHighlights: v2.requiredDocumentHighlights,
    technicalQualificationNote: v2.technicalQualificationNote,
    summary: v2.summary
  };
}

type V2ResultShape = Awaited<ReturnType<typeof opportunityAssessmentService.assess>>;

function compareV1V2(v1: V1Result, v2: V2ResultShape): Record<string, { v1: unknown; v2: unknown; differs: boolean }> {
  const diffs: Record<string, { v1: unknown; v2: unknown; differs: boolean }> = {};
  for (const key of V1_RESULT_FIELDS) {
    const a = v1[key as keyof V1Result];
    const b = v2[key as keyof V2ResultShape];
    const aJson = JSON.stringify(a);
    const bJson = JSON.stringify(b);
    diffs[key] = { v1: a, v2: b, differs: aJson !== bJson };
  }
  return diffs;
}

function mapWorkflowResultToV2Result(
  workflowResult: Awaited<ReturnType<InstanceType<typeof AnalysisOrchestrator>["executeAnalysis"]>>,
  parsedDocument: ParsedDocument,
  estimatedValue?: number
): Awaited<ReturnType<typeof opportunityAssessmentService.assess>> {
  const requirementAgentResult = workflowResult.agentResults.find(r => r.agentName === "RequirementAgent");
  const opportunityAgentResult = workflowResult.agentResults.find(r => r.agentName === "OpportunityAgent");
  const complianceAgentResult = workflowResult.agentResults.find(r => r.agentName === "ComplianceAgent");
  const technicalAgentResult = workflowResult.agentResults.find(r => r.agentName === "TechnicalAgent");
  const commercialAgentResult = workflowResult.agentResults.find(r => r.agentName === "CommercialAgent");

  const compLevel = (opportunityAgentResult?.metadata?.competitionLevel as string)?.toUpperCase() || "MEDIUM";
  const competitionLevel: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW" = 
    (compLevel === "LOW" || compLevel === "MEDIUM" || compLevel === "HIGH" || compLevel === "MANUAL_REVIEW")
      ? compLevel
      : "MEDIUM";

  const judgeDecision = workflowResult.finalDecision.decision;
  let executiveStatus: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR";
  if (judgeDecision === "PARTICIPAR") {
    executiveStatus = "PRIORIZAR";
  } else if (judgeDecision === "NAO_PARTICIPAR") {
    executiveStatus = "NAO_PRIORIZAR";
  } else {
    executiveStatus = "ENTRAR_COM_CAUTELA";
  }

  const clarificationPoints = workflowResult.finalDecision.nextActions
    .filter(action => action.toLowerCase().includes("esclarecer") || action.toLowerCase().includes("pedir") || action.toLowerCase().includes("checklist"))
    .map((action, i) => ({
      title: `Esclarecimento #${i + 1}`,
      description: action,
      severity: "attention" as const,
      suggestedAction: action,
      legalBasis: ""
    }));

  const impugnationPoints = workflowResult.finalDecision.criticalRisks.map((risk, i) => ({
    title: `Risco Crítico #${i + 1}`,
    description: risk,
    severity: "critical" as const,
    suggestedAction: "Avaliar impugnação ou verificação da conformidade com o edital.",
    legalBasis: ""
  }));

  const fallbackObject = typeof parsedDocument.fields.main_object?.displayValue === "string"
    ? parsedDocument.fields.main_object.displayValue
    : "Objeto nao estruturado.";

  return {
    procurementObject: fallbackObject,
    procurementContext: workflowResult.finalDecision.reasoning,
    objectDiagnostics: {
      clarityScore: 80,
      readabilityLevel: "MEDIUM",
      summary: workflowResult.finalDecision.reasoning,
      strengths: workflowResult.finalDecision.opportunities,
      risks: workflowResult.finalDecision.criticalRisks,
      recommendedActions: workflowResult.finalDecision.nextActions
    },
    sectionAnalyses: [],
    competitionLevel,
    competitionSummary: opportunityAgentResult?.summary || "Competitividade moderada.",
    executiveStatus,
    commercialScore: Math.round(opportunityAgentResult?.score || 50),
    commercialRecommendation: workflowResult.finalDecision.reasoning,
    pricingPositioningSummary: commercialAgentResult?.summary || "",
    marketSourceSummary: opportunityAgentResult?.summary || "",
    estimatedTotalValueCents: estimatedValue ? estimatedValue * 100 : null,
    items: parsedDocument.items.map((item, index) => ({
      itemLabel: item.itemLabel || `Item ${index + 1}`,
      itemKind: (item.itemKind === "LOTE" || item.itemKind === "GRUPO" || item.itemKind === "TRECHO" || item.itemKind === "ITEM") ? item.itemKind : "ITEM",
      itemCode: item.itemCode || null,
      itemDescription: item.description || "",
      source: "DOCUMENT_TEXT" as const,
      sourceReference: null,
      quantity: item.quantity || null,
      unit: item.unit || null,
      confidence: 0.9,
      notes: []
    })),
    pricingInsights: [],
    clarificationPoints,
    impugnationPoints,
    strategyActions: workflowResult.finalDecision.nextActions,
    requiredDocumentHighlights: complianceAgentResult?.risks || [],
    technicalQualificationNote: technicalAgentResult?.summary || null,
    summary: workflowResult.finalDecision.reasoning
  };
}

export async function runOpportunityDecisionEngine(input: {
  analysisId: string;
  parsedDocument: ParsedDocument;
  requirements: ExtractedRequirement[];
  companyDocumentStatus?: unknown;
}): Promise<V1Result> {
  const v2Enabled = serverEnv.OPPORTUNITY_ASSESSMENT_V2_ENABLED === true;
  const v2Shadow = serverEnv.OPPORTUNITY_ASSESSMENT_V2_SHADOW === true;

  if (!v2Enabled && !v2Shadow) {
    return runDecisionLlm(input);
  }

  const startedAt = Date.now();
  const assessmentText = parsedDocumentToAssessmentText(input.parsedDocument);
  let v2Result: Awaited<ReturnType<typeof opportunityAssessmentService.assess>> | null = null;
  let v2Error: unknown = null;

  try {
    const mappedRequirements = input.requirements.map((req) => {
      let category: 'fiscal' | 'technical' | 'economic' | 'legal' | 'other' = 'other';
      if (req.category === "QUALIFICACAO_TECNICA") category = "technical";
      else if (req.category === "QUALIFICACAO_ECONOMICO_FINANCEIRA") category = "economic";
      else if (req.category === "REGULARIDADE_FISCAL_TRABALHISTA") category = "fiscal";
      else if (req.category === "HABILITACAO_JURIDICA") category = "legal";

      return {
        id: req.id,
        title: req.title,
        description: req.description ?? "",
        category,
        isRequired: true
      };
    });

    const analysis = await prisma.analysis.findUnique({
      where: { id: input.analysisId },
      select: { userId: true, pncpEstimatedValue: true }
    });

    const businessProfile = analysis?.userId ? await prisma.userBusinessProfile.findUnique({
      where: { userId: analysis.userId }
    }) : null;

    const companyCheck = await prisma.companyCheck.findUnique({
      where: { analysisId: input.analysisId }
    });

    const companyInfo = {
      cnpj: companyCheck?.cnpj || businessProfile?.cnpj || "",
      registrationStatus: companyCheck?.registrationStatus || "ATIVA",
      primaryActivity: companyCheck?.primaryActivity || businessProfile?.primaryCnaeDescription || businessProfile?.areasOfExpertise?.[0] || ""
    };

    const parsedValue = input.parsedDocument.fields.estimated_total_value?.displayValue
      ? Number(input.parsedDocument.fields.estimated_total_value.displayValue.replace(/[^0-9]/g, ""))
      : undefined;
    const estimatedValue = parsedValue || (analysis?.pncpEstimatedValue ? Number(analysis.pncpEstimatedValue) : undefined);

    const opportunityContext = {
      estimatedValue
    };

    const orchestrator = new AnalysisOrchestrator();
    const workflowResult = await orchestrator.executeAnalysis(input.analysisId, {
      analysisId: input.analysisId,
      editalText: assessmentText,
      requirements: mappedRequirements,
      companyInfo,
      opportunityContext
    });

    v2Result = mapWorkflowResultToV2Result(workflowResult, input.parsedDocument, estimatedValue);
  } catch (error) {
    v2Error = error;
    engineLogger.error("Multi-agent assessment failed, falling back to V1.", {
      analysisId: input.analysisId,
      error: error instanceof Error ? error.message : String(error)
    });
  }

  if (v2Shadow) {
    const v1Result = runDecisionLlm(input);
    v1Result
      .then((v1) => {
        if (v2Result) {
          const diffs = compareV1V2(v1, v2Result);
          const diffFieldNames = Object.entries(diffs)
            .filter(([, value]) => value.differs)
            .map(([key]) => key);
          engineLogger.info("V1 vs V2 shadow comparison.", {
            analysisId: input.analysisId,
            elapsedMs: Date.now() - startedAt,
            v1Decision: v1.executiveStatus,
            v2Decision: v2Result.executiveStatus,
            v1Score: v1.commercialScore,
            v2Score: v2Result.commercialScore,
            differingFields: diffFieldNames,
            differingFieldCount: diffFieldNames.length
          });
        }
      })
      .catch(() => {
        // Shadow comparison must never affect the response path.
      });
  }

  if (v2Result) {
    const mapped = mapV2ToV1Result(v2Result, input.parsedDocument);
    engineLogger.info("Opportunity decision V2 served (multi-agent).", {
      analysisId: input.analysisId,
      elapsedMs: Date.now() - startedAt,
      executiveStatus: mapped.executiveStatus,
      commercialScore: mapped.commercialScore
    });
    return mapped;
  }

  if (v2Shadow) {
    return runDecisionLlm(input);
  }

  // v2Enabled true, v2Shadow false, v2 errored -> fall back to V1 to keep the response available.
  engineLogger.warn("V2 enabled but failed; serving V1 fallback.", {
    analysisId: input.analysisId,
    v2Error: v2Error instanceof Error ? v2Error.message : String(v2Error)
  });
  return runDecisionLlm(input);
}
