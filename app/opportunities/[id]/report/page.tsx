import Link from "next/link";
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, ListChecks } from "lucide-react";
import { notFound, redirect } from "next/navigation";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { ReportPrintToolbar } from "@/components/report/report-print-toolbar";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { Button } from "@/components/ui/button";
import { readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

function mapDecisionEngineLabel(value: "PARTICIPATE" | "CAUTION" | "DO_NOT_PARTICIPATE" | undefined) {
  if (value === "PARTICIPATE") {
    return { label: "PARTICIPAR", className: "border-[#86EFAC] bg-[#ECFDF3] text-[#166534]" };
  }

  if (value === "CAUTION") {
    return {
      label: "PARTICIPAR COM CAUTELA",
      className: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
    };
  }

  return { label: "NAO PARTICIPAR", className: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]" };
}

function mapRecommendedActionLabel(
  value: "STRONG_ENTRY" | "CAUTIOUS_ENTRY" | "ONLY_IF_ADVANTAGE" | "AVOID" | undefined
) {
  if (value === "STRONG_ENTRY") {
    return "Entrada forte";
  }

  if (value === "CAUTIOUS_ENTRY") {
    return "Entrada cautelosa";
  }

  if (value === "ONLY_IF_ADVANTAGE") {
    return "Somente se houver vantagem";
  }

  return "Evitar entrada";
}

function renderList(items: string[] | undefined) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-muted-foreground">Sem itens nesta secao.</p>;
  }

  return (
    <ul className="space-y-2 text-sm leading-6 text-[#0B0F1A]">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <span className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[#2563EB]" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function ScoreBreakdown({
  breakdown
}: {
  breakdown:
    | {
        compatibilidade: number;
        complexidade: number;
        habilitacao: number;
        margem: number;
        concorrencia: number;
        riscoJuridico: number;
        operacional: number;
      }
    | undefined;
}) {
  if (!breakdown) {
    return <p className="text-sm text-muted-foreground">Sem detalhamento de score nesta rodada.</p>;
  }

  const rows = [
    ["Compatibilidade", `${breakdown.compatibilidade}/20`],
    ["Complexidade", `${breakdown.complexidade}/15`],
    ["Habilitacao", `${breakdown.habilitacao}/15`],
    ["Margem", `${breakdown.margem}/20`],
    ["Concorrencia", `${breakdown.concorrencia}/10`],
    ["Risco juridico", `${breakdown.riscoJuridico}/10`],
    ["Operacional", `${breakdown.operacional}/10`]
  ] as const;

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="rounded-lg border border-border/80 bg-white px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#98A2B3]">{label}</p>
          <p className="mt-1 text-sm font-semibold text-[#0B0F1A]">{value}</p>
        </div>
      ))}
    </div>
  );
}

