"use client";

import { AlertTriangle, CheckCircle2, Download, ExternalLink, FileText, Info, ShieldAlert } from "lucide-react";

import { ReextractDocumentButton, RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { CorrectEditalUploadButton } from "@/components/analyses/correct-edital-upload-button";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import type { AnalysisDetailView } from "@/types/view-models";

type ParsedFieldView = {
  normalizedValue?: string | number | null;
  displayValue?: string;
  sourcePage?: number | null;
  sourceTextSnippet?: string;
  matchedLabel?: string;
  status?: "extracted" | "ambiguous" | "missing";
};

type AuditCandidateView = {
  sourcePage?: number | null;
  sectionLabel?: string | null;
  matchedLabel?: string | null;
};

type FieldAuditView = {
  selectedCandidate?: AuditCandidateView | null;
};

type DecisionLabel = "PARTICIPAR" | "ANALISAR" | "DESCARTAR";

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

function parsedAudit(analysis: AnalysisDetailView) {
  return asRecord(asRecord(analysis.parsedDocument).audit) as Record<string, FieldAuditView>;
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

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : formatDateTime(parsed);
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

function pageText(page: number | null | undefined) {
  return page ? ` (página ${page})` : "";
}

function trustExplanation(
  key: "session_datetime" | "proposal_start" | "proposal_deadline" | "estimated_total_value" | "main_object",
  field: ParsedFieldView | undefined,
  audit: FieldAuditView | undefined,
  pncpValue?: string | null
) {
  if (pncpValue) {
    return "Fonte oficial da oportunidade. Quando esse dado não aparece na página oficial, usamos os documentos disponíveis como apoio.";
  }

  if (field?.status === "ambiguous") {
    return "Esse ponto aparece mais de uma vez no edital. Vale conferir para evitar erro na hora de participar.";
  }

  if (!field || field.status === "missing") {
    return "Não encontramos esse ponto com segurança.";
  }

  const page = audit?.selectedCandidate?.sourcePage ?? field.sourcePage;

  if (key === "session_datetime") {
    return `Data oficial da sessão pública do edital${pageText(page)}.`;
  }

  if (key === "proposal_start") {
    return `Início do recebimento/cadastro de propostas. Não é usado como base para risco operacional${pageText(page)}.`;
  }

  if (key === "proposal_deadline") {
    return `Fim do recebimento de propostas. Usado como referência apenas quando a sessão não aparece no edital${pageText(page)}.`;
  }

  if (key === "estimated_total_value") {
    return `Valor total estimado do edital, não unitário${pageText(page)}.`;
  }

  return `Descrição principal do que está sendo contratado no edital${pageText(page)}.`;
}

function decisionTone(decision: DecisionLabel) {
  if (decision === "PARTICIPAR") {
    return {
      wrap: "border-emerald-400/25 bg-emerald-400/10",
      text: "text-emerald-300",
      pill: "bg-emerald-600 text-white",
      icon: CheckCircle2
    };
  }

  if (decision === "ANALISAR") {
    return {
      wrap: "border-amber-400/25 bg-amber-400/10",
      text: "text-amber-200",
      pill: "bg-amber-500 text-slate-950",
      icon: Info
    };
  }

  return {
    wrap: "border-rose-400/25 bg-rose-400/10",
    text: "text-rose-200",
    pill: "bg-rose-600 text-white",
    icon: ShieldAlert
  };
}

function decisionSummary(decision: DecisionLabel) {
  if (decision === "PARTICIPAR") {
    return "Vale a pena participar. O edital está bem alinhado com sua atuação.";
  }

  if (decision === "ANALISAR") {
    return "Vale analisar com cautela. Há sinais para avaliar antes de decidir.";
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

  if (input.decision === "ANALISAR" && input.hasParsedDocument) {
    return {
      label: "ANALISAR COM CAUTELA",
      summary: !input.summary
        ? "A licitação tem sinais interessantes, mas pede uma decisão ponderada antes da proposta."
        : input.summary
    };
  }

  if (input.decision === "DESCARTAR") {
    return {
      label: "NÃO PRIORIZAR",
      summary:
        "Os sinais atuais pesam contra a participação. Use esta recomendação como apoio e confira os pontos críticos antes de descartar de vez."
    };
  }

  return {
    label: input.decision,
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
        input.analysisSessionDate ? formatDateTime(input.analysisSessionDate) : "Não encontrado"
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
    value: input.analysisSessionDate ? formatDateTime(input.analysisSessionDate) : "Não encontrado",
    note: null
  };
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

export function FactualAnalysisScreen({
  analysis,
  documentUnavailableMessage,
  documentPreparationState
}: {
  analysis: AnalysisDetailView;
  documentUnavailableMessage?: string | null;
  documentPreparationState?: string | null;
}) {
  if (documentUnavailableMessage) {
    const isPreparingFromAttachments =
      documentPreparationState === "ATTACHMENTS_FOUND_PREPARING";

    return (
      <main className="mx-auto max-w-5xl space-y-6 px-2 py-4 sm:px-0">
        <section className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-6 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <div className="inline-flex rounded-full border border-amber-300/40 bg-amber-300/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-100">
                  {isPreparingFromAttachments
                    ? "Documentos encontrados"
                    : "Edital principal não identificado"}
                </div>
                <h1 className="mt-3 text-2xl font-bold text-slate-50">
                  {isPreparingFromAttachments
                    ? "Preparando documentos oficiais."
                    : "Análise preliminar concluída."}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-amber-100/85">
                  {documentUnavailableMessage}
                </p>
              </div>
            </div>
            <ReextractDocumentButton
              analysisId={analysis.id}
              size="sm"
              variant="outline"
              className="border-amber-300/50 text-amber-100 hover:bg-amber-300/10"
              idleLabel="Reprocessar documentos"
              pendingLabel="Reprocessando..."
            />
            <CorrectEditalUploadButton
              analysisId={analysis.id}
              className="border-amber-300/50 text-amber-100 hover:bg-amber-300/10"
            />
          </div>
        </section>
      </main>
    );
  }

  const fields = parsedFields(analysis);
  const audit = parsedAudit(analysis);
  const opportunity = analysis.opportunityAssessment;
  const finalDecision = opportunity?.finalDecision;
  const decision = finalDecision?.decision ?? "ANALISAR";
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
  const pncp = pncpMetadata(analysis);
  const accessLinks = sourceAccessLinks(analysis);
  const estimatedValue =
    pncp.estimatedValue ??
    (fields.estimated_total_value?.status === "extracted" &&
    typeof fields.estimated_total_value.normalizedValue === "number"
      ? formatCurrencyBRL(fields.estimated_total_value.normalizedValue)
      : fieldValue(
          fields.estimated_total_value,
          finalDecision?.basicInfo.valorEstimado ??
            (typeof opportunity?.estimatedTotalValueCents === "number"
              ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
              : "Não encontrado")
        ));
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

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-2 py-4 sm:px-0">
      <section className={`rounded-3xl border px-6 py-10 text-center shadow-[0_30px_100px_-60px_rgba(15,23,42,0.9)] sm:px-10 ${tone.wrap}`}>
        <div className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${tone.pill}`}>
          <Icon className="h-6 w-6" />
        </div>
        <p className={`mt-5 text-4xl font-bold tracking-tight sm:text-5xl ${tone.text}`}>{decisionDisplay.label}</p>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
          {decisionDisplay.summary}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <a
            href={`/opportunities/${analysis.id}/report`}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300"
          >
            <FileText className="h-4 w-4" />
            Relatório completo
          </a>
        </div>
      </section>

      {opportunity ? (
        <section className="rounded-2xl border border-sky-400/30 bg-sky-400/10 p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-200">
                {validationStatusLabel}
              </p>
              <h2 className="mt-2 text-xl font-bold text-slate-50">
                {validationCopy.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-sky-100/85">
                {validationCopy.description}
              </p>
            </div>
            <div className="rounded-xl border border-sky-300/30 bg-[#0F172A]/80 px-4 py-3 text-sm text-sky-100">
              Status: <span className="font-semibold">{validationSource}</span>
            </div>
          </div>
        </section>
      ) : null}

      <section className="rounded-2xl border border-[#24324F] bg-[#0F172A] p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              Documentos oficiais da licitação
            </p>
            <h2 className="mt-2 text-lg font-bold text-slate-50">
              Documentos oficiais da licitação
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-400">
              Acesse o edital, anexos e a página oficial da oportunidade.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {accessLinks.primaryDocument ? (
              <a
                href={accessLinks.primaryDocument.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300"
                title={accessLinks.primaryDocument.fileName}
              >
                <Download className="h-4 w-4" />
                Baixar edital
              </a>
            ) : null}
            {accessLinks.processUrl ? (
              <a
                href={accessLinks.processUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-semibold text-slate-100 transition hover:bg-white/10"
              >
                <ExternalLink className="h-4 w-4" />
                Processo
              </a>
            ) : null}
            {accessLinks.pncpUrl ? (
              <a
                href={accessLinks.pncpUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-semibold text-slate-100 transition hover:bg-white/10"
              >
                <ExternalLink className="h-4 w-4" />
                Página oficial
              </a>
            ) : null}
          </div>
        </div>
        {accessLinks.additionalDocuments.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {accessLinks.additionalDocuments.map((document, index) => (
              <a
                key={document.url}
                href={document.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#111C31] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                title={document.fileName}
              >
                <Download className="h-3.5 w-3.5" />
                Anexo {index + 1}
              </a>
            ))}
          </div>
        ) : null}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
        <DecisionSection
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
          title="O que joga a favor"
          empty="Ainda não apareceu um motivo claro para priorizar."
          items={reasons}
        />

        <DecisionSection
          icon={<Info className="h-5 w-5 text-amber-600" />}
          title="O que você precisa olhar com calma"
          empty="Nenhum ponto importante apareceu nesta rodada."
          items={displayAlerts}
        />
      </section>

      {blockers.length > 0 ? (
        <section className="rounded-2xl border border-rose-400/30 bg-rose-400/10 p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 text-white">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-rose-100">O que pode te impedir de entrar</h2>
              <p className="text-sm text-rose-200/80">Leia esses pontos antes de avançar.</p>
            </div>
          </div>
          <ul className="mt-5 space-y-3">
            {blockers.map((item) => (
              <li key={item} className="rounded-xl border border-rose-400/30 bg-[#111C31] p-4 text-sm font-medium text-rose-100">
                {item}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-2xl border border-[#24324F] bg-[#0F172A] p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Dados imediatos do processo</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <BasicInfo
            className="sm:col-span-3"
            label="Objeto"
            value={pncpFirstFieldValue(
              fields.main_object,
              pncp.object,
              finalDecision?.basicInfo.objeto ?? opportunity?.procurementObject ?? "Não encontrado"
            )}
            note={trustExplanation("main_object", fields.main_object, audit.main_object, pncp.object)}
          />
          <BasicInfo label="Órgão" value={pncp.agency ?? fieldValue(fields.organ, finalDecision?.basicInfo.orgao ?? analysis.agency)} />
          <BasicInfo label="Modalidade" value={pncpFirstFieldValue(fields.modality, pncp.modality)} />
          <BasicInfo label="Situação" value={pncp.status ?? "Não encontrado"} />
          <BasicInfo
            label="Início propostas"
            value={pncpFirstFieldValue(fields.proposal_start, pncp.proposalStart)}
            note={trustExplanation("proposal_start", fields.proposal_start, audit.proposal_start, pncp.proposalStart)}
          />
          <BasicInfo
            label="Fim propostas"
            value={pncpFirstFieldValue(fields.proposal_deadline, pncp.proposalDeadline)}
            note={trustExplanation("proposal_deadline", fields.proposal_deadline, audit.proposal_deadline, pncp.proposalDeadline)}
          />
          <BasicInfo
            label="Sessão"
            value={sessionDisplay.value}
            note={
              sessionDisplay.note ??
              trustExplanation("session_datetime", fields.session_datetime, audit.session_datetime, pncp.session)
            }
          />
          <BasicInfo
            label="Valor estimado"
            value={estimatedValue}
            note={trustExplanation(
              "estimated_total_value",
              fields.estimated_total_value,
              audit.estimated_total_value,
              pncp.estimatedValue
            )}
          />
          <BasicInfo label="Critério" value={pncpFirstFieldValue(fields.judgment_criteria, pncp.judgmentCriteria)} />
          <BasicInfo label="Modo disputa" value={pncpFirstFieldValue(fields.dispute_mode, pncp.disputeMode)} />
          <BasicInfo label="Plataforma" value={pncpFirstFieldValue(fields.platform, pncp.platform)} />
          <BasicInfo label="Registro de preço" value={pncp.priceRegistry ?? "Não encontrado"} />
          <BasicInfo label="Exclusivo ME/EPP" value={fieldValue(fields.exclusive_me_epp, "Não encontrado")} />
          <BasicInfo label="Itens/lotes" value={pncpFirstFieldValue(fields.divided_items, pncp.itemsOrLots)} />
        </div>
      </section>

      <div className="flex flex-wrap justify-center gap-2 pt-1">
        <RerunAnalysisButton analysisId={analysis.id} size="sm" variant="outline" />
        <ReextractDocumentButton analysisId={analysis.id} size="sm" variant="outline" />
      </div>
    </main>
  );
}

function DecisionSection({
  icon,
  title,
  items,
  empty
}: {
  icon: React.ReactNode;
  title: string;
  items: string[];
  empty: string;
}) {
  return (
    <section className="rounded-2xl border border-[#24324F] bg-[#0F172A] p-6 shadow-sm">
      <div className="flex items-center gap-3">
        {icon}
        <h2 className="text-xl font-bold text-slate-50">{title}</h2>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 text-sm leading-6 text-slate-400">{empty}</p>
      ) : (
        <ul className="mt-5 space-y-3">
          {items.map((item) => (
            <li key={item} className="flex gap-3 text-sm leading-6 text-slate-300">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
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
    <div className={`rounded-xl border border-[#24324F] bg-[#111C31] p-4 ${className ?? ""}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-50">{value}</p>
      {note ? <p className="mt-1 text-xs leading-5 text-slate-400">{note}</p> : null}
    </div>
  );
}
