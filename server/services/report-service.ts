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

  const criticalFindings = collectCriticalFindings(analysis.publicSourceChecks);

  const summary = [
    `${statusCounts.NON_COMPLIANT} requisito(s) com possível inconsistência documental.`,
    `${statusCounts.MANUAL_REVIEW} requisito(s) dependem de revisão manual.`,
    `${criticalFindings.length} alerta(s) foram encontrados em fontes públicas consultadas.`,
    `${expiredItems.length} item(ns) apresentam indício de validade expirada ou janela temporal incompatível com a sessão.`
  ].join(" ");

  return {
    summary,
    statusCounts,
    criticalFindings,
    missingDocuments,
    manualReviewItems,
    expiredItems,
    aiInsight: null
  };
}
