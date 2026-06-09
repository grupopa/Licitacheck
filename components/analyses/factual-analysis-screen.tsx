"use client";

import { useMemo, useState, useEffect } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  CircleDollarSign,
  Download,
  ExternalLink,
  FileText,
  GaugeCircle,
  Info,
  Loader2,
  Printer,
  ShieldAlert
} from "lucide-react";

import { ReextractDocumentButton, RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { CorrectEditalUploadButton } from "@/components/analyses/correct-edital-upload-button";
import { AiLabReport } from "@/components/analyses/ai-lab-report";
import { formatCurrencyBRL, formatOfficialSessionDateTime } from "@/lib/format";
import { buildAiLabReportDataFromInsight } from "@/lib/ai-lab-report";
import type { AnalysisDetailView, DealBreakerFlagView, GoNoGoScoreView } from "@/types/view-models";

type ParsedFieldView = {
  normalizedValue?: string | number | null;
  displayValue?: string;
  sourcePage?: number | null;
  sourceTextSnippet?: string;
  matchedLabel?: string;
  status?: "extracted" | "ambiguous" | "missing";
};

type DecisionLabel = "PARTICIPAR" | "PARTICIPAR_COM_ATENCAO" | "ANALISAR_MANUALMENTE" | "NAO_PRIORIZAR" | "NAO_PARTICIPAR" | "ANALISAR" | "DESCARTAR";

const FIELD_LABELS: Record<string, string> = {
  organ: "órgão",
  notice_number: "edital",
  process_number: "processo",
  modality: "modalidade",
  main_object: "objeto",
  proposal_start: "início de propostas",
  proposal_deadline: "fim de propostas",
  session_datetime: "data da sessão",
  estimated_total_value: "valor estimado",
  judgment_criteria: "critério de julgamento",
  dispute_mode: "modo de disputa",
  platform: "plataforma",
  exclusive_me_epp: "exclusivo ME/EPP",
  divided_items: "dividido em itens"
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function parsedFields(analysis: AnalysisDetailView) {
  return asRecord(asRecord(analysis.parsedDocument).fields) as Record<string, ParsedFieldView>;
}

function readNestedString(record: Record<string, unknown>, path: string[]) {
  let current: unknown = record;

  for (const key of path) {
    current = asRecord(current)[key];
  }

  return typeof current === "string" && current.trim() ? current.trim() : null;
}

function readString(record: Record<string, unknown>, key: string) {
  const value = record[key];
  if (typeof value === "boolean") {
    return value ? "Sim" : "Não";
  }

  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readNumber(record: Record<string, unknown>, key: string) {
  const value = record[key];

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function formatPncpDate(value: string | null) {
  if (!value) {
    return null;
  }

  return formatOfficialSessionDateTime(value);
}

function formatPncpCurrency(value: number | null) {
  return value != null && value > 0 ? formatCurrencyBRL(Math.round(value * 100)) : null;
}

function inferPlatformFromUrl(value: string | null) {
  const normalized = value?.toLowerCase() ?? "";

  if (!normalized) {
    return null;
  }

  if (normalized.includes("bll")) {
    return "BLL Compras";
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

function pncpMetadata(analysis: AnalysisDetailView) {
  const source = analysis.sourceReferences.find((reference) => reference.pncp_normalized || reference.pncp_raw);
  const normalized = asRecord(source?.pncp_normalized);
  const raw = asRecord(source?.pncp_raw);
  const itemCount =
    readNumber(normalized, "itemCount") ??
    analysis.opportunityAssessment?.items.filter((item) => item.source === "PNCP_STRUCTURED").length ??
    null;
  const valueReais = readNumber(normalized, "valorEstimado") ?? readNumber(raw, "valorTotalEstimado");
  const sourceSystemUrl = readString(raw, "linkSistemaOrigem");

  return {
    object: readString(normalized, "objeto") ?? readString(raw, "objetoCompra"),
    agency:
      readString(normalized, "orgaoComprador") ??
      readNestedString(raw, ["orgaoEntidade", "razaoSocial"]) ??
      readNestedString(raw, ["unidadeOrgao", "nomeUnidade"]),
    modality: readString(normalized, "modalidade") ?? readString(raw, "modalidadeNome"),
    proposalStart:
      formatPncpDate(readString(normalized, "dataInicioProposta") ?? readString(raw, "dataAberturaProposta")),
    proposalDeadline:
      formatPncpDate(readString(normalized, "dataLimiteProposta") ?? readString(raw, "dataEncerramentoProposta")),
    session: formatPncpDate(readString(normalized, "dataSessao") ?? readString(raw, "dataSessao")),
    estimatedValue: formatPncpCurrency(valueReais),
    status: readString(normalized, "situacao") ?? readString(raw, "situacaoCompraNome"),
    priceRegistry:
      readString(normalized, "registroPreco") ??
      readString(raw, "registroPreco") ??
      readString(raw, "srp") ??
      readString(raw, "registroPrecoNome"),
    judgmentCriteria: readString(normalized, "criterioJulgamento"),
    disputeMode: readString(normalized, "modoDisputa") ?? readString(raw, "modoDisputaNome"),
    platform: readString(normalized, "plataforma") ?? inferPlatformFromUrl(sourceSystemUrl),
    itemsOrLots:
      itemCount != null && itemCount > 0
        ? `${itemCount} item(ns)/lote(s) identificados no PNCP`
        : null
  };
}

function fieldValue(field: ParsedFieldView | undefined, fallback: string) {
  if (!field || field.status === "missing") {
    return fallback;
  }

  if (field.status === "ambiguous") {
    return "Ambíguo";
  }

  return field.displayValue || fallback;
}

function pncpFirstFieldValue(
  field: ParsedFieldView | undefined,
  pncpValue: string | null | undefined,
  fallback = "Não encontrado"
) {
  return pncpValue ?? fieldValue(field, fallback);
}

function sourceAccessLinks(analysis: AnalysisDetailView) {
  const documentLinks = analysis.sourceReferences
    .filter((reference) => {
      const normalized = `${reference.type ?? ""} ${reference.label}`.toLowerCase();
      return reference.type === "document" || normalized.includes("arquivo") || normalized.includes("edital");
    })
    .map((reference) => ({
      label: reference.isPrimary ? "Baixar edital principal" : "Baixar anexo do edital",
      url: reference.documentUrl ?? reference.url,
      fileName: reference.fileName ?? reference.label,
      isPrimary: Boolean(reference.isPrimary)
    }))
    .filter((reference) => reference.url)
    .sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary));
  const pncpLink = analysis.sourceReferences.find(
    (reference) => reference.source === "pncp" || reference.label.toLowerCase().includes("pncp")
  );
  const processLink = analysis.sourceReferences.find((reference) =>
    reference.label.toLowerCase().includes("processo")
  );

  return {
    primaryDocument: documentLinks[0] ?? null,
    additionalDocuments: documentLinks.slice(1, 4),
    pncpUrl: pncpLink?.url ?? null,
    processUrl: processLink?.url ?? null
  };
}

function decisionTone(decision: DecisionLabel) {
  if (decision === "PARTICIPAR") {
    return {
      wrap: "border-emerald-300/70 bg-emerald-50 dark:border-emerald-400/25 dark:bg-emerald-400/10",
      text: "text-emerald-800 dark:text-emerald-300",
      pill: "bg-emerald-600 text-foreground",
      icon: CheckCircle2
    };
  }

  if (decision === "PARTICIPAR_COM_ATENCAO" || decision === "ANALISAR" || decision === "ANALISAR_MANUALMENTE") {
    return {
      wrap: "border-amber-300/70 bg-amber-50/80 dark:border-amber-400/25 dark:bg-amber-400/10",
      text: "text-amber-900 dark:text-amber-200",
      pill: "bg-amber-500 text-foreground",
      icon: Info
    };
  }

  return {
    wrap: "border-rose-300/70 bg-rose-50 dark:border-rose-400/25 dark:bg-rose-400/10",
    text: "text-rose-800 dark:text-rose-200",
    pill: "bg-rose-600 text-foreground",
    icon: ShieldAlert
  };
}

function decisionSummary(decision: DecisionLabel) {
  if (decision === "PARTICIPAR") {
    return "Vale a pena participar. O edital está bem alinhado com sua atuação.";
  }

  if (decision === "PARTICIPAR_COM_ATENCAO" || decision === "ANALISAR") {
    return "Vale analisar com cautela. Há sinais para avaliar antes de decidir.";
  }

  if (decision === "ANALISAR_MANUALMENTE") {
    return "Dados insuficientes para recomendação automatizada. Revisão manual necessária.";
  }

  return "Não priorizar sem uma conferência final dos pontos de atenção.";
}

function formatDecisionDisplay(input: {
  decision: DecisionLabel;
  summary?: string | null;
  hasParsedDocument: boolean;
}) {
  const normalizedSummary = input.summary?.toLowerCase() ?? "";

  if (
    input.decision === "ANALISAR" &&
    (normalizedSummary.includes("inconclusiva") ||
      normalizedSummary.includes("extração incompleta") ||
      normalizedSummary.includes("extracao incompleta"))
  ) {
    return {
      label: "ANALISAR COM CAUTELA",
      summary:
        "A licitação tem sinais úteis, mas alguns pontos pesam contra. Compare os riscos e as oportunidades antes de preparar a proposta."
    };
  }

  if ((input.decision === "ANALISAR" || input.decision === "ANALISAR_MANUALMENTE") && input.hasParsedDocument) {
    return {
      label: "ANALISAR COM CAUTELA",
      summary: !input.summary
        ? "A licitação tem sinais interessantes, mas pede uma decisão ponderada antes da proposta."
        : input.summary
    };
  }

  if (input.decision === "NAO_PARTICIPAR" || input.decision === "DESCARTAR" || input.decision === "NAO_PRIORIZAR") {
    return {
      label: "NÃO PRIORIZAR",
      summary:
        "Os sinais atuais pesam contra a participação. Use esta recomendação como apoio e confira os pontos críticos antes de descartar de vez."
    };
  }

  return {
    label: input.decision.replaceAll("_", " "),
    summary: input.summary ?? decisionSummary(input.decision)
  };
}

function filterDisplayAlerts(input: {
  alerts: string[];
  estimatedValue: string;
  hasParsedDocument: boolean;
}) {
  const hasEstimatedValue = input.estimatedValue !== "Não encontrado";

  return input.alerts.filter((alert) => {
    const normalized = alert.toLowerCase();

    if (
      /extra[cç][aã]o incompleta/.test(normalized) ||
      /leitura documental parcial/.test(normalized) ||
      /decis[aã]o inconclusiva/.test(normalized)
    ) {
      return false;
    }

    if (hasEstimatedValue && normalized.includes("valor estimado")) {
      return false;
    }

    return true;
  });
}

function hasExtractedValue(field: ParsedFieldView | undefined) {
  return field?.status === "extracted" && Boolean(field.displayValue);
}

function resolveSessionDisplay(input: {
  sessionField: ParsedFieldView | undefined;
  proposalDeadlineField: ParsedFieldView | undefined;
  pncpSession?: string | null;
  pncpProposalDeadline?: string | null;
  analysisSessionDate: string | Date | null;
}) {
  if (input.pncpSession || hasExtractedValue(input.sessionField)) {
    return {
      value: pncpFirstFieldValue(
        input.sessionField,
        input.pncpSession,
        input.analysisSessionDate ? formatOfficialSessionDateTime(input.analysisSessionDate) : "Não encontrado"
      ),
      note: null as string | null
    };
  }

  const proposalDeadline = pncpFirstFieldValue(input.proposalDeadlineField, input.pncpProposalDeadline);
  if (proposalDeadline !== "Não encontrado") {
    return {
      value: proposalDeadline,
      note: "Sessão pública não apareceu com segurança; usando o fim do recebimento de propostas como referência operacional."
    };
  }

  return {
    value: input.analysisSessionDate ? formatOfficialSessionDateTime(input.analysisSessionDate) : "Não encontrado",
    note: null
  };
}

type TimelineItem = {
  label: string;
  value: string;
  source: "PNCP" | "Edital" | "Fallback";
  note: string;
};

type ConsistencyStatus = "coerente" | "divergente" | "pendente";
type TrustLevel = "ALTA" | "MEDIA" | "BAIXA";

type ConsistencyRow = {
  label: string;
  editalValue: string;
  pncpValue: string;
  status: ConsistencyStatus;
  trust: TrustLevel;
  note: string;
};

function parseCurrencyTextToCents(value: string | null | undefined) {
  if (!value) return null;

  const normalized = value.replace(/\s+/g, " ").trim();
  const match = normalized.match(/\d{1,3}(?:\.\d{3})*(?:,\d{2})|\d+(?:,\d{2})/);

  if (!match) {
    return null;
  }

  const asNumber = Number(match[0].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(asNumber) && asNumber > 0 ? Math.round(asNumber * 100) : null;
}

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

function compareTextualValues(editalValue: string, pncpValue: string): ConsistencyStatus {
  if (isUnavailableValue(editalValue) || isUnavailableValue(pncpValue)) {
    return "pendente";
  }

  const a = normalizeCompareValue(editalValue);
  const b = normalizeCompareValue(pncpValue);
  return a === b ? "coerente" : "divergente";
}

function compareCurrencyValues(editalValue: string, pncpValue: string): ConsistencyStatus {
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

function resolveTrustLevel(input: {
  field: ParsedFieldView | undefined;
  pncpValue?: string | null;
  status: ConsistencyStatus;
}): TrustLevel {
  if (input.field?.status === "ambiguous" || input.field?.status === "missing") {
    return "BAIXA";
  }

  if (input.status === "coerente" && input.pncpValue) {
    return "ALTA";
  }

  if (input.status === "divergente") {
    return "MEDIA";
  }

  return input.pncpValue ? "MEDIA" : "BAIXA";
}

function buildTimeline(input: {
  proposalStart: string;
  proposalDeadline: string;
  sessionDisplay: { value: string; note: string | null };
  pncp: ReturnType<typeof pncpMetadata>;
  fields: Record<string, ParsedFieldView>;
}): TimelineItem[] {
  return [
    {
      label: "Início de propostas",
      value: input.proposalStart,
      source: input.pncp.proposalStart ? "PNCP" : hasExtractedValue(input.fields.proposal_start) ? "Edital" : "Fallback",
      note: input.pncp.proposalStart
        ? "Fonte oficial PNCP para janela de cadastro."
        : "Confirmado no edital quando disponível."
    },
    {
      label: "Fim de propostas",
      value: input.proposalDeadline,
      source: input.pncp.proposalDeadline ? "PNCP" : hasExtractedValue(input.fields.proposal_deadline) ? "Edital" : "Fallback",
      note: "Marco operacional limite para envio de proposta."
    },
    {
      label: "Sessão pública",
      value: input.sessionDisplay.value,
      source: input.pncp.session
        ? "PNCP"
        : hasExtractedValue(input.fields.session_datetime)
          ? "Edital"
          : "Fallback",
      note:
        input.sessionDisplay.note ??
        "Data/hora de abertura da disputa para gestão operacional."
    }
  ];
}

function resolveEstimatedValue(input: {
  pncpEstimatedValue: string | null;
  parsedEstimatedField: ParsedFieldView | undefined;
  decisionEstimatedValue: string | null | undefined;
  opportunityEstimatedTotalValueCents?: number | null;
}) {
  const candidates: Array<{ source: string; cents: number }> = [];

  const pncpCents = parseCurrencyTextToCents(input.pncpEstimatedValue);
  if (pncpCents) {
    candidates.push({ source: "PNCP", cents: pncpCents });
  }

  const fieldNormalized = input.parsedEstimatedField?.normalizedValue;
  if (typeof fieldNormalized === "number" && Number.isFinite(fieldNormalized) && fieldNormalized > 0) {
    candidates.push({ source: "Edital extraído", cents: Math.round(fieldNormalized * 100) });
  }

  const decisionCents = parseCurrencyTextToCents(input.decisionEstimatedValue ?? null);
  if (decisionCents) {
    candidates.push({ source: "Decisão consolidada", cents: decisionCents });
  }

  if (
    typeof input.opportunityEstimatedTotalValueCents === "number" &&
    Number.isFinite(input.opportunityEstimatedTotalValueCents) &&
    input.opportunityEstimatedTotalValueCents > 0
  ) {
    candidates.push({ source: "OpportunityAssessment", cents: Math.round(input.opportunityEstimatedTotalValueCents) });
  }

  if (candidates.length === 0) {
    return {
      value: "Não encontrado",
      detail: "Valor estimado não identificado com segurança nas fontes disponíveis."
    };
  }

  const sorted = [...candidates].sort((a, b) => a.cents - b.cents);
  const min = sorted[0].cents;
  const max = sorted[sorted.length - 1].cents;
  const highSpread = sorted.length > 1 && max / Math.max(1, min) >= 25;
  const preferred = highSpread ? sorted[0] : candidates.find((item) => item.source === "PNCP") ?? sorted[0];

  return {
    value: formatCurrencyBRL(preferred.cents),
    detail: highSpread
      ? "Foram detectadas divergências entre fontes de valor. Foi priorizado o menor valor consistente para evitar distorção por código/rubrica."
      : `Valor consolidado com prioridade para ${preferred.source}.`
  };
}

function buildConsistencyRows(input: {
  fields: Record<string, ParsedFieldView>;
  pncp: ReturnType<typeof pncpMetadata>;
  sessionDisplay: { value: string; note: string | null };
  estimatedValue: string;
}) {
  const rowsBase = [
    {
      label: "Modalidade",
      field: input.fields.modality,
      editalValue: fieldValue(input.fields.modality, "Não encontrado"),
      pncpValue: input.pncp.modality ?? "Não encontrado",
      compare: compareTextualValues,
      note: "Modalidade deve convergir entre PNCP e edital para evitar erro de rito."
    },
    {
      label: "Critério de julgamento",
      field: input.fields.judgment_criteria,
      editalValue: fieldValue(input.fields.judgment_criteria, "Não encontrado"),
      pncpValue: input.pncp.judgmentCriteria ?? "Não encontrado",
      compare: compareTextualValues,
      note: "Diferenças no critério impactam estratégia de preço e lances."
    },
    {
      label: "Sessão pública",
      field: input.fields.session_datetime,
      editalValue: input.sessionDisplay.value,
      pncpValue: input.pncp.session ?? "Não encontrado",
      compare: compareTextualValues,
      note: "Sessão pública é a data operacional prioritária para decisão."
    },
    {
      label: "Valor estimado",
      field: input.fields.estimated_total_value,
      editalValue: input.estimatedValue,
      pncpValue: input.pncp.estimatedValue ?? "Não encontrado",
      compare: compareCurrencyValues,
      note: "Valor estimado orienta viabilidade e margem de entrada."
    },
    {
      label: "Plataforma",
      field: input.fields.platform,
      editalValue: fieldValue(input.fields.platform, "Não encontrado"),
      pncpValue: input.pncp.platform ?? "Não encontrado",
      compare: compareTextualValues,
      note: "Plataforma correta evita erro operacional no credenciamento/disputa."
    }
  ];

  return rowsBase.map((row) => {
    const status = row.compare(row.editalValue, row.pncpValue);
    return {
      label: row.label,
      editalValue: row.editalValue,
      pncpValue: row.pncpValue,
      status,
      trust: resolveTrustLevel({ field: row.field, pncpValue: row.pncpValue, status }),
      note: row.note
    } satisfies ConsistencyRow;
  });
}

function StatusBadge({ status }: { status: ConsistencyStatus }) {
  const styles: Record<ConsistencyStatus, string> = {
    coerente: "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300",
    divergente: "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300",
    pendente: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
  };

  const labels: Record<ConsistencyStatus, string> = {
    coerente: "Coerente",
    divergente: "Divergente",
    pendente: "Pendente"
  };

  return <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[status]}`}>{labels[status]}</span>;
}

function TrustBadge({ trust }: { trust: TrustLevel }) {
  const styles: Record<TrustLevel, string> = {
    ALTA: "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300",
    MEDIA: "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300",
    BAIXA: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
  };

  return <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[trust]}`}>{trust}</span>;
}

function ConsistencyPanel({ rows }: { rows: ConsistencyRow[] }) {
  const criticalRows = rows.filter((row) => row.status === "divergente");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-border dark:bg-[#0F172A]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
            Controle de coerência
          </p>
          <h2 className="mt-2 text-lg font-bold text-foreground dark:text-muted-foreground">Edital x PNCP em campos críticos</h2>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${criticalRows.length > 0 ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300" : "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300"}`}>
          {criticalRows.length > 0 ? `${criticalRows.length} divergência(s)` : "Sem divergência crítica"}
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {rows.map((row) => (
          <article key={row.label} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#111C31]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground dark:text-muted-foreground">{row.label}</h3>
              <div className="flex items-center gap-2">
                <StatusBadge status={row.status} />
                <TrustBadge trust={row.trust} />
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0F172A]">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Edital</p>
                <p className="mt-1 text-sm font-medium text-foreground dark:text-muted-foreground">{row.editalValue}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0F172A]">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">PNCP</p>
                <p className="mt-1 text-sm font-medium text-foreground dark:text-muted-foreground">{row.pncpValue}</p>
              </div>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground dark:text-muted-foreground">{row.note}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function OperationalTimeline({ items }: { items: TimelineItem[] }) {
  const sourceStyle: Record<TimelineItem["source"], string> = {
    PNCP: "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300",
    Edital: "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300",
    Fallback: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-border dark:bg-[#0F172A]">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-muted-foreground">
          <Clock3 className="h-5 w-5" />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">Timeline operacional</p>
          <h2 className="mt-1 text-lg font-bold text-foreground dark:text-muted-foreground">Marcos que guiam a operação</h2>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {items.map((item) => (
          <article key={item.label} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#111C31]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground dark:text-muted-foreground">{item.label}</p>
              <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${sourceStyle[item.source]}`}>
                {item.source}
              </span>
            </div>
            <p className="mt-1 text-sm font-medium text-foreground dark:text-muted-foreground">{item.value}</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground dark:text-muted-foreground">{item.note}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function humanFieldName(key: string) {
  return FIELD_LABELS[key] ?? key.replace(/_/g, " ");
}

function buildAlerts(analysis: AnalysisDetailView, fields: Record<string, ParsedFieldView>) {
  return [
    ...Object.entries(fields)
      .filter(([, field]) => field.status === "ambiguous")
      .map(([key]) => `Melhor conferir ${humanFieldName(key)} antes de seguir.`),
    ...(analysis.opportunityAssessment?.requiredDocumentHighlights ?? []),
    ...(analysis.opportunityAssessment?.clarificationPoints ?? []).map((point) => point.title)
  ];
}

function unique(items: Array<string | null | undefined>) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const clean = item?.replace(/\s+/g, " ").trim();
    const key = clean?.toLowerCase();

    if (!clean || !key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(clean);
  }

  return result;
}

function isInternalAnalysisMarker(value: string) {
  const normalized = value.trim().toLowerCase();
  return normalized.startsWith("analysis_stage:") || normalized.startsWith("source:");
}

function hasStageMarker(analysis: AnalysisDetailView, marker: string) {
  return (analysis.opportunityAssessment?.strategyActions ?? []).some(
    (item) => item.trim().toLowerCase() === marker
  );
}

function compactReasons(analysis: AnalysisDetailView) {
  return unique([
    ...(analysis.opportunityAssessment?.finalDecision.favorPoints ?? []),
    analysis.opportunityAssessment?.competitionSummary,
    analysis.opportunityAssessment?.pricingPositioningSummary,
    analysis.opportunityAssessment?.marketSourceSummary
  ]).slice(0, 5);
}

function compactAlerts(analysis: AnalysisDetailView, fields: Record<string, ParsedFieldView>) {
  return unique([
    ...(analysis.opportunityAssessment?.finalDecision.attentionPoints ?? []),
    ...buildAlerts(analysis, fields)
  ]).slice(0, 6);
}

function compactBlockers(analysis: AnalysisDetailView) {
  return unique([
    ...(analysis.opportunityAssessment?.impugnationPoints ?? [])
      .filter((point) => point.severity === "critical")
      .map((point) => point.title),
    ...(analysis.opportunityAssessment?.strategyActions ?? []).filter(
      (item) =>
        !isInternalAnalysisMarker(item) &&
        !/valida[cç][aã]o documental pendente/i.test(item) &&
        !/pncp/i.test(item)
    )
  ]).slice(0, 3);
}

function compactStrategyActions(analysis: AnalysisDetailView) {
  return unique(
    (analysis.opportunityAssessment?.strategyActions ?? []).filter(
      (item) =>
        !isInternalAnalysisMarker(item) &&
        !/pncp/i.test(item) &&
        !/valida[cç][aã]o documental pendente/i.test(item)
    )
  );
}

function limitText(value: string, maxLength = 230) {
  const cleaned = value.replace(/\s+/g, " ").trim();

  if (cleaned.length <= maxLength) {
    return cleaned;
  }

  return `${cleaned.slice(0, maxLength).replace(/\s+\S*$/, "")}...`;
}

function displayItems(items: string[], maxItems: number, maxLength = 230) {
  return items.slice(0, maxItems).map((item) => limitText(item, maxLength));
}

function riskLabel(value: string | undefined) {
  if (value === "BAIXO" || value === "LOW") return "Baixo";
  if (value === "ALTO" || value === "HIGH") return "Alto";
  if (value === "MEDIO" || value === "MEDIUM") return "Moderado";
  return "Moderado";
}

function decisionActionCopy(decision: DecisionLabel) {
  if (decision === "PARTICIPAR") {
    return "Avançar para cotação e conferência documental.";
  }

  if (decision === "DESCARTAR") {
    return "Só avançar se um ponto crítico for resolvido.";
  }

  return "Conferir pontos críticos antes de comprometer equipe.";
}

function formatAnalysisStatusLabel({
  hasFailedEnrichment,
  hasParsedDocument
}: {
  hasFailedEnrichment: boolean;
  hasParsedDocument: boolean;
}) {
  if (hasFailedEnrichment) {
    return "Análise preliminar";
  }

  if (hasParsedDocument) {
    return "Análise documental concluída";
  }

  return "Análise preliminar";
}

function formatAnalysisStatusDescription({
  hasFailedEnrichment,
  hasParsedDocument
}: {
  hasFailedEnrichment: boolean;
  hasParsedDocument: boolean;
}) {
  if (hasFailedEnrichment) {
    return {
      title: "Análise preliminar concluída.",
      description:
        "A recomendação considera as informações oficiais disponíveis na página da oportunidade."
    };
  }

  if (hasParsedDocument) {
    return {
      title: "Dados oficiais da licitação validados.",
      description:
        "A recomendação considera as informações disponíveis nos documentos oficiais e na página da oportunidade."
    };
  }

  return {
    title: "Análise preliminar concluída.",
    description:
      "A análise será atualizada quando os documentos oficiais forem lidos."
  };
}

function formatSourceBadgeLabel({
  hasFailedEnrichment,
  hasParsedDocument
}: {
  hasFailedEnrichment: boolean;
  hasParsedDocument: boolean;
}) {
  if (hasParsedDocument && !hasFailedEnrichment) {
    return "Documentos validados";
  }

  return "Análise preliminar";
}

const DEAL_BREAKER_RISK_STYLE = {
  IMPEDITIVO: {
    badge: "bg-red-900/60 text-red-300 border border-red-700/50",
    icon: "✕",
    label: "IMPEDITIVO"
  },
  ATENCAO: {
    badge: "bg-amber-900/50 text-amber-300 border border-amber-700/40",
    icon: "⚠",
    label: "ATENÇÃO"
  }
} as const;

const ACTION_CHECKLIST = [
  "Conferir habilitação jurídica",
  "Conferir certidões fiscais",
  "Conferir regularidade trabalhista",
  "Conferir atestados técnicos",
  "Validar exigências técnicas",
  "Confirmar estoque/fornecedor",
  "Calcular impostos/frete/margem",
  "Validar prazo de entrega/execução",
  "Preparar proposta",
  "Enviar esclarecimento, se necessário",
  "Separar declarações exigidas",
  "Revisar documentos antes do envio",
] as const;

const REQUIREMENT_CATEGORY_LABELS: Record<string, string> = {
  HABILITACAO_JURIDICA: "Jurídica",
  REGULARIDADE_FISCAL_TRABALHISTA: "Fiscal/Trabalhista",
  QUALIFICACAO_ECONOMICO_FINANCEIRA: "Econômica",
  QUALIFICACAO_TECNICA: "Técnica",
  DECLARACOES: "Declarações",
  OUTROS: "Outros"
};

function DealBreakersPanel({ flags }: { flags: DealBreakerFlagView[] }) {
  const impeditivos = flags.filter((f) => f.risk === "IMPEDITIVO");
  const atencoes = flags.filter((f) => f.risk === "ATENCAO");
  const hasBlocker = impeditivos.length > 0;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-border dark:bg-[#0F172A]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
            Pontos de atenção — Habilitação
          </p>
          <h2 className="mt-1 text-lg font-bold text-foreground dark:text-muted-foreground">
            {hasBlocker
              ? `${impeditivos.length} exigência${impeditivos.length > 1 ? "s" : ""} potencialmente impeditiva${impeditivos.length > 1 ? "s" : ""}`
              : `${atencoes.length} ponto${atencoes.length > 1 ? "s" : ""} de verificação`}
          </h2>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${hasBlocker ? "bg-red-900/60 text-red-300 border border-red-700/50" : "bg-amber-900/40 text-amber-300 border border-amber-700/30"}`}
        >
          {hasBlocker ? "RISCO ALTO" : "VERIFICAR"}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {flags.map((flag) => {
          const style = DEAL_BREAKER_RISK_STYLE[flag.risk];
          const categoryLabel = REQUIREMENT_CATEGORY_LABELS[flag.category] ?? flag.category;

          return (
            <div
              key={flag.requirementId}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/5 dark:bg-white/[0.03]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${style.badge}`}>
                  {style.icon} {style.label}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-muted-foreground dark:bg-slate-800 dark:text-muted-foreground">
                  {categoryLabel}
                </span>
              </div>
              <p className="mt-2 text-sm font-semibold text-card-foreground dark:text-muted-foreground">{flag.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground dark:text-muted-foreground">{flag.reason}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const GO_NO_GO_DIMENSION_LABELS: Record<keyof Omit<GoNoGoScoreView, "total" | "tier">, string> = {
  objetoAderencia: "Aderência do Objeto",
  riscoHabilitacao: "Risco de Habilitação",
  viabilidadePrazo: "Viabilidade de Prazo",
  competitividade: "Competitividade",
  saudeContrato: "Saúde Contratual"
};

const GO_NO_GO_TIER_STYLE = {
  alto: { badge: "bg-emerald-400/15 text-emerald-300 border-emerald-400/30", bar: "bg-emerald-400" },
  medio: { badge: "bg-amber-400/15 text-amber-300 border-amber-400/30", bar: "bg-amber-400" },
  baixo: { badge: "bg-rose-400/15 text-rose-300 border-rose-400/30", bar: "bg-rose-400" }
};

function GoNoGoScorePanel({ score }: { score: GoNoGoScoreView }) {
  const tierStyle = GO_NO_GO_TIER_STYLE[score.tier];
  const dimensions = (["objetoAderencia", "riscoHabilitacao", "viabilidadePrazo", "competitividade", "saudeContrato"] as const);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-border dark:bg-[#0F172A]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
            Score Go/No-Go
          </p>
          <h2 className="mt-2 text-lg font-bold text-foreground dark:text-muted-foreground">Avaliação multidimensional</h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-3xl font-bold text-foreground dark:text-muted-foreground">{score.total}<span className="text-base font-normal text-muted-foreground dark:text-muted-foreground">/100</span></span>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide ${tierStyle.badge}`}>
            {score.tier === "alto" ? "Favorável" : score.tier === "medio" ? "Moderado" : "Desfavorável"}
          </span>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-3">
        {dimensions.map((key) => {
          const dim = score[key];
          const pct = (dim.score / 20) * 100;
          const dimTier = dim.score >= 14 ? "alto" : dim.score >= 8 ? "medio" : "baixo";
          return (
            <div key={key}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-foreground dark:text-muted-foreground">{GO_NO_GO_DIMENSION_LABELS[key]}</span>
                <span className="text-muted-foreground dark:text-muted-foreground">{dim.score}/20</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E2D45]">
                <div
                  className={`h-full rounded-full ${GO_NO_GO_TIER_STYLE[dimTier].bar}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-muted-foreground dark:text-muted-foreground">{dim.reason}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function FactualAnalysisScreen({
  analysis,
  documentUnavailableMessage,
  documentPreparationState,
}: {
  analysis: AnalysisDetailView;
  documentUnavailableMessage?: string | null;
  documentPreparationState?: string | null;
}) {
  const opp = analysis.opportunityAssessment;

  if (documentUnavailableMessage) {
    const isPreparingFromAttachments =
      documentPreparationState === "ATTACHMENTS_FOUND_PREPARING";

    return (
      <main className="mx-auto max-w-5xl space-y-6 px-2 py-4 sm:px-0">
        <section className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-6 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-500 text-foreground">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <div className="inline-flex rounded-full border border-amber-300/60 bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-900 dark:border-amber-300/40 dark:bg-amber-300/15 dark:text-amber-100">
                  {isPreparingFromAttachments
                    ? "Documentos encontrados"
                    : "Edital principal não identificado"}
                </div>
                <h1 className="mt-3 text-2xl font-bold text-card-foreground dark:text-muted-foreground">
                  {isPreparingFromAttachments
                    ? "Preparando documentos oficiais."
                    : "Análise preliminar concluída."}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-amber-900/90 dark:text-amber-100/85">
                  {documentUnavailableMessage}
                </p>
              </div>
            </div>
            <ReextractDocumentButton
              analysisId={analysis.id}
              size="sm"
              variant="outline"
              className="border-amber-300/70 text-amber-900 hover:bg-amber-100 dark:border-amber-300/50 dark:text-amber-100 dark:hover:bg-amber-300/10"
              idleLabel="Reprocessar documentos"
              pendingLabel="Reprocessando..."
            />
            <CorrectEditalUploadButton
              analysisId={analysis.id}
              className="border-amber-300/70 text-amber-900 hover:bg-amber-100 dark:border-amber-300/50 dark:text-amber-100 dark:hover:bg-amber-300/10"
            />
          </div>
        </section>
      </main>
    );
  }

  const fields = parsedFields(analysis);
  const opportunity = analysis.opportunityAssessment;
  const latestReport = analysis.analysisSnapshots[0] ?? null;
  const aiInsight = latestReport?.aiInsight ?? null;

  // Poll for professionalReport and redirect when ready
  const [hasAiReport, setHasAiReport] = useState(!!aiInsight?.professionalReport);
  const [isPolling, setIsPolling] = useState(!aiInsight?.professionalReport);
  const [pollTimeout, setPollTimeout] = useState(false);

  useEffect(() => {
    if (hasAiReport) return;
    let attempts = 0;
    const maxAttempts = 60; // 5 minutes at 5s intervals

    const poll = async () => {
      try {
        const res = await fetch(`/api/ai-report-check/${analysis.id}`);
        if (!res.ok) return;
        const json = await res.json();
        if (json.ok && json.professionalReport) {
          setHasAiReport(true);
          setIsPolling(false);
        }
      } catch (e) {
        console.warn(`[AiReport] Poll failed:`, e);
      }
      attempts++;
      if (attempts >= maxAttempts) {
        setPollTimeout(true);
        setIsPolling(false);
      }
    };
    poll();
    const timer = setInterval(() => {
      poll();
      if (attempts >= maxAttempts) clearInterval(timer);
    }, 5000);
    return () => clearInterval(timer);
  }, [analysis.id, hasAiReport]);

  // Redirect to AI Lab report page when professionalReport is available
  if (hasAiReport) {
    return (
      <div className="min-h-screen bg-[#030712] flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-400 mx-auto mb-4" />
          <p className="text-gray-400">Redirecionando para o relatório...</p>
        </div>
        <script dangerouslySetInnerHTML={{ __html: `window.location.href = '/ai-lab-report/${analysis.id}'` }} />
      </div>
    );
  }

  // While AI Lab is still processing, show loading instead of legacy layout
  if (isPolling) {
    return (
      <div className="min-h-screen bg-[#030712] flex items-center justify-center">
        <div className="text-center max-w-md">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-400 mx-auto mb-6" />
          <h2 className="text-lg font-bold text-white mb-2">Analisando edital com IA</h2>
          <p className="text-gray-400 text-sm">O AI Lab esta processando o edital. Isso pode levar ate 2 minutos.</p>
          <div className="mt-6 space-y-2 text-left max-w-xs mx-auto">
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <CheckCircle2 className="h-3 w-3 text-emerald-500" />
              <span>Documento baixado</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Loader2 className="h-3 w-3 text-indigo-400 animate-spin" />
              <span>Lendo edital completo...</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <span className="h-3 w-3" />
              <span>Exigindo habilitacao</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <span className="h-3 w-3" />
              <span>Calculando riscos</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <span className="h-3 w-3" />
              <span>Gerando recomendacao</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Timeout: AI Lab didn't finish in time, show fallback
  if (pollTimeout) {
    return (
      <div className="min-h-screen bg-[#030712] flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
          </div>
          <h2 className="text-lg font-bold text-white mb-2">Análise demorando mais que o esperado</h2>
          <p className="text-gray-400 text-sm mb-6">O AI LAB pode estar congestionado ou a PNCP indisponível. Você pode ver a análise preliminar enquanto isso.</p>
          <button
            onClick={() => { setPollTimeout(false); setIsPolling(false); }}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-lg text-sm font-medium transition-colors"
          >
            Ver análise preliminar
          </button>
          <button
            onClick={() => { setPollTimeout(false); setIsPolling(true); }}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors ml-3"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  const aiLabReportData = buildAiLabReportDataFromInsight({
    analysis,
    aiInsight
  });

  if (aiLabReportData) {
    return (
      <>
        <AiLabReport data={aiLabReportData} professionalReport={aiInsight?.professionalReport as Record<string, unknown> | undefined} />
        {aiInsight?.professionalReport && (
          <div className="flex justify-center mt-4">
            <a
              href={`/ai-lab-report/${analysis.id}`}
              className="inline-flex items-center gap-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium rounded-lg transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Relatório Completo
            </a>
          </div>
        )}
      </>
    );
  }

  const finalDecision = opportunity?.finalDecision ?? aiInsight?.finalDecision;
  const decision = finalDecision?.decision ?? "NAO_PARTICIPAR";
  const tone = decisionTone(decision);
  const Icon = tone.icon;
  const hasParsedDocument = Boolean(analysis.parsedDocument);
  const hasFailedEnrichment = hasStageMarker(analysis, "analysis_stage:failed_enrichment");
  const validationStatusLabel = formatAnalysisStatusLabel({
    hasFailedEnrichment,
    hasParsedDocument
  });
  const validationCopy = formatAnalysisStatusDescription({
    hasFailedEnrichment,
    hasParsedDocument
  });
  const validationSource = formatSourceBadgeLabel({
    hasFailedEnrichment,
    hasParsedDocument
  });
  const reasons = compactReasons(analysis);
  const alerts = compactAlerts(analysis, fields);
  const blockers = compactBlockers(analysis);
  const strategyActions = compactStrategyActions(analysis);
  const pncp = pncpMetadata(analysis);
  const accessLinks = sourceAccessLinks(analysis);
  const estimatedValueResolution = resolveEstimatedValue({
    pncpEstimatedValue: pncp.estimatedValue,
    parsedEstimatedField: fields.estimated_total_value,
    decisionEstimatedValue: finalDecision?.basicInfo.valorEstimado,
    opportunityEstimatedTotalValueCents: opportunity?.estimatedTotalValueCents
  });
  const estimatedValue = estimatedValueResolution.value;
  const decisionDisplay = formatDecisionDisplay({
    decision,
    summary: finalDecision?.summary,
    hasParsedDocument
  });
  const displayAlerts = filterDisplayAlerts({
    alerts,
    estimatedValue,
    hasParsedDocument
  });
  const sessionDisplay = resolveSessionDisplay({
    sessionField: fields.session_datetime,
    proposalDeadlineField: fields.proposal_deadline,
    pncpSession: pncp.session,
    pncpProposalDeadline: pncp.proposalDeadline,
    analysisSessionDate: analysis.sessionDate
  });
  const proposalStartValue = pncpFirstFieldValue(fields.proposal_start, pncp.proposalStart);
  const proposalDeadlineValue = pncpFirstFieldValue(fields.proposal_deadline, pncp.proposalDeadline);
  const timeline = buildTimeline({
    proposalStart: proposalStartValue,
    proposalDeadline: proposalDeadlineValue,
    sessionDisplay,
    pncp,
    fields
  });
  const consistencyRows = buildConsistencyRows({
    fields,
    pncp,
    sessionDisplay,
    estimatedValue
  });
  const primaryReasons = displayItems(
    unique([
      ...(aiInsight?.finalDecision?.favorPoints ?? []),
      ...(aiInsight?.evidenceHighlights ?? []),
      ...reasons
    ]),
    3
  );
  const primaryAlerts = displayItems(
    unique([
      aiInsight?.riskOutlook,
      ...(aiInsight?.finalDecision?.attentionPoints ?? []),
      ...(aiInsight?.criticalFindings ?? []),
      ...displayAlerts
    ]),
    4
  );
  const primaryNextSteps = displayItems(
    unique([
      ...(aiInsight?.nextSteps ?? []),
      ...strategyActions,
      decisionActionCopy(decision)
    ]),
    4
  );
  const priorityBlockers = displayItems(
    unique([
      ...(aiInsight?.manualReviewFocus ?? []),
      ...blockers
    ]),
    3
  );
  const decisionSummaryText =
    aiInsight?.executiveSummary ??
    finalDecision?.summary ??
    decisionDisplay.summary;
  const riskSummary =
    aiInsight?.riskOutlook ??
    priorityBlockers[0] ??
    (displayAlerts[0] ? limitText(displayAlerts[0], 180) : "Sem risco impeditivo claro nesta leitura.");
  const fullReport = aiInsight?.fullReport?.trim() ?? "";
  const gateBlockedReasons = parseQualityGateReasons(latestReport?.summary ?? null);
  const sectionGateItems = aiInsight?.sectionAnalyses
    ? buildFactualGateSectionItems(aiInsight.sectionAnalyses)
    : [];

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-2 py-4 sm:px-0">
      <section className={`overflow-hidden rounded-3xl border p-5 shadow-[0_30px_100px_-60px_rgba(15,23,42,0.95)] sm:p-7 ${tone.wrap}`}>
        <div className="grid gap-6 lg:grid-cols-[1fr_290px] lg:items-stretch">
          <div className="flex min-h-[260px] flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex h-10 w-10 items-center justify-center rounded-full ${tone.pill}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground dark:border-white/10 dark:bg-white/5 dark:text-muted-foreground">
                  {aiInsight ? "Parecer AI Lab" : validationStatusLabel}
                </span>
                <span className="rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-xs font-semibold text-muted-foreground dark:border-white/10 dark:bg-white/5 dark:text-muted-foreground">
                  {validationSource}
                </span>
              </div>

              <p className={`mt-6 text-4xl font-bold tracking-tight sm:text-5xl ${tone.text}`}>
                {decisionDisplay.label}
              </p>
              <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground dark:text-muted-foreground sm:text-lg">
                {limitText(decisionSummaryText, 560)}
              </p>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground dark:text-muted-foreground">
                {validationCopy.description}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-muted-foreground transition hover:bg-slate-100 dark:border-white/10 dark:text-muted-foreground dark:hover:bg-white/10"
              >
                <Printer className="h-4 w-4" />
                Imprimir / PDF
              </button>
              <a
                href={`/api/analyses/${analysis.id}/edital-download`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-muted-foreground transition hover:bg-slate-100 dark:border-white/10 dark:text-muted-foreground dark:hover:bg-white/10"
              >
                <Download className="h-4 w-4" />
                Baixar edital
              </a>
              {accessLinks.pncpUrl ? (
                <a
                  href={accessLinks.pncpUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-muted-foreground transition hover:bg-slate-100 dark:border-white/10 dark:text-muted-foreground dark:hover:bg-white/10"
                >
                  <ExternalLink className="h-4 w-4" />
                  Página oficial
                </a>
              ) : null}
            </div>
          </div>

          <div className="grid gap-3">
            <ExecutiveMetric
              icon={<GaugeCircle className="h-5 w-5" />}
              label="Risco"
              value={riskLabel(aiInsight?.difficultyLevel ?? analysis.overallRisk)}
              detail={limitText(riskSummary, 150)}
            />
            <ExecutiveMetric
              icon={<CircleDollarSign className="h-5 w-5" />}
              label="Valor estimado"
              value={estimatedValue}
              detail={estimatedValueResolution.detail}
            />
            <ExecutiveMetric
              icon={<CalendarClock className="h-5 w-5" />}
              label="Sessão"
              value={sessionDisplay.value}
              detail={sessionDisplay.note ?? "Data operacional para organizar proposta e documentos."}
            />
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <DecisionInsightPanel
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-300" />}
          title="O que joga a favor"
          empty="Ainda não apareceu um motivo claro para priorizar."
          items={primaryReasons}
        />
        <DecisionInsightPanel
          icon={<Info className="h-5 w-5 text-amber-300" />}
          title="O que olhar com calma"
          empty="Nenhum ponto importante apareceu nesta rodada."
          items={primaryAlerts}
        />
        <DecisionInsightPanel
          icon={<FileText className="h-5 w-5 text-sky-300" />}
          title="Próximos passos"
          empty="Nenhum próximo passo definido nesta etapa."
          items={primaryNextSteps}
          ordered
        />
      </section>

      {priorityBlockers.length > 0 ? (
        <section className="rounded-2xl border border-rose-400/30 bg-rose-400/10 p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-600 text-foreground">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-rose-800 dark:text-rose-100">Ponto que pode travar a participação</h2>
                <p className="mt-1 text-sm text-rose-700/90 dark:text-rose-200/80">
                  Esses itens merecem conferência antes de comprometer proposta, preço ou equipe.
                </p>
              </div>
            </div>
          </div>
          <ul className="mt-4 grid gap-3 lg:grid-cols-3">
            {priorityBlockers.map((item) => (
              <li key={item} className="rounded-xl border border-rose-300/40 bg-rose-50 p-4 text-sm leading-6 text-rose-900 dark:border-rose-400/25 dark:bg-[#111C31] dark:text-rose-100">
                {item}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {opportunity?.goNoGoScore ? (
        <GoNoGoScorePanel score={opportunity.goNoGoScore} />
      ) : null}

      <section className="grid gap-4 lg:grid-cols-2">
        <ConsistencyPanel rows={consistencyRows} />
        <OperationalTimeline items={timeline} />
      </section>

      {opportunity?.dealBreakerFlags && opportunity.dealBreakerFlags.length > 0 ? (
        <DealBreakersPanel flags={opportunity.dealBreakerFlags} />
      ) : null}

      <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-2xl border border-border bg-white p-5 shadow-sm dark:border-border dark:bg-[#0F172A]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
                Dados essenciais
              </p>
              <h2 className="mt-2 text-lg font-bold text-foreground dark:text-muted-foreground">O necessário para decidir agora</h2>
            </div>
            {latestReport?.generatedAt ? (
              <span className="rounded-full border border-[#CBD5E1] bg-background px-3 py-1 text-xs font-semibold text-muted-foreground dark:border-white/10 dark:bg-white/5 dark:text-muted-foreground">
                Atualizado em {formatOfficialSessionDateTime(latestReport.generatedAt)}
              </span>
            ) : null}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <BasicInfo
              className="sm:col-span-2"
              label="Objeto"
              value={pncpFirstFieldValue(
                fields.main_object,
                pncp.object,
                finalDecision?.basicInfo.objeto ?? opportunity?.procurementObject ?? "Não encontrado"
              )}
            />
            <BasicInfo label="Órgão" value={pncp.agency ?? fieldValue(fields.organ, finalDecision?.basicInfo.orgao ?? analysis.agency)} />
            <BasicInfo label="Modalidade" value={pncpFirstFieldValue(fields.modality, pncp.modality)} />
            <BasicInfo label="Critério" value={pncpFirstFieldValue(fields.judgment_criteria, pncp.judgmentCriteria)} />
            <BasicInfo label="Plataforma" value={pncpFirstFieldValue(fields.platform, pncp.platform)} />
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-white p-5 shadow-sm dark:border-border dark:bg-[#0F172A]">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
            Fontes oficiais
          </p>
          <h2 className="mt-2 text-lg font-bold text-foreground dark:text-muted-foreground">Documentos e página da licitação</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground dark:text-muted-foreground">
            {validationCopy.title} {validationCopy.description}
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <a
              href={`/api/analyses/${analysis.id}/edital-download`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-semibold text-foreground transition hover:bg-emerald-300"
            >
              <Download className="h-4 w-4" />
              Baixar edital
            </a>
            {accessLinks.processUrl ? (
              <a
                href={accessLinks.processUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] px-4 text-sm font-semibold text-muted-foreground transition hover:bg-slate-100 dark:border-white/10 dark:text-muted-foreground dark:hover:bg-white/10"
              >
                <ExternalLink className="h-4 w-4" />
                Processo
              </a>
            ) : null}
            {accessLinks.additionalDocuments.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-2">
                {accessLinks.additionalDocuments.map((document, index) => (
                  <a
                    key={document.url}
                    href={document.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-[#CBD5E1] bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground transition hover:bg-slate-100 dark:border-white/10 dark:bg-[#111C31] dark:text-muted-foreground dark:hover:bg-white/10"
                    title={document.fileName}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Anexo {index + 1}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="flex flex-wrap justify-center gap-2 pt-1">
        <RerunAnalysisButton analysisId={analysis.id} size="sm" variant="outline" />
        <ReextractDocumentButton analysisId={analysis.id} size="sm" variant="outline" />
      </div>

      <section id="relatorio-completo" className="scroll-mt-24 space-y-6 pt-4">
        <div className="border-b border-border pb-4 dark:border-border">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
            Relatório consultivo completo
          </p>
          <h2 className="mt-2 text-2xl font-bold text-foreground dark:text-muted-foreground">
            Análise estruturada da licitação
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground dark:text-muted-foreground">
            Leitura estruturada da licitação com base nos documentos oficiais analisados.
          </p>
        </div>

        {fullReport ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A] print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
            <div className="prose prose-sm dark:prose-invert max-w-none">
              {fullReport.split("\n").map((paragraph, i) => (
                paragraph.trim() ? <p key={i} className="mb-3 text-sm leading-7 text-muted-foreground dark:text-muted-foreground">{paragraph}</p> : null
              ))}
            </div>
          </div>
        ) : aiInsight?.executiveSummary ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A] print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
            <p className="text-sm leading-7 text-muted-foreground dark:text-muted-foreground">{aiInsight.executiveSummary}</p>
          </div>
        ) : null}

        {(latestReport?.status || sectionGateItems.length > 0) ? (
          <FactualQualityGatePanel
            reportStatus={latestReport?.status ?? "READY"}
            blockedReasons={gateBlockedReasons}
            sections={sectionGateItems}
          />
        ) : null}

        {aiInsight?.sectionAnalyses && aiInsight.sectionAnalyses.length > 0 && (
          <TenSectionAnalysis sections={aiInsight.sectionAnalyses} />
        )}

        {analysis.extractedRequirements && analysis.extractedRequirements.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A] print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
            <h3 className="text-lg font-bold text-foreground dark:text-muted-foreground print:text-foreground">Exigências de habilitação</h3>
            <p className="mt-1 text-sm text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
              Requisitos extraídos dos documentos oficiais da licitação.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {(["HABILITACAO_JURIDICA", "REGULARIDADE_FISCAL_TRABALHISTA", "QUALIFICACAO_ECONOMICO_FINANCEIRA", "QUALIFICACAO_TECNICA", "DECLARACOES", "OUTROS"] as const).map((category) => {
                const categoryRequirements = analysis.extractedRequirements.filter(
                  (req) => req.category === category
                );
                if (categoryRequirements.length === 0) return null;
                return (
                  <div key={category} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-border dark:bg-[#111C31] print:border-[#E2E8F0] print:bg-white">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
                      {REQUIREMENT_CATEGORY_LABELS[category] ?? category}
                    </p>
                    <ul className="mt-2 space-y-2">
                      {categoryRequirements.map((req) => (
                        <li key={req.id} className="flex gap-2 text-sm leading-6 text-muted-foreground dark:text-muted-foreground print:text-[#1E293B]">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                          <span>{req.title}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A] print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
          <h3 className="text-lg font-bold text-foreground dark:text-muted-foreground print:text-foreground">Riscos identificados</h3>
          <p className="mt-1 text-sm text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
            Principais riscos documentais, técnicos, comerciais e operacionais da licitação.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {opportunity?.impugnationPoints && opportunity.impugnationPoints.length > 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-border dark:bg-[#111C31] print:border-[#E2E8F0] print:bg-white">
                <p className="text-xs font-semibold uppercase tracking-wide text-rose-400 print:text-rose-600">
                  Pontos críticos
                </p>
                <ul className="mt-2 space-y-2">
                  {opportunity.impugnationPoints.map((point) => (
                    <li key={point.title} className="flex gap-2 text-sm leading-6 text-muted-foreground dark:text-muted-foreground print:text-[#1E293B]">
                      <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${point.severity === "critical" ? "bg-rose-400" : "bg-amber-400"}`} />
                      <div>
                        <span className="font-semibold">{point.title}</span>
                        {point.description ? (
                          <p className="mt-0.5 text-xs text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">{point.description}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-border dark:bg-[#111C31] print:border-[#E2E8F0] print:bg-white">
                <p className="text-sm text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
                  Nenhum risco estrutural identificado nos documentos analisados.
                </p>
              </div>
            )}
            {priorityBlockers.length > 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-border dark:bg-[#111C31] print:border-[#E2E8F0] print:bg-white">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-400 print:text-amber-600">
                  Pontos de atenção
                </p>
                <ul className="mt-2 space-y-2">
                  {priorityBlockers.map((item) => (
                    <li key={item} className="flex gap-2 text-sm leading-6 text-muted-foreground dark:text-muted-foreground print:text-[#1E293B]">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>

        {opportunity?.clarificationPoints && opportunity.clarificationPoints.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A] print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
            <h3 className="text-lg font-bold text-foreground dark:text-muted-foreground print:text-foreground">Dúvidas para o pregoeiro</h3>
            <p className="mt-1 text-sm text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
              Pontos que merecem esclarecimento antes da participação.
            </p>
            <div className="mt-4 space-y-3">
              {opportunity.clarificationPoints.map((point) => (
                <div key={point.title} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-border dark:bg-[#111C31] print:border-[#E2E8F0] print:bg-white">
                  <p className="text-sm font-semibold text-card-foreground dark:text-muted-foreground print:text-foreground">{point.title}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">{point.description}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A] print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
          <h3 className="text-lg font-bold text-foreground dark:text-muted-foreground print:text-foreground">Checklist de ação</h3>
          <p className="mt-1 text-sm text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
            Conferência recomendada antes de preparar a proposta.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {ACTION_CHECKLIST.map((item) => (
              <div key={item} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-muted-foreground dark:border-border dark:bg-[#111C31] dark:text-muted-foreground print:border-[#E2E8F0] print:bg-white print:text-[#1E293B]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-emerald-400/25 bg-emerald-400/10 p-6 shadow-sm print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-foreground">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-emerald-900 dark:text-muted-foreground print:text-foreground">Recomendação final</h3>
              <p className="mt-1 text-sm text-emerald-900/90 dark:text-muted-foreground print:text-[#1E293B]">
                {decisionDisplay.label === "PARTICIPAR"
                  ? "O edital está alinhado com sua atuação. Siga para cotação e conferência documental."
                  : decisionDisplay.label === "DESCARTAR" || decisionDisplay.label === "NÃO PRIORIZAR"
                    ? "Os sinais atuais pesam contra a participação. Só avance se os pontos críticos forem resolvidos."
                    : "A licitação pede uma análise cuidadosa antes do compromisso. Confira os pontos de atenção e prepare-se com cautela."}
              </p>
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-emerald-300/50 bg-emerald-50 p-4 dark:border-white/10 dark:bg-[#111C31] print:border-[#E2E8F0] print:bg-white">
            <p className="text-sm font-semibold text-emerald-900 dark:text-muted-foreground print:text-foreground">
              Decisão: {decisionDisplay.label}
            </p>
            <p className="mt-2 text-sm leading-6 text-emerald-800 dark:text-muted-foreground print:text-muted-foreground">
              {decisionSummaryText}
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}

function ExecutiveMetric({
  icon,
  label,
  value,
  detail
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0F172A]/80">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-muted-foreground dark:bg-white/10 dark:text-muted-foreground">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground dark:text-muted-foreground">{label}</p>
          <p className="mt-1 truncate text-base font-bold text-foreground dark:text-muted-foreground">{value}</p>
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground dark:text-muted-foreground">{detail}</p>
    </div>
  );
}

function DecisionInsightPanel({
  icon,
  title,
  items,
  empty,
  ordered = false
}: {
  icon: React.ReactNode;
  title: string;
  items: string[];
  empty: string;
  ordered?: boolean;
}) {
  const ListTag = ordered ? "ol" : "ul";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-border dark:bg-[#0F172A]">
      <div className="flex items-center gap-3">
        {icon}
        <h2 className="text-lg font-bold text-foreground dark:text-muted-foreground">{title}</h2>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 text-sm leading-6 text-muted-foreground dark:text-muted-foreground">{empty}</p>
      ) : (
        <ListTag className="mt-4 space-y-3">
          {items.map((item, index) => (
            <li key={`${title}-${item}`} className="flex gap-3 text-sm leading-6 text-muted-foreground dark:text-muted-foreground">
              {ordered ? (
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-xs font-semibold text-muted-foreground dark:border-white/10 dark:bg-white/5 dark:text-muted-foreground">
                  {index + 1}
                </span>
              ) : (
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
              )}
              <span>{item}</span>
            </li>
          ))}
        </ListTag>
      )}
    </section>
  );
}

function BasicInfo({
  label,
  value,
  note,
  className
}: {
  label: string;
  value: string;
  note?: string;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-4 dark:border-border dark:bg-[#111C31] ${className ?? ""}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground dark:text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold text-foreground dark:text-muted-foreground">{value}</p>
      {note ? <p className="mt-1 text-xs leading-5 text-muted-foreground dark:text-muted-foreground">{note}</p> : null}
    </div>
  );
}

type SectionStatus = "OK" | "ATENCAO" | "RISCO" | "INSUFICIENTE";

type SectionAnalysisItem = {
  section: string;
  status?: SectionStatus;
  confidence: number;
  summary: string;
  evidence: string[];
};

type FactualGateSectionItem = {
  section: string;
  status: "PASSOU" | "ATENCAO" | "BLOQUEIO";
  reason: string;
};

function parseQualityGateReasons(summary: string | null | undefined) {
  const value = (summary ?? "").trim();
  const marker = "PUBLICAÇÃO BLOQUEADA PELO GATE DE QUALIDADE:";

  if (!value.startsWith(marker)) {
    return [];
  }

  return value
    .slice(marker.length)
    .split(".")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6);
}

function buildFactualGateSectionItems(sections: SectionAnalysisItem[]) {
  return sections.map((section) => {
    if (section.status === "RISCO" || section.status === "INSUFICIENTE") {
      return {
        section: section.section,
        status: "BLOQUEIO" as const,
        reason: section.summary
      };
    }

    if (section.status === "ATENCAO" || section.confidence < 0.72) {
      return {
        section: section.section,
        status: "ATENCAO" as const,
        reason: section.summary
      };
    }

    return {
      section: section.section,
      status: "PASSOU" as const,
      reason: section.summary
    };
  });
}

function FactualQualityGatePanel({
  reportStatus,
  blockedReasons,
  sections
}: {
  reportStatus: "DRAFT" | "READY";
  blockedReasons: string[];
  sections: FactualGateSectionItem[];
}) {
  const [onlyBlocked, setOnlyBlocked] = useState(false);
  const blockedSections = sections.filter((item) => item.status === "BLOQUEIO");
  const attentionSections = sections.filter((item) => item.status === "ATENCAO");
  const passedSections = sections.filter((item) => item.status === "PASSOU");
  const visibleSections = useMemo(
    () => (onlyBlocked ? blockedSections : sections),
    [onlyBlocked, blockedSections, sections]
  );
  const isBlocked = reportStatus === "DRAFT";

  const statusBadgeClass = isBlocked
    ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
    : "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300";

  const sectionBadgeClass: Record<FactualGateSectionItem["status"], string> = {
    PASSOU:
      "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300",
    ATENCAO:
      "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300",
    BLOQUEIO:
      "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
            Gate factual da análise
          </p>
          <h3 className="mt-2 text-lg font-bold text-foreground dark:text-muted-foreground">
            Validação automática de qualidade antes da publicação
          </h3>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeClass}`}>
          {isBlocked ? "Bloqueado" : "Passou"}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#111C31]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Passou</p>
          <p className="mt-1 text-xl font-bold text-foreground dark:text-muted-foreground">{passedSections.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#111C31]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Atenção</p>
          <p className="mt-1 text-xl font-bold text-foreground dark:text-muted-foreground">{attentionSections.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#111C31]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Bloqueio</p>
          <p className="mt-1 text-xl font-bold text-foreground dark:text-muted-foreground">{blockedSections.length}</p>
        </div>
      </div>

      {blockedReasons.length > 0 ? (
        <div className="mt-4 rounded-xl border border-rose-300/60 bg-rose-50 p-4 dark:border-rose-500/30 dark:bg-rose-500/10">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
            Motivos do bloqueio
          </p>
          <ul className="mt-2 space-y-2">
            {blockedReasons.map((reason) => (
              <li key={reason} className="flex gap-2 text-sm leading-6 text-rose-700 dark:text-rose-200">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {sections.length > 0 ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyBlocked(false)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                !onlyBlocked
                  ? "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300"
                  : "border-slate-300 bg-white text-muted-foreground dark:border-white/10 dark:bg-[#111C31] dark:text-muted-foreground"
              }`}
            >
              Todas as seções
            </button>
            <button
              type="button"
              onClick={() => setOnlyBlocked(true)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                onlyBlocked
                  ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
                  : "border-slate-300 bg-white text-muted-foreground dark:border-white/10 dark:bg-[#111C31] dark:text-muted-foreground"
              }`}
            >
              Mostrar só bloqueios
            </button>
          </div>

          {visibleSections.length === 0 ? (
            <div className="rounded-xl border border-emerald-300/50 bg-emerald-50 p-4 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              Nenhuma seção está bloqueada nesta análise.
            </div>
          ) : null}

          {visibleSections.map((section) => (
            <article key={section.section} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#111C31]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-foreground dark:text-muted-foreground">{section.section}</h4>
                <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${sectionBadgeClass[section.status]}`}>
                  {section.status}
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground dark:text-muted-foreground">{section.reason}</p>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function TenSectionAnalysis({ sections }: { sections: SectionAnalysisItem[] }) {
  const statusLabel: Record<SectionStatus, { label: string; color: string }> = {
    OK: { label: "OK", color: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-300 dark:border-emerald-400/20" },
    ATENCAO: { label: "Atenção", color: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-400/10 dark:text-amber-300 dark:border-amber-400/20" },
    RISCO: { label: "Risco", color: "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-400/10 dark:text-rose-300 dark:border-rose-400/20" },
    INSUFICIENTE: { label: "Insuficiente", color: "bg-slate-100 text-muted-foreground border-slate-200 dark:bg-slate-400/10 dark:text-muted-foreground dark:border-slate-400/20" },
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-border dark:bg-[#0F172A] print:border print:border-[#CBD5E1] print:bg-white print:shadow-none">
      <h3 className="text-lg font-bold text-foreground dark:text-muted-foreground print:text-foreground">
        Análise por seções
      </h3>
      <p className="mt-1 text-sm text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
        Leitura estruturada em 10 seções com base nos documentos oficiais.
      </p>
      <div className="mt-4 grid gap-4">
        {sections.map((item, index) => {
          const st = item.status ? statusLabel[item.status] : statusLabel.INSUFICIENTE;
          return (
            <div
              key={item.section}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-border dark:bg-[#111C31]/50 print:border print:border-[#E2E8F0] print:bg-white"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-muted-foreground dark:bg-slate-700 dark:text-muted-foreground">
                    {index + 1}
                  </span>
                  <h4 className="text-sm font-semibold text-foreground dark:text-muted-foreground">
                    {item.section}
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  {item.status && (
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${st.color}`}>
                      {st.label}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {Math.round(item.confidence * 100)}%
                  </span>
                </div>
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground dark:text-muted-foreground print:text-[#1E293B]">
                {item.summary}
              </p>
              {item.evidence.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {item.evidence.map((evidence, j) => (
                    <li key={j} className="flex gap-2 text-xs text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
                      {evidence}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
