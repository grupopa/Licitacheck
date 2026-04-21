import type { PublicSourceCheck } from "@prisma/client";

import {
  executiveStatusToFinalDecision,
  uniqueDecisionItems,
  type FinalDecisionV2
} from "@/lib/final-decision";
import type { ReportSnapshot } from "@/lib/report-snapshot";
import {
  analyzeProcurementObject,
  buildOpportunitySectionAnalyses
} from "@/server/services/opportunity/opportunity-document-intelligence";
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

function buildOpportunitySourceText(analysis: AnalysisDetail) {
  const bucketPriority = ["EDITAL", "TERMO_REFERENCIA"] as const;

  return analysis.uploadedDocuments
    .filter(
      (document) => document.bucket === "EDITAL" || document.bucket === "TERMO_REFERENCIA"
    )
    .sort(
      (left, right) =>
        bucketPriority.indexOf(left.bucket === "EDITAL" ? "EDITAL" : "TERMO_REFERENCIA") -
        bucketPriority.indexOf(right.bucket === "EDITAL" ? "EDITAL" : "TERMO_REFERENCIA")
    )
    .map((document) => document.extractedText?.trim() ?? "")
    .filter(Boolean)
    .join("\n\n");
}

function readOpportunityItemSignals(value: unknown) {
  return readJsonArray(value)
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const record = item as Record<string, unknown>;
      return {
        itemLabel: typeof record.itemLabel === "string" ? record.itemLabel.trim() : "Item",
        itemDescription:
          typeof record.itemDescription === "string"
            ? record.itemDescription.trim()
            : "Descricao nao informada",
        quantity: typeof record.quantity === "number" ? record.quantity : null,
        unit: typeof record.unit === "string" ? record.unit.trim() || null : null,
        confidence: typeof record.confidence === "number" ? record.confidence : 0.5
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

function readOpportunityFindings(value: unknown) {
  return readJsonArray(value)
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const record = item as Record<string, unknown>;
      const title = typeof record.title === "string" ? record.title.trim() : "";
      const description = typeof record.description === "string" ? record.description.trim() : "";
      const suggestedAction =
        typeof record.suggestedAction === "string" ? record.suggestedAction.trim() : "";
      const legalBasis = typeof record.legalBasis === "string" ? record.legalBasis.trim() : "";
      const severity: "attention" | "critical" =
        record.severity === "critical" ? "critical" : "attention";

      if (!title || !description) {
        return null;
      }

      return {
        title,
        description,
        severity,
        suggestedAction,
        legalBasis
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
}

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatBrlFromCents(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  return brlFormatter.format(value / 100);
}

function buildFinalDecision(input: {
  analysis: AnalysisDetail;
  estimatedTotalValueLabel: string | null;
  clarificationTitles: string[];
  impugnationTitles: string[];
  pricingHighlights: string[];
  objectRisks: string[];
}): FinalDecisionV2 {
  const opportunity = input.analysis.opportunityAssessment;
  const decision = executiveStatusToFinalDecision(opportunity?.executiveStatus);

  return {
    decision,
    summary:
      opportunity?.commercialRecommendation ??
      (decision === "PARTICIPAR"
        ? "Edital recomendado para participação com base na leitura comercial atual."
        : "Edital não recomendado para participação nas condições atuais."),
    favorPoints: uniqueDecisionItems(
      [
        opportunity?.competitionSummary,
        opportunity?.pricingPositioningSummary,
        opportunity?.marketSourceSummary,
        ...input.pricingHighlights
      ],
      6
    ),
    attentionPoints: uniqueDecisionItems(
      [
        ...input.objectRisks,
        ...input.clarificationTitles,
        ...input.impugnationTitles,
        ...readStringList(opportunity?.requiredDocumentHighlights),
        ...readStringList(opportunity?.strategyActions)
      ],
      8
    ),
    basicInfo: {
      objeto: opportunity?.procurementObject ?? null,
      orgao: input.analysis.agency ?? null,
      dataSessao: input.analysis.sessionDate.toISOString(),
      valorEstimado: input.estimatedTotalValueLabel
    },
    sourceVersion: "v2"
  };
}

function readItemHighlights(value: unknown, maxItems = 12) {
  return readJsonArray(value)
    .map((item) => {
      if (!item || typeof item !== "object") {
        return "";
      }

      const itemLabel = "itemLabel" in item ? String(item.itemLabel).trim() : "";
      const itemDescription = "itemDescription" in item ? String(item.itemDescription).trim() : "";
      const quantity =
        "quantity" in item && typeof item.quantity === "number" && Number.isFinite(item.quantity)
          ? item.quantity
          : null;
      const unit = "unit" in item ? String(item.unit ?? "").trim() : "";
      const source = "source" in item ? String(item.source ?? "").trim() : "";

      const title = itemLabel || "Item";
      const description = itemDescription || "Descricao nao detalhada";
      const qtyPart = quantity != null ? `${quantity}${unit ? ` ${unit}` : ""}` : "";
      const sourcePart = source ? `fonte ${source}` : "";
      const detail = [qtyPart, sourcePart].filter(Boolean).join(" | ");
      const merged = detail ? `${title}: ${description} (${detail})` : `${title}: ${description}`;

      return merged.length > 220 ? `${merged.slice(0, 217)}...` : merged;
    })
    .filter(Boolean)
    .slice(0, maxItems);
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
    const sourceText = buildOpportunitySourceText(analysis);
    const clarificationTitles = opportunity
      ? readFindingTitles(opportunity.clarificationPoints)
      : [];
    const impugnationTitles = opportunity
      ? readFindingTitles(opportunity.impugnationPoints)
      : [];
    const opportunityItems = opportunity ? readOpportunityItemSignals(opportunity.itemsSnapshot) : [];
    const clarificationFindings = opportunity
      ? readOpportunityFindings(opportunity.clarificationPoints)
      : [];
    const impugnationFindings = opportunity
      ? readOpportunityFindings(opportunity.impugnationPoints)
      : [];
    const objectDiagnostics = opportunity?.procurementObject
      ? analyzeProcurementObject({
          procurementObject: opportunity.procurementObject,
          combinedText: sourceText,
          items: opportunityItems
        })
      : null;
    const sectionAnalyses =
      opportunity && objectDiagnostics
        ? buildOpportunitySectionAnalyses({
            combinedText: sourceText,
            procurementObject: opportunity.procurementObject ?? "Objeto nao estruturado",
            procurementContext: opportunity.procurementContext ?? null,
            objectDiagnostics,
            items: opportunityItems,
            requirements: analysis.extractedRequirements.map((requirement) => ({
              title: requirement.title,
              category: requirement.category
            })),
            clarificationPoints: clarificationFindings,
            impugnationPoints: impugnationFindings,
            competitionLevel: opportunity.competitionLevel,
            competitionSummary:
              opportunity.competitionSummary ??
              "Competitividade ainda dependente de consolidacao adicional.",
            pricingInsightsCount: readJsonArray(opportunity.pricingInsights).length
          })
        : [];
    const criticalFindings = [
      ...impugnationTitles,
      ...clarificationTitles.filter((item) => !impugnationTitles.includes(item)),
      ...(objectDiagnostics?.readabilityLevel === "LOW"
        ? objectDiagnostics.risks.map((risk) => `Objeto com baixa legibilidade: ${risk}`)
        : [])
    ];
    const itemHighlights = opportunity ? readItemHighlights(opportunity.itemsSnapshot) : [];
    const pricingHighlights = opportunity ? readPricingHighlights(opportunity.pricingInsights) : [];
    const itemsCount = opportunity ? readJsonArray(opportunity.itemsSnapshot).length : 0;
    const estimatedTotalValueLabel = opportunity
      ? formatBrlFromCents(opportunity.estimatedTotalValueCents)
      : null;
    const finalDecision = buildFinalDecision({
      analysis,
      estimatedTotalValueLabel,
      clarificationTitles,
      impugnationTitles,
      pricingHighlights,
      objectRisks: objectDiagnostics?.risks ?? []
    });
    const summary = opportunity
      ? [
          opportunity.procurementObject
            ? `Objeto em leitura comercial: ${opportunity.procurementObject}.`
            : "Objeto da contratacao ainda nao estruturado com confianca suficiente.",
          objectDiagnostics
            ? `Legibilidade do objeto em nivel ${objectDiagnostics.readabilityLevel.toLowerCase()} com score ${objectDiagnostics.clarityScore}/100.`
            : "Legibilidade do objeto ainda depende de consolidacao adicional.",
          opportunity.executiveStatus
            ? `Decisao final ${finalDecision.decision.toLowerCase()}.`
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
          estimatedTotalValueLabel
            ? `Valor estimado consolidado: ${estimatedTotalValueLabel}.`
            : "Valor estimado consolidado ainda depende de validacao manual.",
          itemsCount > 0
            ? `${itemsCount} item(ns) estruturados para apoio da decisao.`
            : "Itens estruturados ainda nao consolidados.",
          sectionAnalyses.length > 0
            ? `${sectionAnalyses.length} bloco(s) de leitura estruturada reforcam objeto, prazos, habilitacao e risco.`
            : "A leitura por secoes ainda depende de contexto adicional do edital.",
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
      : "Envie edital e termo de referencia para estruturar objeto, itens, mercado, habilitacao e leitura estrategica da licitacao.";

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
            finalDecision,
            commercialRecommendation: opportunity.commercialRecommendation ?? null,
            pricingPositioningSummary: opportunity.pricingPositioningSummary ?? null,
            marketSourceSummary: opportunity.marketSourceSummary ?? null,
            estimatedTotalValueCents:
              typeof opportunity.estimatedTotalValueCents === "number"
                ? opportunity.estimatedTotalValueCents
                : null,
            itemsCount,
            itemHighlights,
            pricingHighlights,
            objectDiagnostics: objectDiagnostics ?? undefined,
            sectionAnalyses,
            clarificationTitles,
            impugnationTitles,
            strategyActions: [
              ...new Set([
                ...readStringList(opportunity.strategyActions),
                ...(objectDiagnostics?.recommendedActions ?? [])
              ])
            ],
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
            finalDecision,
            commercialRecommendation: null,
            pricingPositioningSummary: null,
            marketSourceSummary: null,
            estimatedTotalValueCents: null,
            itemsCount: null,
            itemHighlights: [],
            pricingHighlights: [],
            objectDiagnostics: undefined,
            sectionAnalyses: [],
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
