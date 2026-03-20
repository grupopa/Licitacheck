import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { OpportunityDetailTabs } from "@/components/opportunities/opportunity-detail-tabs";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import type { AnalysisDetailView } from "@/types/view-models";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export default async function OpportunityDetailPage({ params }: Params) {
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
    redirect(`/analyses/${detail.id}`);
  }

  const analysis = serializeAnalysisDetail(detail);
  const latestReport = analysis.generatedReports[0];
  const opportunity = analysis.opportunityAssessment;

  return (
    <div className="space-y-5">
      <section className="hero-panel px-7 py-7">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.12fr)_minmax(320px,0.88fr)]">
          <div className="min-w-0">
            <p className="panel-label">Oportunidade em leitura</p>
            <h2 className="mt-2 text-3xl font-semibold md:text-[38px]">{analysis.caseName}</h2>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
              {analysis.agency} • Edital {analysis.editalNumber} • Sessao em{" "}
              {formatDateTime(analysis.sessionDate)}
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <QuickFact
                label="Objeto"
                value={
                  opportunity?.procurementObject
                    ? truncate(opportunity.procurementObject, 56)
                    : "Aguardando leitura"
                }
              />
              <QuickFact label="Itens" value={String(opportunity?.items.length ?? 0)} />
              <QuickFact
                label="Score comercial"
                value={
                  typeof opportunity?.commercialScore === "number"
                    ? `${opportunity.commercialScore}/100`
                    : "Sem score"
                }
              />
              <QuickFact
                label="Status executivo"
                value={mapExecutiveStatusLabel(opportunity?.executiveStatus ?? null)}
              />
              <QuickFact
                label="Valor estimado"
                value={
                  opportunity?.estimatedTotalValueCents
                    ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                    : "Sem total"
                }
              />
            </div>
            {analysis.notes ? (
              <div className="workspace-note mt-5 max-w-3xl">
                <p className="panel-label">Foco da leitura</p>
                <p className="mt-2">{analysis.notes}</p>
              </div>
            ) : null}
          </div>

          <Card className="surface border-border/70 bg-white/82 shadow-none">
            <CardContent className="grid gap-4 p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="panel-label">Resumo operacional</p>
                  <h3 className="mt-2 text-xl font-semibold">Entrada no certame</h3>
                </div>
                <StatusBadge status={analysis.overallRisk} />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <InlineMeta
                  label="Status da leitura"
                  valueNode={<ReadingStatusBadge status={analysis.status} />}
                />
                <InlineMeta
                  label="Risco geral"
                  valueNode={<StatusBadge status={analysis.overallRisk} />}
                />
                <InlineMeta
                  label="Competitividade"
                  value={
                    opportunity ? mapCompetitionLabel(opportunity.competitionLevel) : "Sem base suficiente"
                  }
                />
                <InlineMeta
                  label="Ultimo relatorio"
                  value={
                    latestReport?.generatedAt
                      ? formatDateTime(latestReport.generatedAt)
                      : "Ainda nao gerado"
                  }
                />
              </div>

              <div className="workspace-note">
                <p className="panel-label">Motivo do status</p>
                <p className="mt-2">
                  {buildReadingStatusExplanation(analysis)}
                </p>
              </div>

              <div className="workspace-note">
                <p className="panel-label">Status executivo</p>
                <p className="mt-2">
                  {mapExecutiveStatusDescription(opportunity?.executiveStatus ?? null)}
                </p>
              </div>

              <div className="workspace-note">
                <p className="panel-label">Recomendacao comercial</p>
                <p className="mt-2">
                  {opportunity?.commercialRecommendation ??
                    "Reprocesse a oportunidade quando enviar edital, termo ou documentos de habilitacao. A leitura de mercado, os pontos de esclarecimento e a matriz serao atualizados juntos."}
                </p>
              </div>

              {opportunity?.marketSourceSummary ? (
                <div className="workspace-note">
                  <p className="panel-label">Base de mercado</p>
                  <p className="mt-2">{opportunity.marketSourceSummary}</p>
                </div>
              ) : null}

              <RerunAnalysisButton
                analysisId={analysis.id}
                size="lg"
                className="w-full justify-center"
              />
            </CardContent>
          </Card>
        </div>
      </section>

      <OpportunityDetailTabs analysis={analysis} />
    </div>
  );
}

function QuickFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-stat-card-muted">
      <p className="panel-label">{label}</p>
      <p className="mt-2 text-base font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function InlineMeta({
  label,
  value,
  valueNode
}: {
  label: string;
  value?: string;
  valueNode?: ReactNode;
}) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-white/90 px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-2 text-sm font-medium text-slate-900">{valueNode ?? value}</div>
    </div>
  );
}

