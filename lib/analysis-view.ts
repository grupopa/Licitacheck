import { readAiInsightFromAnalysisSnapshot } from "@/lib/analysis-snapshot";
import {
  buildCanonicalFinalDecisionFromAssessment,
  type FinalDecisionV2
} from "@/lib/final-decision";
import type { AnalysisDetail } from "@/types/domain";
import type {
  AnalysisDetailView,
  DealBreakerFlagView,
  GoNoGoScoreView,
  OpportunityAssessmentView,
  OpportunityFindingView,
  OpportunityItemView,
  PricingInsightView
} from "@/types/view-models";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/src/lib/bidding/resolve-public-bidding-identity";

function readGoNoGoScore(value: unknown): GoNoGoScoreView | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const readDim = (key: string) => {
    const dim = raw[key];
    if (!dim || typeof dim !== "object") {
      return null;
    }

    const d = dim as Record<string, unknown>;
    return typeof d.score === "number" && typeof d.reason === "string"
      ? { score: d.score, reason: d.reason }
      : null;
  };

  const total = typeof raw.total === "number" ? raw.total : null;
  const tier =
    raw.tier === "alto" || raw.tier === "medio" || raw.tier === "baixo" ? raw.tier : null;
  const objetoAderencia = readDim("objetoAderencia");
  const riscoHabilitacao = readDim("riscoHabilitacao");
  const viabilidadePrazo = readDim("viabilidadePrazo");
  const competitividade = readDim("competitividade");
  const saudeContrato = readDim("saudeContrato");

  if (
    total === null ||
    tier === null ||
    !objetoAderencia ||
    !riscoHabilitacao ||
    !viabilidadePrazo ||
    !competitividade ||
    !saudeContrato
  ) {
    return null;
  }

  return { total, tier, objetoAderencia, riscoHabilitacao, viabilidadePrazo, competitividade, saudeContrato };
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function readSourceReferences(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as AnalysisDetailView["sourceReferences"];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;
      return {
        label: typeof record.label === "string" ? record.label : "Fonte",
        url: typeof record.url === "string" ? record.url : "",
        type:
          record.type === "page" || record.type === "document" ? record.type : undefined,
        documentUrl: typeof record.documentUrl === "string" ? record.documentUrl : undefined,
        fileName: typeof record.fileName === "string" ? record.fileName : null,
        isPrimary: typeof record.isPrimary === "boolean" ? record.isPrimary : undefined,
        source:
          record.source === "pncp" || record.source === "edital" || record.source === "inferred"
            ? record.source
            : undefined,
        pncp_raw:
          record.pncp_raw && typeof record.pncp_raw === "object"
            ? (record.pncp_raw as Record<string, unknown>)
            : undefined,
        pncp_normalized:
          record.pncp_normalized && typeof record.pncp_normalized === "object"
            ? (record.pncp_normalized as Record<string, unknown>)
            : undefined,
        edital_fetch_status:
          record.edital_fetch_status === "pending" ||
          record.edital_fetch_status === "processing" ||
          record.edital_fetch_status === "completed" ||
          record.edital_fetch_status === "failed"
            ? record.edital_fetch_status
            : undefined
      };
    })
    .filter((item) => item.url.length > 0) as AnalysisDetailView["sourceReferences"];
}

function readOpportunityItems(value: unknown): OpportunityItemView[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;

      return {
        itemLabel: typeof record.itemLabel === "string" ? record.itemLabel : "Item nao estruturado",
        itemKind:
          record.itemKind === "ITEM" ||
          record.itemKind === "LOTE" ||
          record.itemKind === "GRUPO" ||
          record.itemKind === "TRECHO"
            ? record.itemKind
            : "TRECHO",
        itemCode: typeof record.itemCode === "string" ? record.itemCode : null,
        itemDescription:
          typeof record.itemDescription === "string"
            ? record.itemDescription
            : typeof record.itemLabel === "string"
              ? record.itemLabel
              : "Item nao estruturado",
        source: record.source === "PNCP_STRUCTURED" ? "PNCP_STRUCTURED" : "DOCUMENT_TEXT",
        sourceReference:
          typeof record.sourceReference === "string" ? record.sourceReference : null,
        quantity: typeof record.quantity === "number" ? record.quantity : null,
        unit: typeof record.unit === "string" ? record.unit : null,
        confidence: typeof record.confidence === "number" ? record.confidence : 0,
        notes: readStringArray(record.notes)
      };
    });
}

