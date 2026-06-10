import type { PublicSourceCheck } from "@prisma/client";

import {
  buildCanonicalFinalDecisionFromAssessment,
  uniqueDecisionItems,
  type FinalDecisionV2
} from "@/lib/final-decision";
import { formatOfficialSessionDateTime } from "@/lib/format";
import type { AnalysisSnapshot } from "@/lib/analysis-snapshot";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/src/lib/bidding/resolve-public-bidding-identity";
import {
  analyzeProcurementObject,
  buildOpportunitySectionAnalyses,
  enrichToTenSections
} from "@/server/services/opportunity/opportunity-document-intelligence";
import type { AnalysisDetail } from "@/types/domain";
import type { ParsedDocument, ParsedFieldKey } from "@/server/services/parser/types";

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

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readStringValue(record: Record<string, unknown>, key: string) {
  const value = record[key];
  if (typeof value === "boolean") {
    return value ? "Sim" : "Não";
  }

  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readNumberValue(record: Record<string, unknown>, key: string) {
  const value = record[key];

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function inferPlatformFromUrl(value: string | null) {
  const normalized = value?.toLowerCase() ?? "";

  if (!normalized) {
    return null;
  }

  if (normalized.includes("bll")) {
    return "BLL Compras";
  }

  if (normalized.includes("licitanet")) {
    return "Licitanet";
  }

  if (normalized.includes("licitar") && normalized.includes("digital")) {
    return "Licitar Digital";
  }

  if (normalized.includes("compras.gov") || normalized.includes("comprasnet")) {
    return "Compras.gov.br";
  }

  if (normalized.includes("bnc")) {
    return "BNC";
  }

  if (normalized.includes("portalcompraspublicas")) {
    return "Portal de Compras Públicas";
  }

  return null;
}

function formatPncpDateTime(value: string | null) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const date = new Date(trimmed);
    if (!Number.isNaN(date.getTime())) {
      const parts = new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).formatToParts(date);
      const readPart = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value ?? "";

      return `${readPart("day")}/${readPart("month")}/${readPart("year")} às ${readPart("hour")}:${readPart("minute")}`;
    }
  }

  return formatOfficialSessionDateTime(value);
}

function formatPncpCurrency(value: number | null) {
  return value != null && value > 0 ? brlFormatter.format(value) : null;
}

function readPncpMetadata(analysis: AnalysisDetail) {
  const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(analysis);
  const references = Array.isArray(analysis.sourceReferences) ? analysis.sourceReferences : [];
  const source =
    references.find((item) => {
      const record = asRecord(item);
      return record.pncp_normalized || record.pncp_raw;
    }) ?? null;
  const normalized = asRecord(asRecord(source).pncp_normalized);
  const raw = asRecord(asRecord(source).pncp_raw);
  const itemCount = readNumberValue(normalized, "itemCount");
  const valueReais = readNumberValue(normalized, "valorEstimado") ?? readNumberValue(raw, "valorTotalEstimado");
  const sourceSystemUrl = readStringValue(raw, "linkSistemaOrigem");

  return {
    available: Boolean(source),
    orgao:
      readStringValue(normalized, "orgaoComprador") ??
      readStringValue(asRecord(raw.orgaoEntidade), "razaoSocial") ??
      readStringValue(asRecord(raw.unidadeOrgao), "nomeUnidade"),
    numeroEdital:
      formatPublicBiddingDisplay(publicIdentity),
    modalidade: readStringValue(normalized, "modalidade") ?? readStringValue(raw, "modalidadeNome"),
    objeto: readStringValue(normalized, "objeto") ?? readStringValue(raw, "objetoCompra"),
    valorEstimado: formatPncpCurrency(valueReais),
    criterioJulgamento: readStringValue(normalized, "criterioJulgamento"),
    modoDisputa: readStringValue(normalized, "modoDisputa") ?? readStringValue(raw, "modoDisputaNome"),
    plataforma: readStringValue(normalized, "plataforma") ?? inferPlatformFromUrl(sourceSystemUrl),
    inicioPropostas:
      formatPncpDateTime(readStringValue(normalized, "dataInicioProposta") ?? readStringValue(raw, "dataAberturaProposta")),
    fimPropostas:
      formatPncpDateTime(readStringValue(normalized, "dataLimiteProposta") ?? readStringValue(raw, "dataEncerramentoProposta")),
    sessao: formatPncpDateTime(readStringValue(normalized, "dataSessao") ?? readStringValue(raw, "dataSessao")),
    exclusivoMeEpp:
      readStringValue(normalized, "exclusivoMeEpp") ??
      readStringValue(normalized, "exclusivo_me_epp") ??
      readStringValue(raw, "exclusivoMeEpp") ??
      readStringValue(raw, "exclusivo_me_epp") ??
      readStringValue(raw, "participacaoExclusivaMEeEPP"),
    divididoItens:
      itemCount != null && itemCount > 0
        ? `${itemCount} item(ns)/lote(s) identificados no PNCP`
        : null
  };
}

