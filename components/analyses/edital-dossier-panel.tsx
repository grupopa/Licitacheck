"use client";

import {
  buildEditalDossierSummary,
  type EditalDossierActionPriority,
  type EditalDossierChecklistStatus,
  type EditalDossierIneligibilityRisk,
  type EditalDossierRiskSeverity
} from "@/lib/edital-dossier";
import { formatDateTime } from "@/lib/format";
import type { AnalysisDetailView } from "@/types/view-models";

const requirementCategoryLabelMap: Record<string, string> = {
  HABILITACAO_JURIDICA: "Habilitação jurídica",
  REGULARIDADE_FISCAL_TRABALHISTA: "Regularidade fiscal/trabalhista",
  QUALIFICACAO_ECONOMICO_FINANCEIRA: "Qualificação econômico-financeira",
  QUALIFICACAO_TECNICA: "Qualificação técnica",
  DECLARACOES: "Declarações",
  OUTROS: "Outros"
};

const requirementStatusLabelMap: Record<string, string> = {
  COMPLIANT: "Conforme",
  PARTIALLY_COMPLIANT: "Parcial",
  NON_COMPLIANT: "Não conforme",
  MANUAL_REVIEW: "Revisão manual"
};

function mapReadinessLabel(value: number) {
  if (value >= 75) {
    return "Boa";
  }

  if (value >= 45) {
    return "Vale revisar";
  }

  return "Atenção";
}