function readPricingInsights(value: unknown): PricingInsightView[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;

      return {
        itemTitle: typeof record.itemTitle === "string" ? record.itemTitle : "Item",
        familyKey: typeof record.familyKey === "string" ? record.familyKey : "manual_review",
        familyLabel:
          typeof record.familyLabel === "string"
            ? record.familyLabel
            : "Referencia manual necessaria",
        familyAliases: readStringArray(record.familyAliases),
        familyConfidence: typeof record.familyConfidence === "number" ? record.familyConfidence : 0,
        competitionLevel:
          record.competitionLevel === "LOW" ||
          record.competitionLevel === "MEDIUM" ||
          record.competitionLevel === "HIGH" ||
          record.competitionLevel === "MANUAL_REVIEW"
            ? record.competitionLevel
            : "MANUAL_REVIEW",
        averagePublishedSuppliers:
          typeof record.averagePublishedSuppliers === "number"
            ? record.averagePublishedSuppliers
            : null,
        averageUnitPriceCents:
          typeof record.averageUnitPriceCents === "number"
            ? record.averageUnitPriceCents
            : null,
        priceRangeMinCents:
          typeof record.priceRangeMinCents === "number" ? record.priceRangeMinCents : null,
        priceRangeMaxCents:
          typeof record.priceRangeMaxCents === "number" ? record.priceRangeMaxCents : null,
        estimatedTotalPriceCents:
          typeof record.estimatedTotalPriceCents === "number"
            ? record.estimatedTotalPriceCents
            : null,
        referenceCount: typeof record.referenceCount === "number" ? record.referenceCount : 0,
        homologatedReferenceCount:
          typeof record.homologatedReferenceCount === "number"
            ? record.homologatedReferenceCount
            : 0,
        ataReferenceCount:
          typeof record.ataReferenceCount === "number" ? record.ataReferenceCount : 0,
        contractReferenceCount:
          typeof record.contractReferenceCount === "number"
            ? record.contractReferenceCount
            : 0,
        matchedItemLabel:
          typeof record.matchedItemLabel === "string" ? record.matchedItemLabel : null,
        lastReferenceDate:
          typeof record.lastReferenceDate === "string" ? record.lastReferenceDate : null,
        officialSourceUrl:
          typeof record.officialSourceUrl === "string" ? record.officialSourceUrl : null,
        recentReferences: readStringArray(record.recentReferences),
        summary: typeof record.summary === "string" ? record.summary : "",
        confidence: typeof record.confidence === "number" ? record.confidence : 0,
        source: record.source === "pncp_api" ? "pncp_api" : "mock_catalog"
      };
    });
}

function readOpportunityFindings(value: unknown): OpportunityFindingView[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;

      return {
        title: typeof record.title === "string" ? record.title : "Ponto nao estruturado",
        description:
          typeof record.description === "string" ? record.description : "Sem descricao adicional.",
        severity:
          record.severity === "attention" || record.severity === "critical"
            ? record.severity
            : "attention",
        suggestedAction:
          typeof record.suggestedAction === "string"
            ? record.suggestedAction
            : "Requer revisao manual.",
        legalBasis:
          typeof record.legalBasis === "string"
            ? record.legalBasis
            : "Analisar a redacao completa do edital antes de concluir."
      };
    });
}

