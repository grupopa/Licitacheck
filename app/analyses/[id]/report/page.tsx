import Link from "next/link";
import { AlertTriangle, ArrowLeft, CheckCircle2, FileText, ListChecks } from "lucide-react";
import { notFound, redirect } from "next/navigation";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { DownloadAiLabReportButton } from "@/components/analyses/download-ai-lab-report-button";
import {
  AiLabNarrativeReport,
  hasAiLabNarrativeReport
} from "@/components/report/ai-lab-narrative-report";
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

type AppealDecision = "RECURSO_VIAVEL" | "RECURSO_IMPROVAVEL" | "CONSULTAR_ADVOGADO" | string;

type AppealAnalysisSnapshot = {
  decision: AppealDecision;
  confidence: number;
  resumo: string;
  minutaRecurso?: string | null;
  prazoRecurso?: string | null;
  irregularidades: string[];
  fundamentosJuridicos?: string[];
  recomendacoes?: string[];
  checklistHabilitacao?: Array<{
    documentoExigido: string;
    status: string;
    arquivoEncontrado?: string | null;
    observacao?: string | null;
  }>;
  validadeCertidoes?: Array<{
    nome: string;
    arquivo?: string | null;
    dataValidade?: string | null;
    status: string;
    diasRestantes?: number | null;
    observacao?: string | null;
  }>;
  conformidadeProposta?: Array<{
    item: string;
    especificacaoEdital: string;
    especificacaoProposta: string;
    status: string;
    divergencia?: string | null;
  }>;
  generatedAt: string;
};

function getAppealDecisionLabel(decision: AppealDecision) {
  if (decision === "RECURSO_VIAVEL") return "Recurso viável";
  if (decision === "RECURSO_IMPROVAVEL") return "Recurso improvável";
  if (decision === "CONSULTAR_ADVOGADO") return "Consultar advogado";
  if (decision === "RECORRER") return "Recurso viável";
  if (decision === "NAO_RECORRER") return "Recurso improvável";
  return "Análise concluída";
}

