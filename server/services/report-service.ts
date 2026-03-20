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
  const hasQualificationUploads = analysis.uploadedDocuments.some(
    (document) => document.bucket === "QUALIFICACAO"
  );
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
            : "Objeto da contratacao ainda nao estruturado com confianca suficiente.",
          opportunity.executiveStatus
            ? `Status executivo ${opportunity.executiveStatus === "PRIORIZAR" ? "priorizar" : opportunity.executiveStatus === "ENTRAR_COM_CAUTELA" ? "entrar com cautela" : "nao priorizar"}.`
            : "Status executivo ainda nao consolidado.",
          typeof opportunity.commercialScore === "number"
            ? `Score comercial preliminar ${opportunity.commercialScore}/100.`
            : "Score comercial preliminar ainda nao consolidado.",
          opportunity.commercialRecommendation ??
            "A recomendacao comercial ainda depende de leitura adicional de mercado e habilitacao.",
          opportunity.marketSourceSummary ??
            "A origem da leitura de mercado ainda depende de consolidacao adicional.",
          opportunity.competitionSummary ??
            "A competitividade ainda depende de leitura complementar do mercado.",
          clarificationTitles.length > 0
            ? `${clarificationTitles.length} ponto(s) merecem pedido de esclarecimento antes de fechar a proposta.`
            : "Nao surgiram pontos fortes de esclarecimento alem da revisao operacional padrao.",
          impugnationTitles.length > 0
            ? `${impugnationTitles.length} ponto(s) podem merecer avaliacao de impugnacao com revisao juridica complementar.`
            : "Nao surgiram pontos criticos claros de impugnacao automatica no texto atual.",
          hasQualificationUploads
            ? `${statusCounts.NON_COMPLIANT} item(ns) da habilitacao apresentam possivel inconsistencia e ${statusCounts.MANUAL_REVIEW} dependem de revisao manual.`
            : "A habilitacao abaixo esta em modo checklist: os documentos exigidos foram mapeados, mas ainda nao houve envio documental para auditoria comparativa."
        ].join(" ")
      : "Envie edital e termo de referencia para estruturar objeto, itens, mercado, habilitacao e leitura estrategica da oportunidade.";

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
              opportunity.procurementObject ?? "Objeto nao estruturado com confianca suficiente.",
            procurementContext: opportunity.procurementContext ?? null,
            competitionLevel: opportunity.competitionLevel,
            competitionSummary:
              opportunity.competitionSummary ??
              "A competitividade ainda depende de leitura complementar do mercado.",
            executiveStatus: opportunity.executiveStatus ?? null,
            commercialScore:
              typeof opportunity.commercialScore === "number" ? opportunity.commercialScore : null,
            commercialRecommendation: opportunity.commercialRecommendation ?? null,
            pricingPositioningSummary: opportunity.pricingPositioningSummary ?? null,
            marketSourceSummary: opportunity.marketSourceSummary ?? null,
            pricingHighlights: readPricingHighlights(opportunity.pricingInsights),
            clarificationTitles,
            impugnationTitles,
            strategyActions: readStringList(opportunity.strategyActions),
            requiredDocumentHighlights: readStringList(opportunity.requiredDocumentHighlights)
          }
        : {
            procurementObject: "Objeto ainda nao estruturado",
            procurementContext: null,
            competitionLevel: "MANUAL_REVIEW",
            competitionSummary:
              "A competitividade sera estimada apos a leitura do edital e do termo de referencia.",
            executiveStatus: null,
            commercialScore: null,
            commercialRecommendation: null,
            pricingPositioningSummary: null,
            marketSourceSummary: null,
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
    `${statusCounts.NON_COMPLIANT} requisito(s) com possivel inconsistencia documental.`,
    `${statusCounts.MANUAL_REVIEW} requisito(s) dependem de revisao manual.`,
    `${criticalFindings.length} alerta(s) foram encontrados em fontes publicas consultadas.`,
    `${expiredItems.length} item(ns) apresentam indicio de validade expirada ou janela temporal incompatível com a sessao.`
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