export function EditalDossierPanel({ analysis }: { analysis: AnalysisDetailView }) {
  const dossier = buildEditalDossierSummary(analysis);
  const highRiskCount = dossier.ineligibilityRisks.filter((risk) => risk.severity === "ALTO").length;
  const pendingChecklistCount = dossier.checklist.filter(
    (item) => item.status === "PENDENTE" || item.status === "EM_ANDAMENTO"
  ).length;

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-white p-4">
        <h3 className="text-base font-semibold text-foreground">Prontidão do dossiê</h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <MetricCard label="Leitura da pasta" value={mapReadinessLabel(dossier.readinessScore)} />
          <MetricCard label="Exigências obrigatórias" value={String(dossier.requiredTotal)} />
          <MetricCard label="Riscos altos" value={String(highRiskCount)} />
          <MetricCard label="Checklist pendente" value={String(pendingChecklistCount)} />
          <MetricCard
            label="Janela para sessão"
            value={
              dossier.daysUntilSession == null
                ? "Sem data"
                : dossier.daysUntilSession < 0
                  ? "Sessão já ocorreu"
                  : `D-${dossier.daysUntilSession}`
            }
          />
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-border bg-white p-4">
          <h3 className="text-base font-semibold text-foreground">Prazos críticos do edital</h3>
          {dossier.deadlines.length === 0 ? (
            <EmptyPanel text="Nenhum prazo estruturado nesta rodada." />
          ) : (
            <div className="mt-3 space-y-2">
              {dossier.deadlines.slice(0, 8).map((deadline) => (
                <article
                  key={deadline.id}
                  className="rounded-md border border-border bg-background px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{deadline.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{deadline.source}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDateTime(deadline.referenceDate)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <PriorityBadge priority={deadline.priority} />
                      <p className="text-xs font-semibold text-[#334155]">
                        {deadline.daysRemaining == null
                          ? "Sem prazo"
                          : deadline.daysRemaining < 0
                            ? `Atrasado ${Math.abs(deadline.daysRemaining)}d`
                            : `D-${deadline.daysRemaining}`}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-border bg-white p-4">
          <h3 className="text-base font-semibold text-foreground">Riscos de inabilitação</h3>
          {dossier.ineligibilityRisks.length === 0 ? (
            <EmptyPanel text="Sem riscos estruturados de inabilitação neste momento." />
          ) : (
            <div className="mt-3 space-y-2">
              {dossier.ineligibilityRisks.slice(0, 10).map((risk) => (
                <RiskCard key={risk.id} risk={risk} />
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="rounded-lg border border-border bg-white p-4">
        <h3 className="text-base font-semibold text-foreground">Checklist acionável da equipe</h3>
        <div className="mt-3 space-y-2">
          {dossier.checklist.map((item) => (
            <article key={item.id} className="rounded-md border border-border bg-background px-3 py-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">{item.title}</p>
                <div className="flex flex-wrap gap-2">
                  <ChecklistStatusBadge status={item.status} />
                  <PriorityBadge priority={item.priority} />
                </div>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
              <p className="mt-1 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Responsável sugerido: {item.owner}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-white p-4">
        <h3 className="text-base font-semibold text-foreground">Documentos obrigatórios mapeados</h3>
        {dossier.requiredDocuments.length === 0 ? (
          <EmptyPanel text="Sem requisitos obrigatórios estruturados para montar o dossiê." />
        ) : (
          <div className="mt-3 space-y-2">
            {dossier.requiredDocuments.slice(0, 12).map((document) => (
              <article
                key={document.id}
                className="rounded-md border border-border bg-[#FFFFFF] px-3 py-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{document.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {requirementCategoryLabelMap[document.category] ?? document.category}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <RiskSeverityBadge severity={document.riskSeverity} />
                    <span className="inline-flex rounded-full border border-[#D1D5DB] bg-[#F9FAFB] px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {requirementStatusLabelMap[document.status] ?? document.status}
                    </span>
                  </div>
                </div>
                {document.matchedDocuments.length > 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Evidências: {document.matchedDocuments.join(" | ")}
                  </p>
                ) : (
                  <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    Sem evidência documental vinculada.
                  </p>
                )}
                {document.warnings.length > 0 ? (
                  <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{document.warnings[0]}</p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function MetricCard({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function PriorityBadge({ priority }: { priority: EditalDossierActionPriority }) {
  if (priority === "ALTA") {
    return (
      <span className="inline-flex rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
        Alta
      </span>
    );
  }

  if (priority === "MEDIA") {
    return (
      <span className="inline-flex rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
        Média
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
      Baixa
    </span>
  );
}

function ChecklistStatusBadge({ status }: { status: EditalDossierChecklistStatus }) {
  if (status === "CONCLUIDO") {
    return (
      <span className="inline-flex rounded-full border border-[#BBF7D0] bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
        Concluído
      </span>
    );
  }

  if (status === "EM_ANDAMENTO") {
    return (
      <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
        Em andamento
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
      Pendente
    </span>
  );
}

function RiskSeverityBadge({ severity }: { severity: EditalDossierRiskSeverity }) {
  if (severity === "ALTO") {
    return (
      <span className="inline-flex rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
        Risco alto
      </span>
    );
  }

  if (severity === "MEDIO") {
    return (
      <span className="inline-flex rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
        Risco médio
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full border border-[#BBF7D0] bg-[#ECFDF3] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
      Risco baixo
    </span>
  );
}

function RiskCard({ risk }: { risk: EditalDossierIneligibilityRisk }) {
  const tone =
    risk.severity === "ALTO"
      ? "border-[#FECACA] bg-[#FEF2F2] text-[#7F1D1D]"
      : risk.severity === "MEDIO"
        ? "border-[#FDE68A] bg-[#FFFBEB] text-amber-700 dark:text-amber-300"
        : "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534]";

  return (
    <article className={`rounded-md border px-3 py-2 ${tone}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold">{risk.title}</p>
        <RiskSeverityBadge severity={risk.severity} />
      </div>
      <p className="mt-1 text-sm">{risk.detail}</p>
      <p className="mt-1 text-xs font-medium uppercase tracking-[0.12em] opacity-85">
        Fonte: {risk.source}
      </p>
    </article>
  );
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <div className="mt-3 rounded-md border border-dashed border-[#D0D5DD] bg-background px-3 py-3 text-sm text-muted-foreground">
      {text}
    </div>
  );
}
