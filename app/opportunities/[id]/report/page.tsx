import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ReportPrintToolbar } from "@/components/report/report-print-toolbar";
import { ReportViewportShell } from "@/components/report/report-viewport-shell";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { APP_NAME, REQUIREMENT_CATEGORY_LABELS } from "@/lib/constants";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import { buildReportSnapshot } from "@/server/services/report-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

const COMPETITION_LABELS = {
  LOW: "Baixa",
  MEDIUM: "Média",
  HIGH: "Alta",
  MANUAL_REVIEW: "Revisão manual"
} as const;

export default async function OpportunityReportPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const detail = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (detail === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!detail) {
    notFound();
  }

  if (detail.kind !== "OPPORTUNITY_SCOUT") {
    redirect(`/analyses/${detail.id}/report`);
  }

  const analysis = serializeAnalysisDetail(detail);
  const snapshot = buildReportSnapshot(detail);
  const latestReport = analysis.generatedReports[0];
  const generatedAt = latestReport?.generatedAt ?? new Date().toISOString();
  const opportunity = analysis.opportunityAssessment;
  const documentMap = new Map(
    analysis.uploadedDocuments.map((document) => [document.id, document.originalName])
  );

  return (
    <ReportViewportShell className="mx-auto w-full max-w-[1180px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Relatório da oportunidade</p>
            <h1 className="mt-2 text-2xl font-semibold md:text-[32px]">
              Versão para impressão e decisão interna
            </h1>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">
              Use esta visualização para decidir entrada na disputa, organizar esclarecimentos e
              consolidar a preparação documental.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar para a oportunidade
              </Link>
            </Button>
            <ReportPrintToolbar />
          </div>
        </div>
      </section>

      <article className="report-document surface rounded-[34px] p-5 sm:p-8 print:rounded-none print:border-none print:bg-white print:p-0 print:shadow-none">
        <header className="report-header-panel print-section">
          <div className="flex flex-col gap-6 border-b border-border/80 pb-6 md:flex-row md:items-start md:justify-between">
            <div className="max-w-4xl">
              <p className="panel-label">{APP_NAME}</p>
              <h1 className="mt-3 text-[32px] font-semibold leading-tight text-slate-950 md:text-[40px]">
                Relatório de oportunidade da licitação
              </h1>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                Documento consolidado para leitura comercial, técnica e documental da participação
                no certame, sem substituir revisão jurídica especializada.
              </p>
            </div>
            <div className="report-subcard min-w-0 md:min-w-[290px]">
              <MetaLine label="Gerado em" value={formatDateTime(generatedAt)} />
              <MetaLine label="Caso" value={analysis.caseName} />
              <MetaLine label="Órgão" value={analysis.agency} />
            </div>
          </div>

          <div className="mt-6 grid items-start gap-4 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="report-subcard">
              <p className="panel-label">Objeto e contexto</p>
              <h2 className="mt-3 text-2xl font-semibold text-slate-950">
                {opportunity?.procurementObject ?? "Objeto ainda não estruturado"}
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <KeyValue label="Edital" value={analysis.editalNumber} />
                <KeyValue label="Sessão" value={formatDateTime(analysis.sessionDate)} />
                <KeyValue
                  label="Competitividade"
                  value={
                    opportunity
                      ? `${COMPETITION_LABELS[opportunity.competitionLevel]}`
                      : "Sem base"
                  }
                />
                <KeyValue
                  label="Valor estimado"
                  value={
                    opportunity?.estimatedTotalValueCents
                      ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                      : "Sem total estimado"
                  }
                />
              </div>
              <p className="mt-4 text-sm leading-6 text-slate-600">
                {opportunity?.procurementContext ??
                  "Prazo, execução e contexto operacional ainda dependem de leitura mais fina do edital e do termo."}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <MetricTile label="Status da leitura" valueNode={<StatusBadge status={analysis.status} />} />
              <MetricTile label="Risco geral" valueNode={<StatusBadge status={analysis.overallRisk} />} />
              <MetricTile label="Esclarecimentos" value={String(opportunity?.clarificationPoints.length ?? 0)} />
              <MetricTile label="Impugnação" value={String(opportunity?.impugnationPoints.length ?? 0)} />
              <MetricTile label="Itens extraídos" value={String(opportunity?.items.length ?? 0)} />
              <MetricTile label="Documentos críticos" value={String(opportunity?.requiredDocumentHighlights.length ?? 0)} />
            </div>
          </div>
        </header>

        <section className="mt-6 grid items-start gap-6 lg:grid-cols-[1.08fr_0.92fr]">
          <ReportSection eyebrow="Resumo executivo" title="Conclusão preliminar">
            <p className="text-sm leading-7 text-slate-700">
              {latestReport?.summary ?? snapshot.summary}
            </p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <InfoCallout
                label="Leitura de mercado"
                value={
                  opportunity?.competitionSummary ??
                  "A competitividade ainda depende de confirmação com mais histórico."
                }
              />
              <InfoCallout
                label="Qualificação técnica"
                value={
                  opportunity?.technicalQualificationNote ??
                  "A qualificação técnica ainda depende de leitura estruturada do edital."
                }
              />
            </div>
          </ReportSection>

          <ReportSection eyebrow="Síntese crítica" title="O que decidir primeiro">
            <SubsectionList
              title="Pontos de esclarecimento"
              items={
                opportunity?.clarificationPoints.length
                  ? opportunity.clarificationPoints.map((item) => item.title)
                  : ["Nenhum ponto forte de esclarecimento foi detectado automaticamente."]
              }
            />
            <div className="mt-5">
              <SubsectionList
                title="Possíveis argumentos de impugnação"
                items={
                  opportunity?.impugnationPoints.length
                    ? opportunity.impugnationPoints.map((item) => item.title)
                    : ["Nenhum ponto crítico de impugnação automática apareceu no texto atual."]
                }
              />
            </div>
          </ReportSection>
        </section>

        <section className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
          <ReportSection eyebrow="Itens do objeto" title="Quantitativos e leitura de mercado">
            {opportunity?.items.length ? (
              <div className="space-y-3">
                {opportunity.items.map((item) => (
                  <div
                    key={`${item.itemLabel}-${item.unit ?? "na"}`}
                    className="report-subcard"
                  >
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-950">{item.itemLabel}</p>
                        <p className="mt-2 text-sm leading-6 text-slate-700">
                          {item.quantity
                            ? `${item.quantity} ${item.unit ?? "unidade(s)"}`
                            : "Quantidade não estruturada com segurança."}
                        </p>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Confiança {Math.round(item.confidence * 100)}%
                      </div>
                    </div>
                    {item.notes.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {item.notes.map((note) => (
                          <span
                            key={note}
                            className="rounded-full border border-border/70 bg-white px-3 py-1 text-xs text-slate-700"
                          >
                            {note}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <SubsectionList
                title="Itens"
                items={["Envie edital e termo de referência para estruturar itens e quantitativos."]}
              />
            )}

            {opportunity?.pricingInsights.length ? (
              <div className="mt-5 space-y-3">
                {opportunity.pricingInsights.map((insight) => (
                  <div
                    key={`${insight.familyKey}-${insight.itemTitle}`}
                    className="report-subcard"
                  >
                    <p className="font-semibold text-slate-950">{insight.itemTitle}</p>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{insight.summary}</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <KeyValue
                        label="Média unitária"
                        value={
                          insight.averageUnitPriceCents
                            ? formatCurrencyBRL(insight.averageUnitPriceCents)
                            : "Sem faixa"
                        }
                      />
                      <KeyValue
                        label="Participantes médios"
                        value={
                          insight.averageBidders ? String(insight.averageBidders) : "Sem base"
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </ReportSection>

          <ReportSection eyebrow="Plano de ação" title="Habilitação, resposta e entrada">
            <SubsectionList
              title="Documentos exigidos em destaque"
              items={
                opportunity?.requiredDocumentHighlights.length
                  ? opportunity.requiredDocumentHighlights
                  : ["Os documentos críticos aparecerão após a leitura da habilitação."]
              }
            />
            <div className="mt-5">
              <SubsectionList
                title="Principais formas de agir"
                items={
                  opportunity?.strategyActions.length
                    ? opportunity.strategyActions
                    : ["As ações sugeridas aparecerão quando edital e termo forem processados."]
                }
              />
            </div>
          </ReportSection>
        </section>

        <section className="mt-6 print-page-break">
          <ReportSection eyebrow="Matriz" title="Requisitos de habilitação e aderência atual">
            <div className="report-matrix-scroll rounded-[24px] border border-border/70 bg-white">
              <table className="report-matrix-table w-full text-sm">
                <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-4">Categoria</th>
                    <th className="px-4 py-4">Requisito</th>
                    <th className="px-4 py-4">Status</th>
                    <th className="px-4 py-4">Documentos</th>
                    <th className="px-4 py-4">Síntese</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.extractedRequirements.map((requirement) => {
                    const matchedDocumentIds = requirement.requirementMatch?.matchedDocumentIds ?? [];

                    return (
                      <tr key={requirement.id} className="border-t border-border/70 align-top">
                        <td className="px-4 py-4 text-slate-700">
                          {REQUIREMENT_CATEGORY_LABELS[requirement.category]}
                        </td>
                        <td className="px-4 py-4">
                          <div className="font-semibold text-slate-950">{requirement.title}</div>
                          <div className="mt-2 break-words text-sm leading-6 text-muted-foreground">
                            {requirement.description}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          {requirement.requirementMatch ? (
                            <StatusBadge status={requirement.requirementMatch.status} />
                          ) : (
                            <span className="text-sm text-muted-foreground">Pendente</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-slate-700">
                          {matchedDocumentIds.length > 0 ? (
                            <div className="space-y-2 break-words">
                              {matchedDocumentIds.map((documentId) => (
                                <div key={documentId}>
                                  {documentMap.get(documentId) ?? documentId}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">Nenhum documento relacionado</span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <div className="break-words text-sm leading-6 text-slate-700">
                            {requirement.requirementMatch?.explanation ??
                              "Comparaçao ainda não executada."}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </ReportSection>
        </section>
      </article>
    </ReportViewportShell>
  );
}

function ReportSection({
  eyebrow,
  title,
  children
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="report-section-card print-section self-start">
      <p className="panel-label">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-semibold text-slate-950">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function MetaLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{value}</span>
    </div>
  );
}

function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-sm leading-6 text-slate-700">{value}</p>
    </div>
  );
}

function MetricTile({
  label,
  value,
  valueNode
}: {
  label: string;
  value?: string;
  valueNode?: ReactNode;
}) {
  return (
    <div className="report-stat-card">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
        {valueNode ?? value}
      </div>
    </div>
  );
}

function InfoCallout({ label, value }: { label: string; value: string }) {
  return (
    <div className="report-subcard">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-3 text-sm leading-6 text-slate-700">{value}</p>
    </div>
  );
}

function SubsectionList({
  title,
  items
}: {
  title: string;
  items: string[];
}) {
  return (
    <div className="report-subcard">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {title}
      </p>
      <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
        {items.map((item) => (
          <li key={item} className="rounded-[16px] bg-white px-3 py-2">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