export default async function OpportunityReportPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const analysis = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (analysis === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!analysis) {
    notFound();
  }

  if (analysis.kind !== "OPPORTUNITY_SCOUT") {
    redirect(`/analyses/${analysis.id}/report`);
  }

  const latestReport = analysis.generatedReports[0];
  const aiInsight = latestReport?.contentSnapshot
    ? readAiInsightFromSnapshot(latestReport.contentSnapshot)
    : null;
  const decisionEngine = aiInsight?.decisionEngine;
  const extractedSignals = aiInsight?.extractedSignals;

  const fullReport = aiInsight?.fullReport?.trim() ?? "";
  const reportReady = fullReport.length > 0 || Boolean(decisionEngine?.finalSummary);
  const decisionMeta = mapDecisionEngineLabel(decisionEngine?.decision);
  const actionLabel = mapRecommendedActionLabel(decisionEngine?.recommendedAction);

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Relatorio IA da oportunidade</p>
            <h1 className="mt-1 text-2xl font-semibold text-[#0B0F1A]">
              Relatorio estrategico de licitacao
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Visao curta, objetiva e pronta para decisao.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Link>
            </Button>
            <GenerateAiReportButton analysisId={analysis.id} variant="outline" />
            <ReportPrintToolbar />
          </div>
        </div>
      </section>

      <section className="surface rounded-[24px] border border-border/70 p-4 sm:p-6 print:border-none print:bg-white print:p-0">
        {!reportReady ? (
          <div className="min-h-[360px] rounded-[16px] border border-dashed border-border bg-white/70 p-6">
            <h2 className="text-lg font-semibold text-[#0B0F1A]">Nenhum relatorio IA gerado</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Clique em <span className="font-semibold">Gerar relatorio IA</span> para montar o
              relatorio no formato novo.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-[#F8FAFC] p-5">
              <p className="panel-label">Decisao executiva</p>
              <h2 className="mt-1 text-xl font-semibold text-[#0B0F1A]">
                {aiInsight?.executiveHeadline ?? decisionMeta.label}
              </h2>
              <p className="mt-2 text-sm leading-7 text-[#334155]">
                {decisionEngine?.finalSummary ??
                  aiInsight?.executiveSummary ??
                  "Sem resumo consolidado nesta rodada."}
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Decisao</p>
                <span
                  className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${decisionMeta.className}`}
                >
                  {decisionMeta.label}
                </span>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Motivo principal</p>
                <p className="mt-2 text-sm font-medium text-[#0B0F1A]">
                  {decisionEngine?.mainReason ?? aiInsight?.riskOutlook ?? "Nao informado"}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Acao recomendada</p>
                <p className="mt-2 text-sm font-medium text-[#0B0F1A]">{actionLabel}</p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Score final</p>
                <p className="mt-1 text-3xl font-semibold text-[#0B0F1A]">
                  {aiInsight?.finalScore ?? "--"}/100
                </p>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2">
                  <ListChecks className="h-4 w-4" />
                  Fatores-chave (top 5)
                </p>
                <div className="mt-2">
                  {renderList(
                    decisionEngine?.keyFactors?.map(
                      (factor) =>
                        `${factor.factor} (${factor.impact}) - ${factor.effectOnDecision}`
                    ) ?? aiInsight?.pointsOfAttention
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  Riscos criticos
                </p>
                <div className="mt-2">
                  {renderList(decisionEngine?.criticalRisks ?? aiInsight?.criticalAlerts)}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="panel-label flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />Conclusao final</p>
              <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">
                {aiInsight?.finalConclusion ??
                  decisionEngine?.finalSummary ??
                  aiInsight?.riskOutlook ??
                  "Sem conclusao consolidada nesta rodada."}
              </p>
            </div>

            <details className="rounded-2xl border border-border bg-white p-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-[#0B0F1A] flex items-center gap-2">
                <ListChecks className="h-4 w-4" /> Detalhes avancados
              </summary>
              <div className="mt-3 grid gap-3 border-t border-border pt-3 lg:grid-cols-2">
                <div className="rounded-xl border border-border bg-white p-3">
                  <p className="panel-label">Informacoes gerais</p>
                  <div className="mt-2 grid gap-1 text-sm text-[#0B0F1A]">
                    <p><span className="font-semibold">Objeto:</span> {aiInsight?.generalInfo?.objeto ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Orgao:</span> {aiInsight?.generalInfo?.orgao ?? analysis.agency}</p>
                    <p><span className="font-semibold">Modalidade:</span> {aiInsight?.generalInfo?.modalidade ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Data:</span> {aiInsight?.generalInfo?.data ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Valor estimado:</span> {aiInsight?.generalInfo?.valorEstimado ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-white p-3">
                  <p className="panel-label">Detalhamento do score</p>
                  <div className="mt-2">
                    <ScoreBreakdown breakdown={aiInsight?.scoreBreakdown} />
                  </div>
                </div>
                {extractedSignals ? (
                  <div className="rounded-xl border border-border bg-white p-3 lg:col-span-2">
                    <p className="panel-label">Sinais extraidos (interno)</p>
                    <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A] sm:grid-cols-3">
                      <p>
                        <span className="font-semibold">Complexidade tecnica:</span>{" "}
                        {extractedSignals.technicalComplexity}
                      </p>
                      <p>
                        <span className="font-semibold">Margem estimada:</span>{" "}
                        {extractedSignals.estimatedMargin}
                      </p>
                      <p>
                        <span className="font-semibold">Competicao estimada:</span>{" "}
                        {extractedSignals.estimatedCompetition}
                      </p>
                    </div>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div>
                        <p className="panel-label">Requisitos e prazos criticos</p>
                        <div className="mt-2">
                          {renderList([
                            ...extractedSignals.criticalRequirements,
                            ...extractedSignals.deadlines
                          ])}
                        </div>
                      </div>
                      <div>
                        <p className="panel-label">Riscos de extração</p>
                        <div className="mt-2">
                          {renderList([
                            ...extractedSignals.qualificationRisks,
                            ...extractedSignals.operationalRisks,
                            ...extractedSignals.legalRisks,
                            ...extractedSignals.targetingSignals
                          ])}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </details>

            <details className="rounded-2xl border border-border bg-white p-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-[#0B0F1A] flex items-center gap-2">
                <FileText className="h-4 w-4" /> Ver relatorio completo
              </summary>
              <div className="mt-3 whitespace-pre-wrap border-t border-border pt-3 text-sm leading-7 text-[#0B0F1A]">
                {fullReport}
              </div>
            </details>
          </div>
        )}
      </section>
    </div>
  );
}
