import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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

function mapScoreClassificationLabel(
  value: "PARTICIPAR" | "PARTICIPAR_COM_CAUTELA" | "ARRISCADO" | "NAO_PARTICIPAR" | undefined
) {
  if (value === "PARTICIPAR_COM_CAUTELA") {
    return "PARTICIPAR COM CAUTELA";
  }

  if (value === "NAO_PARTICIPAR") {
    return "NAO PARTICIPAR";
  }

  return value ?? "SEM CLASSIFICACAO";
}

function renderList(items: string[] | undefined) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-muted-foreground">Sem itens nesta secao.</p>;
  }

  return (
    <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-[#0B0F1A]">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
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

  return (
    <div className="mx-auto w-full max-w-[980px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Relatorio IA da oportunidade</p>
            <h1 className="mt-1 text-2xl font-semibold text-[#0B0F1A]">
              Relatorio estrategico de licitacao
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Tela limpa para gerar e exportar PDF somente com o formato do prompt.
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

      <section className="surface rounded-[24px] border border-border/70 p-5 sm:p-8 print:border-none print:bg-white print:p-0">
        {!reportReady ? (
          <div className="min-h-[420px] rounded-[16px] border border-dashed border-border bg-white/70 p-6">
            <h2 className="text-lg font-semibold text-[#0B0F1A]">Nenhum relatorio IA gerado</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Clique em <span className="font-semibold">Gerar relatorio IA</span> para montar o
              relatorio no formato novo.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">SCORE FINAL</p>
                <p className="mt-2 text-3xl font-semibold text-[#0B0F1A]">
                  {aiInsight?.finalScore ?? "--"}/100
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">CLASSIFICACAO</p>
                <p className="mt-2 text-xl font-semibold text-[#0B0F1A]">
                  {mapScoreClassificationLabel(aiInsight?.scoreClassification)}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="panel-label">INFORMACOES GERAIS</p>
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <p>
                  <span className="font-semibold">Objeto:</span>{" "}
                  {aiInsight?.generalInfo?.objeto ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}
                </p>
                <p>
                  <span className="font-semibold">Orgao:</span>{" "}
                  {aiInsight?.generalInfo?.orgao ?? analysis.agency}
                </p>
                <p>
                  <span className="font-semibold">Modalidade:</span>{" "}
                  {aiInsight?.generalInfo?.modalidade ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}
                </p>
                <p>
                  <span className="font-semibold">Data:</span>{" "}
                  {aiInsight?.generalInfo?.data ?? "NAO LOCALIZADO COM CLAREZA NO EDITAL"}
                </p>
                <p className="sm:col-span-2">
                  <span className="font-semibold">Valor estimado:</span>{" "}
                  {aiInsight?.generalInfo?.valorEstimado ??
                    "NAO LOCALIZADO COM CLAREZA NO EDITAL"}
                </p>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">ALERTAS CRITICOS</p>
                <div className="mt-2">{renderList(aiInsight?.criticalAlerts)}</div>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">PONTOS DE ATENCAO</p>
                <div className="mt-2">{renderList(aiInsight?.pointsOfAttention)}</div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-white p-5">
              <p className="panel-label">RELATORIO COMPLETO</p>
              <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#0B0F1A]">
                {fullReport}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