function readDealBreakerFlags(value: unknown): DealBreakerFlagView[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const record = item as Record<string, unknown>;
      const risk: DealBreakerFlagView["risk"] =
        record.risk === "IMPEDITIVO" ? "IMPEDITIVO" : "ATENCAO";

      return {
        requirementId: typeof record.requirementId === "string" ? record.requirementId : "",
        title: typeof record.title === "string" ? record.title : "Requisito não estruturado",
        category: typeof record.category === "string" ? record.category : "OUTROS",
        risk,
        reason: typeof record.reason === "string" ? record.reason : ""
      };
    })
    .filter((item) => item.requirementId.length > 0);
}

function isInternalAnalysisMarker(value: string) {
  const normalized = value.trim().toLowerCase();
  return (
    normalized.startsWith("analysis_stage:") ||
    normalized.startsWith("source:") ||
    normalized.startsWith("field_provenance:") ||
    normalized === "proveniência dos campos principais registrada: pncp."
  );
}

function readPublicStringArray(value: unknown) {
  return readStringArray(value).filter((item) => !isInternalAnalysisMarker(item));
}

function buildFinalDecision(detail: AnalysisDetail): FinalDecisionV2 {
  return buildCanonicalFinalDecisionFromAssessment(detail.opportunityAssessment, {
    agency: detail.agency,
    sessionDate: detail.sessionDate.toISOString()
  });
}

function readOpportunityAssessment(detail: AnalysisDetail): OpportunityAssessmentView | null {
  if (!detail.opportunityAssessment) {
    return null;
  }

  const assessment = detail.opportunityAssessment;

  return {
    procurementObject: assessment.procurementObject,
    procurementContext: assessment.procurementContext,
    competitionLevel: assessment.competitionLevel,
    competitionSummary: assessment.competitionSummary,
    executiveStatus: assessment.executiveStatus,
    commercialScore:
      typeof assessment.commercialScore === "number" ? assessment.commercialScore : null,
    finalDecision: buildFinalDecision(detail),
    commercialRecommendation: assessment.commercialRecommendation,
    pricingPositioningSummary: assessment.pricingPositioningSummary,
    marketSourceSummary: assessment.marketSourceSummary,
    estimatedTotalValueCents: assessment.estimatedTotalValueCents,
    items: readOpportunityItems(assessment.itemsSnapshot),
    pricingInsights: readPricingInsights(assessment.pricingInsights),
    clarificationPoints: readOpportunityFindings(assessment.clarificationPoints),
    impugnationPoints: readOpportunityFindings(assessment.impugnationPoints),
    strategyActions: readPublicStringArray(assessment.strategyActions),
    requiredDocumentHighlights: readStringArray(assessment.requiredDocumentHighlights),
    technicalQualificationNote: assessment.technicalQualificationNote,
    goNoGoScore: readGoNoGoScore(assessment.goNoGoScore),
    dealBreakerFlags: readDealBreakerFlags(assessment.dealBreakerFlags),
    submissionMethod: assessment.submissionMethod ?? "UNKNOWN",
    submissionUrl: assessment.submissionUrl ?? null,
    submissionEmail: assessment.submissionEmail ?? null,
    submissionInstructions: assessment.submissionInstructions ?? null
  };
}

