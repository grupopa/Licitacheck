import Link from "next/link";
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, ExternalLink, FileText, ListChecks } from "lucide-react";
import { notFound, redirect } from "next/navigation";

import { ReportPrintToolbar } from "@/components/report/report-print-toolbar";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { Button } from "@/components/ui/button";
import { buildCanonicalFinalDecisionFromAssessment } from "@/lib/final-decision";
import { parseReportSnapshot, readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

function decisionClassName(value: "PARTICIPAR" | "ANALISAR" | "DESCARTAR") {
  if (value === "PARTICIPAR") {
    return "border-[#86EFAC] bg-[#ECFDF3] text-[#166534]";
  }

  if (value === "ANALISAR") {
    return "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]";
  }

  return "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]";
}

function decisionReading(value: "PARTICIPAR" | "ANALISAR" | "DESCARTAR" | undefined) {
  if (value === "PARTICIPAR") {
    return "Cenário favorável";
  }

  if (value === "ANALISAR") {
    return "Conferir edital";
  }

  return "Não parece bom agora";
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

function readOfficialLinks(sourceReferences: unknown) {
  if (!Array.isArray(sourceReferences)) {
    return {
      primaryDocument: null as { label: string; url: string } | null,
      pncpUrl: null as string | null,
      processUrl: null as string | null
    };
  }

  const references = sourceReferences
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      label: typeof item.label === "string" ? item.label : "Fonte",
      url:
        typeof item.documentUrl === "string"
          ? item.documentUrl
          : typeof item.url === "string"
            ? item.url
            : "",
      type: typeof item.type === "string" ? item.type : "",
      source: typeof item.source === "string" ? item.source : "",
      isPrimary: item.isPrimary === true
    }))
    .filter((item) => item.url);
  const primaryDocument =
    references
      .filter((item) => {
        const normalized = `${item.type} ${item.label}`.toLowerCase();
        return item.type === "document" || normalized.includes("arquivo") || normalized.includes("edital");
      })
      .sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary))[0] ?? null;
  const pncpUrl = references.find(
    (item) => item.source === "pncp" || item.label.toLowerCase().includes("pncp")
  )?.url ?? null;
  const processUrl = references.find((item) => item.label.toLowerCase().includes("processo"))?.url ?? null;

  return {
    primaryDocument: primaryDocument ? { label: primaryDocument.label, url: primaryDocument.url } : null,
    pncpUrl,
    processUrl
  };
}

function hasStrategyMarker(value: unknown, marker: string) {
  return Array.isArray(value)
    ? value.some((item) => String(item).trim().toLowerCase() === marker)
    : false;
}

