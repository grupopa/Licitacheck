"use client";

import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";

import { ReextractDocumentButton, RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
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

function fieldValue(field: ParsedFieldView | undefined, fallback: string) {
  if (!field || field.status === "missing") {
    return fallback;
  }

  if (field.status === "ambiguous") {
    return "Ambíguo";
  }

  return field.displayValue || fallback;
}

function pageText(page: number | null | undefined) {
  return page ? ` (página ${page})` : "";
}

function trustExplanation(
  key: "session_datetime" | "proposal_start" | "proposal_deadline" | "estimated_total_value" | "main_object",
  field: ParsedFieldView | undefined,
  audit: FieldAuditView | undefined
) {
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
    return "Decisão inconclusiva. Conferir edital antes da decisão final.";
  }

  return "Melhor não entrar neste edital nas condições atuais.";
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
                    ? "Anexos encontrados"
                    : "Documento ausente"}
                </div>
                <h1 className="mt-3 text-2xl font-bold text-slate-50">
                  {isPreparingFromAttachments
                    ? "Preparando documento para análise."
                    : "A análise foi bloqueada até localizar o edital original."}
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
              idleLabel="Rebaixar documento"
              pendingLabel="Rebaixando..."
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
  const validationStatusLabel = hasFailedEnrichment
    ? "Validação documental pendente"
    : hasParsedDocument
      ? "Validação documental concluída"
      : "Pré-análise PNCP";
  const validationTitle = hasFailedEnrichment
    ? "Pré-análise mantida; validação do edital pendente."
    : hasParsedDocument
      ? "Dados do edital combinados com a base do PNCP."
      : "Pré-análise pronta com base nos dados do PNCP.";
  const validationDescription = hasFailedEnrichment
    ? "O edital ainda será reprocessado automaticamente. A decisão comercial acima usa os dados oficiais do PNCP disponíveis."
    : hasParsedDocument
      ? "A recomendação já considera enriquecimento documental disponível."
      : "Validação do edital em andamento. Informações documentais sendo complementadas automaticamente.";
  const validationSource = hasParsedDocument && !hasFailedEnrichment ? "PNCP + edital" : "PNCP";
  const reasons = compactReasons(analysis);
  const alerts = compactAlerts(analysis, fields);
  const blockers = compactBlockers(analysis);
  const estimatedValue =
    fields.estimated_total_value?.status === "extracted" &&
    typeof fields.estimated_total_value.normalizedValue === "number"
      ? formatCurrencyBRL(fields.estimated_total_value.normalizedValue)
      : fieldValue(
          fields.estimated_total_value,
          finalDecision?.basicInfo.valorEstimado ??
            (typeof opportunity?.estimatedTotalValueCents === "number"
              ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
              : "Não encontrado")
        );

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-2 py-4 sm:px-0">
      <section className={`rounded-3xl border px-6 py-10 text-center shadow-[0_30px_100px_-60px_rgba(15,23,42,0.9)] sm:px-10 ${tone.wrap}`}>
        <div className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${tone.pill}`}>
          <Icon className="h-6 w-6" />
        </div>
        <p className={`mt-5 text-4xl font-bold tracking-tight sm:text-5xl ${tone.text}`}>{decision}</p>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
          {finalDecision?.summary ?? decisionSummary(decision)}
        </p>
      </section>

      {opportunity ? (
        <section className="rounded-2xl border border-sky-400/30 bg-sky-400/10 p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-200">
                {validationStatusLabel}
              </p>
              <h2 className="mt-2 text-xl font-bold text-slate-50">
                {validationTitle}
              </h2>
              <p className="mt-2 text-sm leading-6 text-sky-100/85">
                {validationDescription}
              </p>
            </div>
            <div className="rounded-xl border border-sky-300/30 bg-[#0F172A]/80 px-4 py-3 text-sm text-sky-100">
              Fonte atual: <span className="font-semibold">{validationSource}</span>
            </div>
          </div>
        </section>
      ) : null}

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
          items={alerts}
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
            value={fieldValue(fields.main_object, finalDecision?.basicInfo.objeto ?? opportunity?.procurementObject ?? "Não encontrado")}
            note={trustExplanation("main_object", fields.main_object, audit.main_object)}
          />
          <BasicInfo label="Órgão" value={fieldValue(fields.organ, finalDecision?.basicInfo.orgao ?? analysis.agency)} />
          <BasicInfo
            label="Início propostas"
            value={fieldValue(fields.proposal_start, "Não encontrado")}
            note={trustExplanation("proposal_start", fields.proposal_start, audit.proposal_start)}
          />
          <BasicInfo
            label="Fim propostas"
            value={fieldValue(fields.proposal_deadline, "Não encontrado")}
            note={trustExplanation("proposal_deadline", fields.proposal_deadline, audit.proposal_deadline)}
          />
          <BasicInfo
            label="Sessão"
            value={fieldValue(fields.session_datetime, formatDateTime(analysis.sessionDate))}
            note={trustExplanation("session_datetime", fields.session_datetime, audit.session_datetime)}
          />
          <BasicInfo
            label="Valor estimado"
            value={estimatedValue}
            note={trustExplanation("estimated_total_value", fields.estimated_total_value, audit.estimated_total_value)}
          />
          <BasicInfo label="Critério" value={fieldValue(fields.judgment_criteria, "Não encontrado")} />
          <BasicInfo label="Modo disputa" value={fieldValue(fields.dispute_mode, "Não encontrado")} />
          <BasicInfo label="Plataforma" value={fieldValue(fields.platform, "Não encontrado")} />
          <BasicInfo label="Exclusivo ME/EPP" value={fieldValue(fields.exclusive_me_epp, "Não encontrado")} />
          <BasicInfo label="Itens/lotes" value={fieldValue(fields.divided_items, "Não encontrado")} />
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