function getAppealDecisionTone(decision: AppealDecision) {
  if (decision === "RECURSO_VIAVEL" || decision === "RECORRER") {
    return "border-[#BBF7D0] bg-[#F0FDF4]";
  }

  if (decision === "RECURSO_IMPROVAVEL" || decision === "NAO_RECORRER") {
    return "border-[#E5E7EB] bg-white";
  }

  return "border-[#FDE68A] bg-[#FFFBEB]";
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

export default async function ReportPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const analysis = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (analysis === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!analysis) {
    notFound();
  }

  if (analysis.kind === "OPPORTUNITY_SCOUT") {
    redirect(`/opportunities/${analysis.id}/report`);
  }

  const latestReport = analysis.generatedReports[0];
  const aiInsight = latestReport?.contentSnapshot
    ? readAiInsightFromSnapshot(latestReport.contentSnapshot)
    : null;
  const extractedSignals = aiInsight?.extractedSignals;
  const finalDecision = aiInsight?.finalDecision;
  const structuredAnalysis = aiInsight?.structuredAnalysis;

  const fullReport = aiInsight?.fullReport?.trim() ?? "";
  const hasAiLabNarrative = hasAiLabNarrativeReport(aiInsight, fullReport);
  const canDownloadAiLabPdf =
    Boolean(aiInsight?.aiLabPdfAvailable) ||
    Boolean(aiInsight?.aiLabAnalysisRunId) ||
    Boolean(aiInsight?.aiLabProfessionalReport);
  const reportReady = fullReport.length > 0 || Boolean(finalDecision?.summary) || hasAiLabNarrative;

  // Lê análise de recurso do AI Lab (salva em contentSnapshot.appealAnalysis)
  const appealAnalysis = latestReport?.contentSnapshot
    ? ((latestReport.contentSnapshot as Record<string, unknown>)?.appealAnalysis as AppealAnalysisSnapshot | null)
    : null;

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Relatório</p>
            <h1 className="mt-1 text-2xl font-semibold text-[#0B0F1A]">
              Relatório estratégico de licitação
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Visão curta, objetiva e pronta para decisão.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/analyses/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Link>
            </Button>
            <GenerateAiReportButton
              analysisId={analysis.id}
              idleLabel={hasAiLabNarrative ? "Atualizar AI Lab" : "Gerar com AI Lab"}
              pendingLabel="Analisando edital..."
              variant="outline"
              className="border-border"
              errorClassName="max-w-[220px]"
            />
            {canDownloadAiLabPdf ? (
              <DownloadAiLabReportButton
                analysisId={analysis.id}
                variant="outline"
                className="border-border"
                errorClassName="max-w-[220px]"
              />
            ) : null}
            <ReportPrintToolbar />
          </div>
        </div>
      </section>

      <section className="surface rounded-[24px] border border-border/70 p-4 sm:p-6 print:border-none print:bg-white print:p-0">
        {!reportReady ? (
          <div className="min-h-[360px] rounded-[16px] border border-dashed border-border bg-white/70 p-6">
            <h2 className="text-lg font-semibold text-[#0B0F1A]">Nenhuma análise gerada</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Clique em <span className="font-semibold">Reprocessar análise</span> na tela da análise para atualizar a leitura.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {aiInsight && hasAiLabNarrative ? (
              <AiLabNarrativeReport aiInsight={aiInsight} fullReport={fullReport} />
            ) : null}

            {!hasAiLabNarrative ? (
              <>
            <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-[#F8FAFC] p-5">
              <p className="panel-label">Decisão executiva</p>
              <h2 className="mt-1 text-xl font-semibold text-[#0B0F1A]">
                {finalDecision?.decision ?? aiInsight?.executiveHeadline ?? "Relatório"}
              </h2>
              <p className="mt-2 text-sm leading-7 text-[#334155]">
                {finalDecision?.summary ??
                  aiInsight?.executiveSummary ??
                  "Sem resumo consolidado nesta rodada."}
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Decisão</p>
                <span
                  className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
                    finalDecision?.decision === "PARTICIPAR"
                      ? "border-[#86EFAC] bg-[#ECFDF3] text-[#166534]"
                      : finalDecision?.decision === "ANALISAR"
                        ? "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
                        : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                  }`}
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
                  {finalDecision?.decision === "PARTICIPAR"
                    ? "Cenário favorável"
                    : finalDecision?.decision === "ANALISAR"
                      ? "Analisar com cautela"
                      : "Não priorizar sem revisão"}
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
                  <p className="mt-2 text-sm text-[#0B0F1A]">Exclusivo ME/EPP: {structuredAnalysis.classificacao.exclusivo_me_epp ?? "Não localizado"}</p>
                  <p className="mt-1 text-sm text-[#0B0F1A]">Itens/lotes: {structuredAnalysis.classificacao.dividido_itens ?? "Não localizado"}</p>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4"><p className="panel-label">5. Pontos críticos</p><div className="mt-2">{renderList(structuredAnalysis.analise.pontos_criticos)}</div></div>
                <div className="rounded-2xl border border-border bg-white p-4"><p className="panel-label">6. Pontos favoráveis</p><div className="mt-2">{renderList(structuredAnalysis.analise.pontos_favoraveis)}</div></div>
                <div className="rounded-2xl border border-border bg-white p-4"><p className="panel-label">7. Lacunas</p><div className="mt-2">{renderList(structuredAnalysis.analise.lacunas)}</div></div>
                <div className="rounded-2xl border border-border bg-white p-4"><p className="panel-label">8. Decisão final</p><p className="mt-2 text-sm font-semibold text-[#0B0F1A]">{structuredAnalysis.decisao.decision}</p><p className="mt-2 text-sm leading-7 text-[#0B0F1A]">{structuredAnalysis.decisao.summary}</p></div>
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
              </>
            ) : null}
          </div>
        )}

        {/* Análise de Recurso Administrativo (AI Lab) */}
        {appealAnalysis && (
          <div className="mt-6 space-y-4 border-t border-border pt-6">
            <div className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-[#2563EB]" />
              <h2 className="text-lg font-semibold text-[#0B0F1A]">Análise de Recurso Administrativo</h2>
            </div>

            {/* Decisão */}
            <div
              className={`rounded-2xl border p-4 ${getAppealDecisionTone(appealAnalysis.decision)}`}
            >
              <div className="flex items-start gap-3">
                {appealAnalysis.decision === "RECURSO_VIAVEL" || appealAnalysis.decision === "RECORRER" ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#166534]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 text-[#92400E]" />
                )}
                <div>
                  <p className="font-semibold text-[#0B0F1A]">{getAppealDecisionLabel(appealAnalysis.decision)}</p>
                  <p className="mt-1 text-sm leading-6 text-[#334155]">{appealAnalysis.resumo}</p>
                  <p className="mt-2 text-xs font-semibold text-[#475467]">
                    Confiança: {Math.round(appealAnalysis.confidence * 100)}%
                  </p>
                  {appealAnalysis.prazoRecurso && (
                    <p className="mt-2 text-xs font-semibold text-[#475467]">
                      Prazo: {appealAnalysis.prazoRecurso}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Irregularidades */}
            {appealAnalysis.irregularidades.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-[#0B0F1A]">
                  Irregularidades encontradas ({appealAnalysis.irregularidades.length})
                </p>
                <div className="space-y-2">
                  {appealAnalysis.irregularidades.map((irr, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#0B0F1A]">Ponto de recurso #{i + 1}</p>
                        <span className="shrink-0 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                          AI Lab
                        </span>
                      </div>
                      <p className="mt-1 text-sm leading-6 text-[#475467]">{irr}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {appealAnalysis.checklistHabilitacao?.length ? (
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="text-sm font-semibold text-[#0B0F1A]">Checklist de habilitação</p>
                <div className="mt-3 space-y-2">
                  {appealAnalysis.checklistHabilitacao.slice(0, 8).map((item, index) => (
                    <p key={`${item.documentoExigido}-${index}`} className="text-sm leading-6 text-[#475467]">
                      <span className="font-semibold text-[#0B0F1A]">{item.documentoExigido}:</span>{" "}
                      {item.status}
                      {item.arquivoEncontrado ? ` — ${item.arquivoEncontrado}` : ""}
                      {item.observacao ? ` — ${item.observacao}` : ""}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}

            {appealAnalysis.validadeCertidoes?.length ? (
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="text-sm font-semibold text-[#0B0F1A]">Validade das certidões</p>
                <div className="mt-3 space-y-2">
                  {appealAnalysis.validadeCertidoes.slice(0, 8).map((item, index) => (
                    <p key={`${item.nome}-${index}`} className="text-sm leading-6 text-[#475467]">
                      <span className="font-semibold text-[#0B0F1A]">{item.nome}:</span>{" "}
                      {item.status}
                      {item.dataValidade ? ` — validade ${item.dataValidade}` : ""}
                      {typeof item.diasRestantes === "number" ? ` — ${item.diasRestantes} dia(s)` : ""}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}

            {appealAnalysis.fundamentosJuridicos?.length ? (
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="text-sm font-semibold text-[#0B0F1A]">Fundamentos jurídicos</p>
                <div className="mt-3">{renderList(appealAnalysis.fundamentosJuridicos)}</div>
              </div>
            ) : null}

            {/* Minuta de Recurso */}
            {appealAnalysis.minutaRecurso && (
              <details className="rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4">
                <summary className="cursor-pointer list-none text-sm font-semibold text-[#1D4ED8] flex items-center gap-2">
                  <FileText className="h-4 w-4" /> Ver minuta de recurso
                </summary>
                <div className="mt-3 whitespace-pre-wrap border-t border-[#BFDBFE] pt-3 text-sm leading-7 text-[#0B0F1A]">
                  {appealAnalysis.minutaRecurso}
                </div>
              </details>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