function humanScoreTone(value: number, max: number) {
  const ratio = max > 0 ? value / max : 0;

  if (ratio >= 0.75) {
    return "Favorável";
  }

  if (ratio >= 0.45) {
    return "Vale revisar";
  }

  return "Ponto de atenção";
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
    return <p className="text-sm text-muted-foreground">Sem detalhes comerciais nesta rodada.</p>;
  }

  const rows = [
    ["Objeto", humanScoreTone(breakdown.compatibilidade, 20)],
    ["Complexidade", humanScoreTone(15 - breakdown.complexidade, 15)],
    ["Habilitação", humanScoreTone(breakdown.habilitacao, 15)],
    ["Margem", humanScoreTone(breakdown.margem, 20)],
    ["Concorrência", humanScoreTone(10 - breakdown.concorrencia, 10)],
    ["Risco jurídico", humanScoreTone(10 - breakdown.riscoJuridico, 10)],
    ["Operação", humanScoreTone(breakdown.operacional, 10)]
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
  const reportSnapshot = latestReport?.contentSnapshot
    ? parseReportSnapshot(latestReport.contentSnapshot)
    : null;
  const extractedSignals = aiInsight?.extractedSignals;
  const objectDiagnostics = reportSnapshot?.opportunity?.objectDiagnostics;
  const sectionAnalyses = reportSnapshot?.opportunity?.sectionAnalyses ?? [];
  const assessmentFinalDecision = analysis.opportunityAssessment
    ? buildCanonicalFinalDecisionFromAssessment(analysis.opportunityAssessment, {
        agency: analysis.agency,
        sessionDate: analysis.sessionDate.toISOString()
      })
    : null;
  const finalDecision =
    assessmentFinalDecision ??
    reportSnapshot?.opportunity?.finalDecision ??
    aiInsight?.finalDecision;
  const structuredAnalysisSource =
    aiInsight?.structuredAnalysis ?? reportSnapshot?.opportunity?.structuredAnalysis;
  const structuredAnalysis =
    structuredAnalysisSource && finalDecision
      ? {
          ...structuredAnalysisSource,
          decisao: finalDecision
        }
      : structuredAnalysisSource;
  const hasPartialDocumentEnrichment = hasStrategyMarker(
    analysis.opportunityAssessment?.strategyActions,
    "analysis_stage:failed_enrichment"
  );

  const fullReport = aiInsight?.fullReport?.trim() ?? "";
  const reportReady = fullReport.length > 0 || Boolean(finalDecision?.summary);
  const officialLinks = readOfficialLinks(analysis.sourceReferences);

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Relatório da licitação</p>
            <h1 className="mt-1 text-2xl font-semibold text-[#0B0F1A]">
              Decisão da licitação
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Visão curta, objetiva e pronta para decisão.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {officialLinks.primaryDocument ? (
              <Button asChild>
                <a href={officialLinks.primaryDocument.url} target="_blank" rel="noreferrer" className="gap-2">
                  <Download className="h-4 w-4" />
                  Baixar edital
                </a>
              </Button>
            ) : null}
            {officialLinks.processUrl ? (
              <Button asChild variant="outline">
                <a href={officialLinks.processUrl} target="_blank" rel="noreferrer" className="gap-2">
                  <ExternalLink className="h-4 w-4" />
                  Processo
                </a>
              </Button>
            ) : null}
            {officialLinks.pncpUrl ? (
              <Button asChild variant="outline">
                <a href={officialLinks.pncpUrl} target="_blank" rel="noreferrer" className="gap-2">
                  <ExternalLink className="h-4 w-4" />
                  PNCP
                </a>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Link>
            </Button>
            <ReportPrintToolbar />
          </div>
        </div>
      </section>

      <section className="surface rounded-[24px] border border-border/70 p-4 sm:p-6 print:border-none print:bg-white print:p-0">
        {!reportReady ? (
          <div className="min-h-[360px] rounded-[16px] border border-dashed border-border bg-white/70 p-6">
            <h2 className="text-lg font-semibold text-[#0B0F1A]">Nenhuma análise gerada</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Clique em <span className="font-semibold">Reprocessar análise</span> na tela da licitação para atualizar a leitura.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-[#F8FAFC] p-5">
              <p className="panel-label">Decisão executiva</p>
              <h2 className="mt-1 text-xl font-semibold text-[#0B0F1A]">
                {finalDecision?.decision ?? aiInsight?.executiveHeadline ?? "ANALISAR"}
              </h2>
              <p className="mt-2 text-sm leading-7 text-[#334155]">
                {finalDecision?.summary ??
                  aiInsight?.executiveSummary ??
                  "Sem resumo consolidado nesta rodada."}
              </p>
              {hasPartialDocumentEnrichment ? (
                <p className="mt-3 inline-flex rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#92400E]">
                  Análise preliminar com dados do PNCP. Documento pendente ou falhou na leitura; decisão preservada com base nos dados estruturados.
                </p>
              ) : null}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Decisão</p>
                <span
                  className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${decisionClassName(finalDecision?.decision ?? "ANALISAR")}`}
                >
                  {finalDecision?.decision ?? "ANALISAR"}
                </span>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Resumo</p>
                <p className="mt-2 text-sm font-medium text-[#0B0F1A]">
                  {finalDecision?.summary ?? aiInsight?.riskOutlook ?? "Não informado"}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Leitura geral</p>
                <p className="mt-2 text-sm font-medium text-[#0B0F1A]">
                  {decisionReading(finalDecision?.decision)}
                </p>
              </div>
            </div>

            {structuredAnalysis ? (
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">1. Resumo do edital</p>
                  <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                    {Object.entries({
                      "Órgão": structuredAnalysis.resumo.orgao,
                      "Edital": structuredAnalysis.resumo.numero_edital,
                      "Modalidade": structuredAnalysis.resumo.modalidade,
                      "Objeto": structuredAnalysis.resumo.objeto,
                      "Valor estimado": structuredAnalysis.resumo.valor_estimado,
                      "Critério": structuredAnalysis.resumo.criterio_julgamento,
                      "Modo disputa": structuredAnalysis.resumo.modo_disputa,
                      "Plataforma": structuredAnalysis.resumo.plataforma
                    }).map(([label, value]) => (
                      <p key={label}><span className="font-semibold">{label}:</span> {value ?? "Não localizado"}</p>
                    ))}
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">2. Como funciona a execução</p>
                  <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">{structuredAnalysis.execucao}</p>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">3. Prazos</p>
                  <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                    <p><span className="font-semibold">Início propostas:</span> {structuredAnalysis.prazos.data_inicio_propostas ?? "Não localizado"}</p>
                    <p><span className="font-semibold">Fim propostas:</span> {structuredAnalysis.prazos.data_fim_propostas ?? "Não localizado"}</p>
                    <p><span className="font-semibold">Sessão:</span> {structuredAnalysis.prazos.data_sessao ?? "Não localizada"}</p>
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">4. Classificação</p>
                  <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                    <p><span className="font-semibold">Exclusivo ME/EPP:</span> {structuredAnalysis.classificacao.exclusivo_me_epp ?? "Não localizado"}</p>
                    <p><span className="font-semibold">Dividido em itens/lotes:</span> {structuredAnalysis.classificacao.dividido_itens ?? "Não localizado"}</p>
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">5. Pontos críticos</p>
                  <div className="mt-2">{renderList(structuredAnalysis.analise.pontos_criticos)}</div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">6. Pontos favoráveis</p>
                  <div className="mt-2">{renderList(structuredAnalysis.analise.pontos_favoraveis)}</div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">7. Lacunas</p>
                  <div className="mt-2">{renderList(structuredAnalysis.analise.lacunas)}</div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">8. Decisão final</p>
                  <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">{structuredAnalysis.decisao.decision}</p>
                  <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">{structuredAnalysis.decisao.summary}</p>
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2">
                  <ListChecks className="h-4 w-4" />
                  Fatores-chave (top 5)
                </p>
                <div className="mt-2">
                  {renderList(finalDecision?.favorPoints ?? aiInsight?.evidenceHighlights)}
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  Riscos críticos
                </p>
                <div className="mt-2">
                  {renderList(finalDecision?.attentionPoints ?? aiInsight?.criticalAlerts)}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-white p-4">
              <p className="panel-label flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />Conclusão final</p>
              <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">
                {aiInsight?.finalConclusion ??
                  finalDecision?.summary ??
                  aiInsight?.riskOutlook ??
                  "Sem conclusão consolidada nesta rodada."}
              </p>
            </div>

            <details className="rounded-2xl border border-border bg-white p-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-[#0B0F1A] flex items-center gap-2">
                <ListChecks className="h-4 w-4" /> Detalhes avançados
              </summary>
              <div className="mt-3 grid gap-3 border-t border-border pt-3 lg:grid-cols-2">
                <div className="rounded-xl border border-border bg-white p-3">
                  <p className="panel-label">Informações gerais</p>
                  <div className="mt-2 grid gap-1 text-sm text-[#0B0F1A]">
                    <p><span className="font-semibold">Objeto:</span> {finalDecision?.basicInfo.objeto ?? aiInsight?.generalInfo?.objeto ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Órgão:</span> {finalDecision?.basicInfo.orgao ?? aiInsight?.generalInfo?.orgao ?? analysis.agency}</p>
                    <p><span className="font-semibold">Modalidade:</span> {aiInsight?.generalInfo?.modalidade ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Data:</span> {finalDecision?.basicInfo.dataSessao ?? aiInsight?.generalInfo?.data ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Valor estimado:</span> {finalDecision?.basicInfo.valorEstimado ?? aiInsight?.generalInfo?.valorEstimado ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-white p-3">
                  <p className="panel-label">Detalhes comerciais</p>
                  <div className="mt-2">
                    <ScoreBreakdown breakdown={aiInsight?.scoreBreakdown} />
                  </div>
                </div>
                {extractedSignals ? (
                  <div className="rounded-xl border border-border bg-white p-3 lg:col-span-2">
                    <p className="panel-label">Pontos encontrados</p>
                    <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A] sm:grid-cols-3">
                      <p>
                        <span className="font-semibold">Complexidade técnica:</span>{" "}
                        {extractedSignals.technicalComplexity}
                      </p>
                      <p>
                        <span className="font-semibold">Margem estimada:</span>{" "}
                        {extractedSignals.estimatedMargin}
                      </p>
                      <p>
                        <span className="font-semibold">Competição estimada:</span>{" "}
                        {extractedSignals.estimatedCompetition}
                      </p>
                    </div>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div>
                        <p className="panel-label">Requisitos e prazos críticos</p>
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
                {objectDiagnostics ? (
                  <div className="rounded-xl border border-border bg-white p-3">
                    <p className="panel-label">Legibilidade do objeto</p>
                    <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                      <p>
                        <span className="font-semibold">Nível:</span>{" "}
                        {objectDiagnostics.readabilityLevel}
                      </p>
                      <p>
                        <span className="font-semibold">Clareza:</span>{" "}
                        {humanScoreTone(objectDiagnostics.clarityScore, 100)}
                      </p>
                      <p className="leading-6 text-[#334155]">{objectDiagnostics.summary}</p>
                    </div>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div>
                        <p className="panel-label">Pontos fortes</p>
                        <div className="mt-2">{renderList(objectDiagnostics.strengths)}</div>
                      </div>
                      <div>
                        <p className="panel-label">Riscos do objeto</p>
                        <div className="mt-2">{renderList(objectDiagnostics.risks)}</div>
                      </div>
                    </div>
                  </div>
                ) : null}
                {sectionAnalyses.length > 0 ? (
                  <div className="rounded-xl border border-border bg-white p-3 lg:col-span-2">
                    <p className="panel-label">Leitura por seções</p>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      {sectionAnalyses.map((section) => (
                        <div
                          key={`${section.section}-${section.summary}`}
                          className="rounded-xl border border-border bg-white p-3"
                        >
                          <p className="text-sm font-semibold text-[#0B0F1A]">{section.section}</p>
                          <p className="mt-2 text-sm leading-6 text-[#334155]">
                            {section.summary}
                          </p>
                          <div className="mt-2">{renderList(section.evidence)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </details>

            <details className="rounded-2xl border border-border bg-white p-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-[#0B0F1A] flex items-center gap-2">
                <FileText className="h-4 w-4" /> Ver relatório completo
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

