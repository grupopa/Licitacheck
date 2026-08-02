import type { ExtractedRequirement } from "@prisma/client";

import { logger } from "@/server/infra/logging/logger";
import {
  evaluateProcurementDecision,
  mapDecisionCompetitionLevel,
  mapPublicDecisionToExecutiveStatus
} from "@/server/services/decision/procurement-decision-engine";
import type { ParsedDocument } from "@/server/services/parser/parse-document";

const decisionLogger = logger.child({
  scope: "decision-llm"
});

function field(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]) {
  const field = parsedDocument.fields[key];
  return field && field.status === "extracted" ? field : null;
}

function fieldText(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]) {
  return field(parsedDocument, key)?.displayValue ?? "";
}

function fieldNumber(parsedDocument: ParsedDocument, key: keyof ParsedDocument["fields"]) {
  const parsedField = field(parsedDocument, key);
  return typeof parsedField?.normalizedValue === "number" ? parsedField.normalizedValue : null;
}

export async function runDecisionLlm(input: {
  analysisId: string;
  parsedDocument: ParsedDocument;
  requirements: ExtractedRequirement[];
  companyDocumentStatus?: unknown;
}) {
  decisionLogger.info("Starting deterministic decision from frozen parsed document.", {
    analysisId: input.analysisId,
    documentId: input.parsedDocument.documentId,
    ambiguityCount: input.parsedDocument.ambiguities.length
  });

  const decision = evaluateProcurementDecision({
    analysisId: input.analysisId,
    parsedDocument: input.parsedDocument,
    requirements: input.requirements,
    companyProfile: input.companyDocumentStatus
  });
  const object = fieldText(input.parsedDocument, "main_object") || "Objeto nao estruturado.";
  const estimatedTotalValueCents = fieldNumber(input.parsedDocument, "estimated_total_value");
  const executiveStatus = mapPublicDecisionToExecutiveStatus(decision.output.decision);
  const attentionPoints = decision.output.attentionPoints;
  const nonStandardCount = decision.internal.requirementSignals.length;
  const blockers = attentionPoints
    .filter((title) => /crea|conselho|respons[aá]vel|alvar[aá]|licen[cç]a|amb[ií]guo|baixa leitura/i.test(title))
    .map((title) => ({
    title,
    description: "Esse ponto pode dificultar a participação e merece conferência antes da decisão.",
    severity: "critical" as const,
    suggestedAction: "Verifique esse ponto no edital antes de avançar.",
    legalBasis: "Exigência encontrada no edital."
  }));
  const alerts = attentionPoints.map((title) => ({
    title,
    description: "Vale revisar com calma antes de entrar.",
    severity: "attention" as const,
    suggestedAction: "Faça uma checagem rápida antes da disputa.",
    legalBasis: "Alerta gerado a partir dos dados estruturados do edital."
  }));

  const result = {
    procurementObject: object,
    procurementContext: decision.output.summary,
    objectDiagnostics: {
      clarityScore: field(input.parsedDocument, "main_object") ? 80 : 35,
      readabilityLevel: field(input.parsedDocument, "main_object") ? "HIGH" as const : "LOW" as const,
      summary: field(input.parsedDocument, "main_object")
        ? "Objeto identificado no edital."
        : "Objeto precisa de conferência manual.",
      strengths: field(input.parsedDocument, "main_object") ? ["Objeto encontrado no edital"] : [],
      risks: field(input.parsedDocument, "main_object") ? [] : ["Objeto pouco claro"],
      recommendedActions: field(input.parsedDocument, "main_object")
        ? []
        : ["Revise o objeto antes de decidir."]
    },
    sectionAnalyses: [],
    competitionLevel: mapDecisionCompetitionLevel(nonStandardCount),
    competitionSummary: decision.output.favorPoints[0] ?? "Disputa precisa de revisão rápida.",
    executiveStatus,
    commercialScore: executiveStatus === "PRIORIZAR" ? 82 : 28,
    commercialRecommendation: decision.output.summary,
    pricingPositioningSummary: decision.output.favorPoints[1] ?? "Valor deve ser conferido antes da proposta.",
    marketSourceSummary: decision.output.favorPoints[2] ?? "Sem comparação de mercado nesta rodada.",
    estimatedTotalValueCents,
    items: input.parsedDocument.items.map((item) => ({
      itemLabel: item.itemLabel,
      itemKind: item.itemKind,
      itemCode: item.itemCode,
      itemDescription: item.description,
      source: "DOCUMENT_TEXT" as const,
      sourceReference: item.sourcePage ? `Pagina ${item.sourcePage}` : null,
      quantity: item.quantity,
      unit: item.unit,
      confidence: 0.72,
      notes: item.sourceTextSnippet ? [item.sourceTextSnippet] : []
    })),
    pricingInsights: [],
    clarificationPoints: alerts,
    impugnationPoints: blockers,
    strategyActions: blockers.map((blocker) => blocker.title),
    requiredDocumentHighlights: attentionPoints,
    technicalQualificationNote: attentionPoints.find((alert) =>
      /crea|conselho|respons[aá]vel|alvar[aá]|licen[cç]a|certifica[cç][aã]o|t[eé]cnica/i.test(alert)
    ) ?? null,
    summary: decision.output.summary
  };

  decisionLogger.info("Deterministic decision completed.", {
    analysisId: input.analysisId,
    decision: result.executiveStatus,
    publicDecision: decision.output.decision,
    attentionPointCount: decision.output.attentionPoints.length,
    blockerCount: blockers.length
  });

  return result;
}