function ReadingStatusBadge({
  status
}: {
  status: AnalysisDetailView["status"];
}) {
  if (status === "PENDING_REVIEW") {
    return <StatusBadge status="MANUAL_REVIEW" />;
  }

  if (status === "COMPLETED") {
    return <StatusBadge status="COMPLETED" />;
  }

  return <StatusBadge status="OPEN" />;
}

function buildReadingStatusExplanation(analysis: AnalysisDetailView) {
  const opportunity = analysis.opportunityAssessment;
  const hasQualificationUploads = analysis.uploadedDocuments.some(
    (document) => document.bucket === "QUALIFICACAO"
  );

  if (!opportunity) {
    return "A leitura ainda não consolidou objeto, itens e sinais de mercado suficientes para fechar o parecer.";
  }

  if (!hasQualificationUploads) {
    const checklistReason =
      "A habilitacao esta em modo checklist: o sistema esta listando os documentos exigidos pelo edital, sem auditar uploads nesta oportunidade.";

    if (analysis.status === "COMPLETED") {
      return `${checklistReason} A leitura do edital e do mercado ja esta suficiente para orientar a decisao inicial de entrada.`;
    }

    return `${checklistReason} ${buildPendingOpportunityReason(opportunity, analysis)}`;
  }

  if (analysis.status === "COMPLETED") {
    return "A leitura automatica consolidou objeto, itens, habilitacao e referencias de mercado suficientes para orientar a decisao inicial.";
  }

  return buildPendingOpportunityReason(opportunity, analysis);
}

function buildPendingOpportunityReason(
  opportunity: NonNullable<AnalysisDetailView["opportunityAssessment"]>,
  analysis: AnalysisDetailView
) {
  const reasons: string[] = [];

  if (opportunity.items.length === 0) {
    reasons.push("os itens do edital ainda nao foram estruturados com confianca");
  }

  if (opportunity.competitionLevel === "MANUAL_REVIEW") {
    reasons.push("a base de mercado ainda esta insuficiente para medir concorrencia com seguranca");
  }

  if (opportunity.clarificationPoints.length > 0) {
    reasons.push(
      `${opportunity.clarificationPoints.length} ponto(s) do edital pedem esclarecimento`
    );
  }

  if (opportunity.impugnationPoints.length > 0) {
    reasons.push(
      `${opportunity.impugnationPoints.length} ponto(s) podem exigir avaliacao para impugnacao`
    );
  }

  const manualRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "MANUAL_REVIEW"
  ).length;
  const nonCompliantRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "NON_COMPLIANT"
  ).length;

  if (manualRequirementCount > 0) {
    reasons.push(
      `${manualRequirementCount} requisito(s) de habilitacao ainda dependem de revisao documental`
    );
  }

  if (nonCompliantRequirementCount > 0) {
    reasons.push(
      `${nonCompliantRequirementCount} requisito(s) ficaram com possivel nao conformidade`
    );
  }

  if (reasons.length === 0) {
    return "A leitura automatica terminou, mas ainda vale uma conferência final antes de decidir a entrada no certame.";
  }

  if (reasons.length === 1) {
    return `Conferencia recomendada porque ${reasons[0]}.`;
  }

  return `Conferencia recomendada porque ${reasons.slice(0, -1).join("; ")}; e ${reasons.at(-1)}.`;
}

function mapCompetitionLabel(level: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW") {
  return {
    LOW: "Baixa",
    MEDIUM: "Media",
    HIGH: "Alta",
    MANUAL_REVIEW: "Revisao manual"
  }[level];
}

function mapExecutiveStatusLabel(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null
) {
  if (status === "PRIORIZAR") {
    return "Priorizar";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "Entrar com cautela";
  }

  if (status === "NAO_PRIORIZAR") {
    return "Nao priorizar";
  }

  return "Aguardando leitura";
}

function mapExecutiveStatusDescription(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null
) {
  if (status === "PRIORIZAR") {
    return "A oportunidade parece boa candidata para mobilizacao comercial imediata, com base suficiente para precificar e organizar habilitacao.";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "A oportunidade pode valer a entrada, mas exige fechamento antecipado de preco, cronograma e pontos sensiveis do edital.";
  }

  if (status === "NAO_PRIORIZAR") {
    return "O edital ainda concentra risco ou incerteza acima do desejado. Vale segurar investimento pesado ate fechar melhor a leitura.";
  }

  return "O status executivo aparecera quando a leitura comercial e documental estiver consolidada.";
}

function truncate(value: string, length: number) {
  return value.length > length ? `${value.slice(0, length - 1).trim()}...` : value;
}