export function serializeAnalysisDetail(detail: AnalysisDetail): AnalysisDetailView {
  const sourceReferences = readSourceReferences(detail.sourceReferences);
  const publicIdentity = resolvePublicBiddingIdentityFromAnalysis({
    editalNumber: detail.editalNumber,
    sourceReferences,
    publicBiddingLabel: detail.publicBiddingLabel,
    publicBiddingNumber: detail.publicBiddingNumber,
    publicBiddingYear: detail.publicBiddingYear,
    publicBiddingModality: detail.publicBiddingModality,
    publicBiddingType: detail.publicBiddingType,
    publicBiddingIdentitySource: detail.publicBiddingIdentitySource,
    publicBiddingIdentityConfidence: detail.publicBiddingIdentityConfidence,
    pncpControlNumber: detail.pncpControlNumber
  });

  return {
    id: detail.id,
    kind: detail.kind,
    caseName: detail.caseName,
    agency: detail.agency,
    editalNumber: formatPublicBiddingDisplay(publicIdentity),
    publicBiddingLabel: publicIdentity.publicBiddingLabel,
    publicBiddingNumber: publicIdentity.publicBiddingNumber,
    publicBiddingYear: publicIdentity.publicBiddingYear,
    publicBiddingModality: publicIdentity.publicBiddingModality,
    publicBiddingType: publicIdentity.publicBiddingType,
    publicBiddingIdentitySource: publicIdentity.source,
    publicBiddingIdentityConfidence: publicIdentity.confidence,
    pncpControlNumber: publicIdentity.pncpControlNumber,
    sessionDate: detail.sessionDate.toISOString(),
    competitorCnpj: detail.competitorCnpj,
    notes: detail.notes,
    sourceReferences,
    status: detail.status,
    overallRisk: detail.overallRisk,
    companyCheck: detail.companyCheck
      ? {
          cnpj: detail.companyCheck.cnpj,
          companyName: detail.companyCheck.companyName,
          tradeName: detail.companyCheck.tradeName,
          legalNature: detail.companyCheck.legalNature,
          primaryActivity: detail.companyCheck.primaryActivity,
          registrationStatus: detail.companyCheck.registrationStatus,
          address: detail.companyCheck.address,
          riskSummary: detail.companyCheck.riskSummary,
          redFlags: Array.isArray(detail.companyCheck.redFlags)
            ? (detail.companyCheck.redFlags as string[])
            : [],
          checkedAt: detail.companyCheck.checkedAt.toISOString()
        }
      : null,
    opportunityAssessment: readOpportunityAssessment(detail),
    publicSourceChecks: detail.publicSourceChecks.map((check) => ({
      id: check.id,
      source: check.source,
      status: check.status,
      summary: check.summary,
      findings: Array.isArray(check.findings) ? (check.findings as string[]) : [],
      checkedAt: check.checkedAt.toISOString()
    })),
    uploadedDocuments: detail.uploadedDocuments.map((document) => ({
      id: document.id,
      originalName: document.originalName,
      storagePath: document.storagePath,
      mimeType: document.mimeType,
      bucket: document.bucket,
      category: document.category,
      extractionStatus: document.extractionStatus,
      classificationConfidence: document.classificationConfidence,
      parsedIssueDate: document.parsedIssueDate?.toISOString() ?? null,
      parsedExpiryDate: document.parsedExpiryDate?.toISOString() ?? null,
      unreadable: document.unreadable,
      fileSizeBytes: document.fileSizeBytes,
      notes: document.notes,
      uploadedAt: document.uploadedAt.toISOString()
    })),
    extractedRequirements: detail.extractedRequirements.map((requirement) => ({
      id: requirement.id,
      category: requirement.category,
      title: requirement.title,
      description: requirement.description,
      sourceSection: requirement.sourceSection,
      sourceExcerpt: requirement.sourceExcerpt,
      isRequired: requirement.isRequired,
      confidence: requirement.confidence,
      manualEdited: requirement.manualEdited,
      requirementMatch: requirement.requirementMatch
        ? {
            status: requirement.requirementMatch.status,
            matchedDocumentIds: Array.isArray(requirement.requirementMatch.matchedDocumentIds)
              ? (requirement.requirementMatch.matchedDocumentIds as string[])
              : [],
            explanation: requirement.requirementMatch.explanation,
            confidenceScore: requirement.requirementMatch.confidenceScore,
            warnings: Array.isArray(requirement.requirementMatch.warnings)
              ? (requirement.requirementMatch.warnings as string[])
              : []
          }
        : null
    })),
    analysisSnapshots: detail.analysisSnapshots.map((report) => ({
      id: report.id,
      title: report.title,
      status: report.status,
      summary: report.summary,
      generatedAt: report.generatedAt?.toISOString() ?? null,
      storagePath: report.storagePath,
      aiInsight: report.contentSnapshot
        ? readAiInsightFromAnalysisSnapshot(report.contentSnapshot)
        : null
    })),
    parsedDocument: detail.editalParsedDocuments?.[0]?.parsedDocumentJson ?? null
  };
}
