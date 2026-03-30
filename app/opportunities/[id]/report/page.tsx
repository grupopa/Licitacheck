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

function mapScoreClassificationMeta(
  value: "PARTICIPAR" | "PARTICIPAR_COM_CAUTELA" | "ARRISCADO" | "NAO_PARTICIPAR" | undefined
) {
  if (value === "PARTICIPAR") {
    return {
      label: "PARTICIPAR",
      className: "border-[#86EFAC] bg-[#ECFDF3] text-[#166534]"
    };
  }

  if (value === "PARTICIPAR_COM_CAUTELA") {
    return {
      label: "PARTICIPAR COM CAUTELA",
      className: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
    };
  }

  if (value === "ARRISCADO") {
    return {
      label: "ARRISCADO",
      className: "border-[#FDBA74] bg-[#FFF7ED] text-[#9A3412]"
    };
  }

  return {
    label: value === "NAO_PARTICIPAR" ? "NAO PARTICIPAR" : "SEM CLASSIFICACAO",
    className: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
  };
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

  const fullReport = aiInsight?.fullReport?.trim() ?? "";
  const reportReady = fullReport.length > 0;
  const classification = mapScoreClassificationMeta(aiInsight?.scoreClassification);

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
              <p className="panel-label">Resumo inteligente</p>
              <h2 className="mt-1 text-xl font-semibold text-[#0B0F1A]">
                {aiInsight?.executiveHeadline ?? "Leitura executiva"}
              </h2>
              <p className="mt-2 text-sm leading-7 text-[#334155]">
                {aiInsight?.executiveSummary ?? "Sem resumo consolidado nesta rodada."}
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Score final</p>
                <p className="mt-1 text-3xl font-semibold text-[#0B0F1A]">
                  {aiInsight?.finalScore ?? "--"}/100
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Classificacao</p>
                <span
                  className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${classification.className}`}
                >
                  {classification.label}
                </span>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Acao recomendada</p>
                <p className="mt-2 text-sm font-medium text-[#0B0F1A]">
                  {aiInsight?.recommendedAction ?? "Sem acao recomendada nesta rodada."}
                </p>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Informacoes gerais</p>
                <div className="mt-3 grid gap-2 text-sm text-[#0B0F1A]">
                  <p><span className="font-semibold">Objeto:</span> {aiInsight?.generalInfo?.objeto ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                  <p><span className="font-semibold">Orgao:</span> {aiInsight?.generalInfo?.orgao ?? analysis.agency}</p>
                  <p><span className="font-semibold">Modalidade:</span> {aiInsight?.generalInfo?.modalidade ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                  <p><span className="font-semibold">Data:</span> {aiInsight?.generalInfo?.data ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                  <p><span className="font-semibold">Valor estimado:</span> {aiInsight?.generalInfo?.valorEstimado ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Detalhamento do score</p>
                <div className="mt-3">
                  <ScoreBreakdown breakdown={aiInsight?.scoreBreakdown} />
                </div>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2"><AlertTriangle className="h-4 w-4" />Alertas criticos</p>
                <div className="mt-2">{renderList(aiInsight?.criticalAlerts)}</div>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2"><ListChecks className="h-4 w-4" />Pontos de atencao</p>
                <div className="mt-2">{renderList(aiInsight?.pointsOfAttention)}</div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="panel-label flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />Conclusao final</p>
              <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">
                {aiInsight?.finalConclusion ?? aiInsight?.riskOutlook ?? "Sem conclusao consolidada nesta rodada."}
              </p>
            </div>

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