function latestParsedDocument(analysis: AnalysisDetail): ParsedDocument | null {
  const value = analysis.editalParsedDocuments?.[0]?.parsedDocumentJson;
  return value && typeof value === "object" ? (value as ParsedDocument) : null;
}

function parsedDisplay(parsedDocument: ParsedDocument | null, key: ParsedFieldKey) {
  const field = parsedDocument?.fields[key];
  return field?.status === "extracted" && field.displayValue ? field.displayValue : null;
}

type EvidenceStatus = "coerente" | "divergente" | "pendente";
type EvidenceConfidence = "ALTA" | "MEDIA" | "BAIXA";

type CriticalFieldEvidence = {
  key: string;
  label: string;
  editalValue: string;
  pncpValue: string;
  status: EvidenceStatus;
  confidence: EvidenceConfidence;
  sourcePage: number | null;
  sourceTextSnippet: string | null;
  rationale: string;
};

type AnalysisQualityGate = {
  publishReady: boolean;
  blockedReasons: string[];
  criticalDivergences: number;
  missingCriticalFields: number;
  computedAt: string;
};

function normalizeCompareValue(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isUnavailableValue(value: string | null | undefined) {
  if (!value) return true;
  const normalized = normalizeCompareValue(value);
  return normalized === "" || normalized === "nao encontrado" || normalized === "ambiguo";
}

function parseCurrencyTextToCents(value: string | null | undefined) {
  if (!value) return null;

  const normalized = value.replace(/\s+/g, " ").trim();
  const match = normalized.match(/\d{1,3}(?:\.\d{3})*(?:,\d{2})|\d+(?:,\d{2})/);
  if (!match) return null;

  const asNumber = Number(match[0].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(asNumber) && asNumber > 0 ? Math.round(asNumber * 100) : null;
}

function compareTextualValues(editalValue: string, pncpValue: string): EvidenceStatus {
  if (isUnavailableValue(editalValue) || isUnavailableValue(pncpValue)) {
    return "pendente";
  }

  return normalizeCompareValue(editalValue) === normalizeCompareValue(pncpValue)
    ? "coerente"
    : "divergente";
}

function compareCurrencyValues(editalValue: string, pncpValue: string): EvidenceStatus {
  if (isUnavailableValue(editalValue) || isUnavailableValue(pncpValue)) {
    return "pendente";
  }

  const editalCents = parseCurrencyTextToCents(editalValue);
  const pncpCents = parseCurrencyTextToCents(pncpValue);

  if (!editalCents || !pncpCents) {
    return compareTextualValues(editalValue, pncpValue);
  }

  const max = Math.max(editalCents, pncpCents);
  const min = Math.max(1, Math.min(editalCents, pncpCents));
  return max / min <= 1.15 ? "coerente" : "divergente";
}

function resolveEvidenceConfidence(input: {
  parsedDocument: ParsedDocument | null;
  key: ParsedFieldKey;
  status: EvidenceStatus;
  hasPncpValue: boolean;
}): EvidenceConfidence {
  const field = input.parsedDocument?.fields[input.key];
  if (field?.status === "missing" || field?.status === "ambiguous") {
    return "BAIXA";
  }

  if (input.status === "coerente" && input.hasPncpValue) {
    return "ALTA";
  }

  if (input.status === "divergente") {
    return "MEDIA";
  }

  return input.hasPncpValue ? "MEDIA" : "BAIXA";
}

function parseQualityDateInput(value: string | null | undefined) {
  if (!value || isUnavailableValue(value)) {
    return null;
  }

  const direct = Date.parse(value);
  if (!Number.isNaN(direct)) {
    return new Date(direct);
  }

  const brMatch = value.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+[aà]s\s+(\d{2}):(\d{2}))?/i);
  if (!brMatch) {
    return null;
  }

  const day = Number(brMatch[1]);
  const month = Number(brMatch[2]);
  const year = Number(brMatch[3]);
  const hour = Number(brMatch[4] ?? "0");
  const minute = Number(brMatch[5] ?? "0");
  const parsed = new Date(Date.UTC(year, month - 1, day, hour, minute));

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildCriticalFieldEvidence(input: {
  parsedDocument: ParsedDocument | null;
  pncp: ReturnType<typeof readPncpMetadata>;
  fallback: {
    orgao: string;
    modalidade: string;
    criterio: string;
    plataforma: string;
    sessao: string;
    valorEstimado: string;
  };
}): CriticalFieldEvidence[] {
  const rows: Array<{
    key: ParsedFieldKey;
    label: string;
    editalValue: string;
    pncpValue: string;
    compare: (editalValue: string, pncpValue: string) => EvidenceStatus;
    rationale: string;
  }> = [
    {
      key: "organ",
      label: "Órgão",
      editalValue: parsedDisplay(input.parsedDocument, "organ") ?? input.fallback.orgao,
      pncpValue: input.pncp.orgao ?? "Não encontrado",
      compare: compareTextualValues,
      rationale: "Divergência de órgão pode indicar associação incorreta do processo."
    },
    {
      key: "modality",
      label: "Modalidade",
      editalValue: parsedDisplay(input.parsedDocument, "modality") ?? input.fallback.modalidade,
      pncpValue: input.pncp.modalidade ?? "Não encontrado",
      compare: compareTextualValues,
      rationale: "Modalidade define rito e regras de participação."
    },
    {
      key: "judgment_criteria",
      label: "Critério",
      editalValue: parsedDisplay(input.parsedDocument, "judgment_criteria") ?? input.fallback.criterio,
      pncpValue: input.pncp.criterioJulgamento ?? "Não encontrado",
      compare: compareTextualValues,
      rationale: "Critério orienta estratégia de proposta e disputa."
    },
    {
      key: "platform",
      label: "Plataforma",
      editalValue: parsedDisplay(input.parsedDocument, "platform") ?? input.fallback.plataforma,
      pncpValue: input.pncp.plataforma ?? "Não encontrado",
      compare: compareTextualValues,
      rationale: "Plataforma incorreta gera risco operacional de participação."
    },
    {
      key: "session_datetime",
      label: "Sessão pública",
      editalValue: parsedDisplay(input.parsedDocument, "session_datetime") ?? input.fallback.sessao,
      pncpValue: input.pncp.sessao ?? "Não encontrado",
      compare: compareTextualValues,
      rationale: "Data da sessão é o marco operacional mais crítico da decisão."
    },
    {
      key: "estimated_total_value",
      label: "Valor estimado",
      editalValue: parsedDisplay(input.parsedDocument, "estimated_total_value") ?? input.fallback.valorEstimado,
      pncpValue: input.pncp.valorEstimado ?? "Não encontrado",
      compare: compareCurrencyValues,
      rationale: "Valor estimado orienta viabilidade econômica e margem."
    }
  ];

  return rows.map((row) => {
    const parsedField = input.parsedDocument?.fields[row.key];
    const status = row.compare(row.editalValue, row.pncpValue);
    return {
      key: row.key,
      label: row.label,
      editalValue: row.editalValue,
      pncpValue: row.pncpValue,
      status,
      confidence: resolveEvidenceConfidence({
        parsedDocument: input.parsedDocument,
        key: row.key,
        status,
        hasPncpValue: !isUnavailableValue(row.pncpValue)
      }),
      sourcePage: parsedField?.sourcePage ?? null,
      sourceTextSnippet: parsedField?.sourceTextSnippet ?? null,
      rationale: row.rationale
    };
  });
}

function buildAnalysisQualityGate(input: {
  evidence: CriticalFieldEvidence[];
  sessionValue: string | null;
}): AnalysisQualityGate {
  const blockedReasons: string[] = [];
  const criticalDivergences = input.evidence.filter((row) => row.status === "divergente").length;
  const missingCriticalFields = input.evidence.filter((row) => row.status === "pendente").length;

  if (criticalDivergences > 0) {
    blockedReasons.push(`Há ${criticalDivergences} divergência(s) em campos críticos entre edital e PNCP.`);
  }

  if (missingCriticalFields >= 3) {
    blockedReasons.push(
      "Campos críticos insuficientes para publicação automática; revisar extração estruturada."
    );
  }

  const sessionDate = parseQualityDateInput(input.sessionValue);
  if (sessionDate && sessionDate.getTime() < Date.now() - 60 * 60 * 1000) {
    blockedReasons.push("Sessão pública aparentemente já encerrada; exigir revisão manual antes da publicação.");
  }

  return {
    publishReady: blockedReasons.length === 0,
    blockedReasons,
    criticalDivergences,
    missingCriticalFields,
    computedAt: new Date().toISOString()
  };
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

  return buildCanonicalFinalDecisionFromAssessment(opportunity, {
    agency: input.analysis.agency,
    sessionDate: input.analysis.sessionDate.toISOString(),
    estimatedTotalValueLabel: input.estimatedTotalValueLabel,
    additionalFavorPoints: input.pricingHighlights,
    additionalAttentionPoints: [
      ...input.objectRisks,
      ...input.clarificationTitles,
      ...input.impugnationTitles
    ]
  });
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

export function buildAnalysisSnapshot(analysis: AnalysisDetail): AnalysisSnapshot {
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
    const parsedDocument = latestParsedDocument(analysis);
    const sourceText = buildOpportunitySourceText(analysis);
    const pncp = readPncpMetadata(analysis);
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
    let finalDecision = buildFinalDecision({
      analysis,
      estimatedTotalValueLabel,
      clarificationTitles,
      impugnationTitles,
      pricingHighlights,
      objectRisks: objectDiagnostics?.risks ?? []
    });
    const missingDecisionData = parsedDocument
      ? uniqueDecisionItems(
          [
            !(pncp.objeto ?? parsedDisplay(parsedDocument, "main_object") ?? opportunity?.procurementObject)
              ? "objeto"
              : null,
            !(pncp.valorEstimado ?? parsedDisplay(parsedDocument, "estimated_total_value") ?? estimatedTotalValueLabel)
              ? "valor estimado"
              : null,
            !(pncp.sessao ?? pncp.fimPropostas) &&
            !parsedDisplay(parsedDocument, "session_datetime") &&
            !parsedDisplay(parsedDocument, "proposal_deadline")
              ? "sessão ou fim de propostas"
              : null
          ],
          3
        )
      : [];

    if (missingDecisionData.length > 0) {
      finalDecision = {
        ...finalDecision,
        attentionPoints: uniqueDecisionItems(
          [
            ...finalDecision.attentionPoints,
            "Decisão preservada com base nos dados estruturados disponíveis.",
            ...missingDecisionData.map((item) => `Ponto para confirmar antes da proposta: ${item}.`)
          ],
          8
        )
      };
    }
    const structuredAnalysis = {
      resumo: {
        orgao: pncp.orgao ?? parsedDisplay(parsedDocument, "organ") ?? analysis.agency ?? null,
        numero_edital: pncp.numeroEdital ?? parsedDisplay(parsedDocument, "notice_number") ?? analysis.editalNumber ?? null,
        modalidade: pncp.modalidade ?? parsedDisplay(parsedDocument, "modality"),
        objeto: pncp.objeto ?? parsedDisplay(parsedDocument, "main_object") ?? opportunity?.procurementObject ?? null,
        valor_estimado: pncp.valorEstimado ?? parsedDisplay(parsedDocument, "estimated_total_value") ?? estimatedTotalValueLabel,
        criterio_julgamento: pncp.criterioJulgamento ?? parsedDisplay(parsedDocument, "judgment_criteria"),
        modo_disputa: pncp.modoDisputa ?? parsedDisplay(parsedDocument, "dispute_mode"),
        plataforma: pncp.plataforma ?? parsedDisplay(parsedDocument, "platform")
      },
      execucao:
        uniqueDecisionItems(
          [
            opportunity?.procurementContext,
            opportunity?.technicalQualificationNote,
            objectDiagnostics?.summary
          ],
          3
        ).join(" ") || "Prazos e condições de entrega ainda não foram localizados com clareza no edital.",
      prazos: {
        data_inicio_propostas: pncp.inicioPropostas ?? parsedDisplay(parsedDocument, "proposal_start"),
        data_fim_propostas: pncp.fimPropostas ?? parsedDisplay(parsedDocument, "proposal_deadline"),
        data_sessao:
          pncp.sessao ??
          parsedDisplay(parsedDocument, "session_datetime") ??
          pncp.fimPropostas ??
          parsedDisplay(parsedDocument, "proposal_deadline")
      },
      classificacao: {
        exclusivo_me_epp: pncp.exclusivoMeEpp ?? parsedDisplay(parsedDocument, "exclusive_me_epp"),
        dividido_itens: pncp.divididoItens ?? parsedDisplay(parsedDocument, "divided_items")
      },
      analise: {
        pontos_criticos: finalDecision.attentionPoints,
        pontos_favoraveis: finalDecision.favorPoints,
        lacunas: uniqueDecisionItems(
          [
            !opportunity?.procurementContext ? "Prazo e condições de entrega ainda não foram consolidados do edital." : null,
            readStringList(opportunity?.requiredDocumentHighlights).length === 0
              ? "Documentos de habilitação ainda não foram consolidados do edital."
              : null,
            !opportunity?.technicalQualificationNote
              ? "Exigências técnicas de habilitação ainda dependem de revisão do edital."
              : null
          ],
          6
        )
      },
      decisao: finalDecision
    };
    const criticalFieldEvidence = buildCriticalFieldEvidence({
      parsedDocument,
      pncp,
      fallback: {
        orgao: analysis.agency,
        modalidade: structuredAnalysis.resumo.modalidade ?? "Não encontrado",
        criterio: structuredAnalysis.resumo.criterio_julgamento ?? "Não encontrado",
        plataforma: structuredAnalysis.resumo.plataforma ?? "Não encontrado",
        sessao: structuredAnalysis.prazos.data_sessao ?? "Não encontrado",
        valorEstimado: structuredAnalysis.resumo.valor_estimado ?? "Não encontrado"
      }
    });
    const analysisQuality = buildAnalysisQualityGate({
      evidence: criticalFieldEvidence,
      sessionValue: structuredAnalysis.prazos.data_sessao ?? structuredAnalysis.prazos.data_fim_propostas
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
      snapshotKind: "OPPORTUNITY_SCOUT",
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
            structuredAnalysis,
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
            sectionAnalyses: sectionAnalyses.length > 0 ? enrichToTenSections(sectionAnalyses) : [],
            criticalFieldEvidence,
            analysisQuality,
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
            structuredAnalysis,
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
            criticalFieldEvidence: [],
            analysisQuality: {
              publishReady: false,
              blockedReasons: [
                "Sem oportunidade consolidada no snapshot; publicação automática bloqueada."
              ],
              criticalDivergences: 0,
              missingCriticalFields: 6,
              computedAt: new Date().toISOString()
            },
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
    snapshotKind: "COMPETITOR_REVIEW",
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
