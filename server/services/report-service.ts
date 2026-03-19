import type { PublicSourceCheck } from "@prisma/client";

import type { ReportSnapshot } from "@/lib/report-snapshot";
import type { AnalysisDetail } from "@/types/domain";

const warningMissingRequiredDocument = "Missing required document.";
const warningNoMatchingUpload =
  "Requirement found in edital but no matching document uploaded.";
const warningPossibleExpired = "Possible expired document relative to session date.";

function countStatuses(analysis: AnalysisDetail) {
  return analysis.extractedRequirements.reduce(
    (accumulator, requirement) => {
      const status = requirement.requirementMatch?.status;

      if (!status) {
        return accumulator;
      }

      accumulator[status] += 1;
      return accumulator;
    },
    {
      COMPLIANT: 0,
      PARTIALLY_COMPLIANT: 0,
      NON_COMPLIANT: 0,
      MANUAL_REVIEW: 0
    }
  );
}

function collectCriticalFindings(publicSourceChecks: PublicSourceCheck[]) {
  return publicSourceChecks
    .filter((check) => check.status !== "CLEAR" && check.status !== "NOT_FOUND")
    .map((check) => check.summary);
}

function readJsonArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function readFindingTitles(value: unknown) {
  return readJsonArray(value)
    .map((item) => {
      if (item && typeof item === "object" && "title" in item) {
        return String(item.title).trim();
      }

      return typeof item === "string" ? item.trim() : "";
    })
    .filter(Boolean);
}

function readPricingHighlights(value: unknown) {
  return readJsonArray(value)
    .map((item) => {
      if (!item || typeof item !== "object") {
        return typeof item === "string" ? item.trim() : "";
      }

      const itemTitle = "itemTitle" in item ? String(item.itemTitle).trim() : "Item";
      const summary = "summary" in item ? String(item.summary).trim() : "";

      return summary ? `${itemTitle}: ${summary}` : itemTitle;
    })
    .filter(Boolean);
}

function readStringList(value: unknown) {
  return readJsonArray(value)
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

export function buildReportSnapshot(analysis: AnalysisDetail): ReportSnapshot {
  const statusCounts = countStatuses(analysis);
  const missingDocuments = analysis.extractedRequirements
    .filter((requirement) => {
      const match = requirement.requirementMatch;

      if (!match) {
        return false;
      }

      const matchedDocumentIds = Array.isArray(match.matchedDocumentIds)
        ? (match.matchedDocumentIds as string[])
        : [];
      const warnings = Array.isArray(match.warnings) ? (match.warnings as string[]) : [];

      return (
        match.status === "NON_COMPLIANT" &&
        (matchedDocumentIds.length === 0 ||
          warnings.includes(warningMissingRequiredDocument) ||
          warnings.includes(warningNoMatchingUpload))
      );
    })
    .map((requirement) => requirement.title);

  const manualReviewItems = analysis.extractedRequirements
    .filter((requirement) => requirement.requirementMatch?.status === "MANUAL_REVIEW")
    .map((requirement) => requirement.title);

  const expiredItems = analysis.extractedRequirements
    .filter((requirement) =>
      requirement.requirementMatch?.warnings
        ? (requirement.requirementMatch.warnings as string[]).includes(warningPossibleExpired)
        : false
    )
    .map((requirement) => requirement.title);

  if (analysis.kind === "OPPORTUNITY_SCOUT") {
    const opportunity = analysis.opportunityAssessment;
    const clarificationTitles = opportunity
      ? readFindingTitles(opportunity.clarificationPoints)
      : [];
    const impugnationTitles = opportunity
      ? readFindingTitles(opportunity.impugnationPoints)
      : [];
    const criticalFindings = [
      ...impugnationTitles,
      ...clarificationTitles.filter((item) => !impugnationTitles.includes(item))
    ];
    const summary = opportunity
      ? [
          opportunity.procurementObject
            ? `Objeto em leitura comercial: ${opportunity.procurementObject}.`
            : "Objeto da contratação ainda não estruturado com confiança suficiente.",
          opportunity.competitionSummary ??
            "A competitividade ainda depende de leitura complementar do mercado.",
          clarificationTitles.length > 0
            ? `${clarificationTitles.length} ponto(s) merecem pedido de esclarecimento antes de fechar a proposta.`
            : "Não surgiram pontos fortes de esclarecimento além da revisão operacional padrão.",
          impugnationTitles.length > 0
            ? `${impugnationTitles.length} ponto(s) podem merecer avaliação de impugnação com revisão jurídica complementar.`
            : "Não surgiram pontos críticos claros de impugnação automática no texto atual.",
          `${statusCounts.NON_COMPLIANT} item(ns) da habilitação apresentam possível inconsistência e ${statusCounts.MANUAL_REVIEW} dependem de revisão manual.`
        ].join(" ")
      : "Envie edital e termo de referência para estruturar objeto, itens, mercado, habilitação e leitura estratégica da oportunidade.";

    return {
      reportKind: "OPPORTUNITY_SCOUT",
      summary,
      statusCounts,
      criticalFindings,
      missingDocuments,
      manualReviewItems,
      expiredItems,
      opportunity: opportunity
        ? {
            procurementObject:
              opportunity.procurementObject ??
              "Objeto não estruturado com confiança suficiente.",
            procurementContext: opportunity.procurementContext ?? null,
            competitionLevel: opportunity.competitionLevel,
            competitionSummary:
              opportunity.competitionSummary ??
              "A competitividade ainda depende de leitura complementar do mercado.",
            pricingHighlights: readPricingHighlights(opportunity.pricingInsights),
            clarificationTitles,
            impugnationTitles,
            strategyActions: readStringList(opportunity.strategyActions),
            requiredDocumentHighlights: readStringList(
              opportunity.requiredDocumentHighlights
            )
          }
        : {
            procurementObject: "Objeto ainda não estruturado",
            procurementContext: null,
            competitionLevel: "MANUAL_REVIEW",
            competitionSummary:
              "A competitividade será estimada após a leitura do edital e do termo de referência.",
            pricingHighlights: [],
            clarificationTitles: [],
            impugnationTitles: [],
            strategyActions: [],
            requiredDocumentHighlights: []
          },
      aiInsight: null
    };
  }

  const criticalFindings = collectCriticalFindings(analysis.publicSourceChecks);
  const summary = [
    `${statusCounts.NON_COMPLIANT} requisito(s) com possível inconsistência documental.`,
    `${statusCounts.MANUAL_REVIEW} requisito(s) dependem de revisão manual.`,
    `${criticalFindings.length} alerta(s) foram encontrados em fontes públicas consultadas.`,
    `${expiredItems.length} item(ns) apresentam indício de validade expirada ou janela temporal incompatível com a sessão.`
  ].join(" ");

  return {
    reportKind: "COMPETITOR_REVIEW",
    summary,
    statusCounts,
    criticalFindings,
    missingDocuments,
    manualReviewItems,
    expiredItems,
    opportunity: null,
    aiInsight: null
  };
}
