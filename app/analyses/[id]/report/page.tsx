import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ReportPrintToolbar } from "@/components/report/report-print-toolbar";
import {
  ReportViewportShell,
  type ReportMatrixStats
} from "@/components/report/report-viewport-shell";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { SourceModeBadge } from "@/components/shared/source-mode-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { APP_NAME, REQUIREMENT_CATEGORY_LABELS } from "@/lib/constants";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { getPublicSourceConfig } from "@/lib/public-source";
import { readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import { buildReportSnapshot } from "@/server/services/report-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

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

  const snapshot = buildReportSnapshot(analysis);
  const latestReport = analysis.generatedReports[0];
  const aiInsight = latestReport?.contentSnapshot
    ? readAiInsightFromSnapshot(latestReport.contentSnapshot)
    : null;
  const generatedAt = latestReport?.generatedAt ?? new Date();
  const executiveTitle = aiInsight?.executiveHeadline ?? "Leitura consolidada do caso";
  const executiveSummary = aiInsight?.executiveSummary ?? latestReport?.summary ?? snapshot.summary;
  const executiveParagraphs = splitExecutiveSummary(executiveSummary);
  const documentMap = new Map(
    analysis.uploadedDocuments.map((document) => [document.id, document.originalName])
  );
  const criticalRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "NON_COMPLIANT"
  ).length;
  const manualReviewCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "MANUAL_REVIEW"
  ).length;
  const matrixStats = buildMatrixStats(analysis.extractedRequirements, documentMap);
  const sourceReferences = Array.isArray(analysis.sourceReferences)
    ? analysis.sourceReferences
        .filter(
          (entry): entry is { label: string; url: string } =>
            Boolean(
              entry &&
                typeof entry === "object" &&
                typeof (entry as { label?: unknown }).label === "string" &&
                typeof (entry as { url?: unknown }).url === "string"
            )
        )
        .map((entry) => ({
          label: entry.label,
          url: normalizeSafeExternalUrl(entry.url)
        }))
        .filter(
          (entry): entry is { label: string; url: string } =>
            Boolean(entry.label.trim() && entry.url)
        )
    : [];
  const documentalRiskItems = [
    ...snapshot.missingDocuments.map((item) => `Documento possivelmente ausente: ${item}`),
    ...snapshot.expiredItems.map(
      (item) => `Validade ou janela temporal com alerta: ${item}`
    ),
    ...snapshot.manualReviewItems.map(
      (item) => `Item que requer revisão manual: ${item}`
    )
  ].slice(0, 8);
  const beginnerDecision = mapBeginnerDecision(aiInsight?.decisionSuggested ?? null);
  const beginnerDifficulty = mapBeginnerDifficulty(aiInsight?.difficultyLevel ?? null);
  const beginnerActionNow =
    aiInsight?.recommendedAction ??
    "Comece pela conferencia dos itens nao conformes e documentos com risco de validade.";
  const beginnerRisks = buildBeginnerRiskItems({
    aiFindings: aiInsight?.criticalFindings ?? [],
    snapshotFindings: snapshot.criticalFindings,
    documentalRiskItems
  });
  const beginnerSteps = buildBeginnerStepItems({
    aiNextSteps: aiInsight?.nextSteps ?? [],
    missingDocuments: snapshot.missingDocuments,
    manualReviewItems: snapshot.manualReviewItems
  });
  const beginnerSummary = buildBeginnerSummary({
    decision: beginnerDecision,
    difficulty: beginnerDifficulty,
    actionNow: beginnerActionNow
  });

  return (
    <ReportViewportShell
      className="mx-auto w-full max-w-[1180px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6"
      matrixStats={matrixStats}
    >
      <section className="workspace-intro print:hidden">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Relatório do caso</p>
            <h1 className="mt-2 text-2xl font-semibold md:text-[32px]">
              Versão para impressão e compartilhamento
            </h1>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">
              Use esta visualização para revisar o caso com menos ruído, compartilhar internamente
              e salvar em PDF com uma estrutura mais limpa.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href={`/analyses/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar para o caso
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
                Relatório de análise de licitação
              </h1>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                Documento consolidado para revisão técnica interna, com foco em sinais públicos,
                aderência documental preliminar e pontos que podem justificar aprofundamento
                administrativo.
              </p>
            </div>

            <div className="report-subcard min-w-0 md:min-w-[290px]">
              <MetaLine label="Gerado em" value={formatDateTime(generatedAt)} />
              <MetaLine label="Caso" value={analysis.caseName} />
              <MetaLine
                label="Competidor"
                value={formatCompanyIdentifier(analysis.competitorCnpj)}
              />
            </div>
          </div>

          <div className="mt-6 grid items-start gap-4 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="report-subcard">
              <p className="panel-label">Identificação do caso</p>
              <h2 className="mt-3 text-2xl font-semibold text-slate-950">{analysis.caseName}</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <KeyValue label="Órgão" value={analysis.agency} />
                <KeyValue label="Edital" value={analysis.editalNumber} />
                <KeyValue label="Sessão" value={formatDateTime(analysis.sessionDate)} />
                <KeyValue
                  label="Empresa"
                  value={analysis.companyCheck?.companyName ?? "Não localizada"}
                />
              </div>
              <p className="mt-4 text-sm leading-6 text-slate-600">
                {analysis.companyCheck?.riskSummary ??
                  "Sem síntese empresarial adicional disponível para este competidor."}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <MetricTile label="Status do caso" valueNode={<StatusBadge status={analysis.status} />} />
              <MetricTile label="Risco geral" valueNode={<StatusBadge status={analysis.overallRisk} />} />
              <MetricTile
                label="Não conformes"
                value={String(snapshot.statusCounts.NON_COMPLIANT)}
              />
              <MetricTile
                label="Revisão manual"
                value={String(snapshot.statusCounts.MANUAL_REVIEW)}
              />
              <MetricTile
                label="Documentos analisados"
                value={String(analysis.uploadedDocuments.length)}
              />
              <MetricTile
                label="Alertas públicos"
                value={String(snapshot.criticalFindings.length)}
              />
            </div>
          </div>
        </header>

        <section className="mt-6">
          <ReportSection eyebrow="Leitura rapida" title="Comece por aqui (modo iniciante)">
            <p className="text-sm leading-7 text-slate-700">{beginnerSummary}</p>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <InfoCallout label="Decisao sugerida" value={beginnerDecision} />
              <InfoCallout label="Dificuldade geral" value={beginnerDifficulty} />
              <InfoCallout label="O que fazer agora" value={beginnerActionNow} />
            </div>
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <SubsectionList title="Riscos principais (agora)" items={beginnerRisks} />
              <SubsectionList title="Passo a passo inicial" items={beginnerSteps} />
            </div>
          </ReportSection>
        </section>

        <section className="mt-6 grid items-start gap-6 lg:grid-cols-[1.08fr_0.92fr]">
          <ReportSection eyebrow="Resumo executivo" title={executiveTitle}>
            <div className="space-y-4">
              {executiveParagraphs.map((paragraph) => (
                <p key={paragraph} className="text-sm leading-7 text-slate-700">
                  {paragraph}
                </p>
              ))}
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <InfoCallout
                label="Leitura de risco"
                value={
                  aiInsight?.riskOutlook ??
                  "Há sinais preliminares que devem ser confirmados em revisão técnica antes de qualquer conclusão."
                }
              />
              <InfoCallout
                label="Encaminhamento sugerido"
                value={
                  aiInsight?.recommendedAction ??
                  "Priorize a conferência dos itens não conformes e dos documentos com validade ou aderência incertas."
                }
              />
            </div>

            {aiInsight?.evidenceHighlights?.length ? (
              <div className="mt-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Sinais que sustentam a síntese
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {aiInsight.evidenceHighlights.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-border/70 bg-secondary/35 px-3 py-1.5 text-xs text-slate-700"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </ReportSection>

          <ReportSection eyebrow="Sumário crítico" title="Indicadores prioritários">
            <div className="grid gap-3 sm:grid-cols-3">
              <FindingBox
                label="Itens críticos"
                value={String(criticalRequirementCount)}
                description="Requisitos com aparente não conformidade documental."
              />
              <FindingBox
                label="Revisão manual"
                value={String(manualReviewCount)}
                description="Itens que ainda dependem de conferência humana."
              />
              <FindingBox
                label="Fontes públicas"
                value={String(snapshot.criticalFindings.length)}
                description="Achados relevantes nas consultas oficiais e assistidas."
              />
            </div>

            <div className="mt-5 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Principais pontos de atenção
              </p>
              <BulletList
                items={
                  snapshot.criticalFindings.length > 0
                    ? snapshot.criticalFindings
                    : [
                        "Nenhum achado crítico adicional foi identificado nas fontes públicas consultadas."
                      ]
                }
              />
            </div>
          </ReportSection>
        </section>

        <section className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
          <ReportSection eyebrow="Revisão documental" title="Pendências e revisão manual">
            <SubsectionList
              title="Pendências documentais"
              items={
                documentalRiskItems.length > 0
                  ? documentalRiskItems
                  : ["Nenhuma pendência automática relevante foi destacada neste momento."]
              }
            />

            <div className="mt-5">
              <SubsectionList
                title="Focos de revisão manual"
                items={
                  aiInsight?.manualReviewFocus?.length
                    ? aiInsight.manualReviewFocus
                    : snapshot.manualReviewItems.length > 0
                      ? snapshot.manualReviewItems
                      : ["Nenhum foco adicional de revisão manual foi destacado."]
                }
              />
            </div>
          </ReportSection>

          <ReportSection eyebrow="Fontes consultadas" title="Leitura pública consolidada">
            <div className="space-y-3">
              {sourceReferences.map((reference) => (
                <a
                  key={`${reference.label}:${reference.url}`}
                  href={reference.url}
                  target="_blank"
                  rel="noreferrer"
                  className="report-source-card block hover:border-primary/30"
                >
                  <p className="text-sm font-semibold text-slate-950">{reference.label}</p>
                  <p className="mt-2 break-words text-xs leading-6 text-muted-foreground">
                    {reference.url}
                  </p>
                </a>
              ))}
              {analysis.publicSourceChecks.map((check) => (
                <SourceReportCard key={check.id} check={check} />
              ))}
            </div>
          </ReportSection>
        </section>

        {aiInsight ? (
          <section className="mt-6">
            <ReportSection eyebrow="Apoio assistido" title="Linhas de aprofundamento sugeridas">
              <div className="grid items-start gap-4 lg:grid-cols-[1fr_1fr]">
                <SubsectionList
                  title="Achados prioritários"
                  items={
                    aiInsight.criticalFindings.length > 0
                      ? aiInsight.criticalFindings
                      : ["Nenhum achado adicional foi destacado pela IA."]
                  }
                />
                <SubsectionList
                  title="Possíveis fundamentos administrativos"
                  items={
                    aiInsight.appealSupportPoints.length > 0
                      ? aiInsight.appealSupportPoints
                      : ["Nenhuma linha adicional de aprofundamento foi resumida."]
                  }
                />
                <SubsectionList
                  title="Próximos passos"
                  items={
                    aiInsight.nextSteps.length > 0
                      ? aiInsight.nextSteps
                      : ["Nenhuma ação complementar foi sugerida."]
                  }
                />
                <SubsectionList title="Nota de cautela" items={[aiInsight.cautionNote]} />
              </div>
              {aiInsight.sectionAnalyses?.length ? (
                <SectionAnalysesGrid items={aiInsight.sectionAnalyses} />
              ) : null}
              {aiInsight.fullReport ? (
                <details className="mt-5 report-subcard">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-900">
                    Ver relatorio tecnico completo
                  </summary>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                      Relatorio executivo completo
                    </p>
                    {aiInsight.decisionSuggested ? (
                      <span className="rounded-full border border-border/70 bg-secondary/35 px-3 py-1 text-xs text-slate-700">
                        Decisao sugerida: {aiInsight.decisionSuggested}
                      </span>
                    ) : null}
                    {aiInsight.difficultyLevel ? (
                      <span className="rounded-full border border-border/70 bg-secondary/35 px-3 py-1 text-xs text-slate-700">
                        Dificuldade: {aiInsight.difficultyLevel}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-4 space-y-3 text-sm leading-7 text-slate-700">
                    {splitFullReport(aiInsight.fullReport).map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                </details>
              ) : null}
            </ReportSection>
          </section>
        ) : null}

        <section className="mt-6 print-page-break">
          <ReportSection eyebrow="Matriz" title="Matriz de requisitos e conformidade">
            <div className="report-matrix-scroll rounded-[24px] border border-border/70 bg-white">
              <table className="report-matrix-table print-table-compact w-full text-sm">
                <colgroup>
                  <col style={{ width: "var(--report-col-category, 16%)" }} />
                  <col style={{ width: "var(--report-col-requirement, 22%)" }} />
                  <col style={{ width: "var(--report-col-status, 12%)" }} />
                  <col style={{ width: "var(--report-col-documents, 18%)" }} />
                  <col style={{ width: "var(--report-col-analysis, 32%)" }} />
                </colgroup>
                <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-4">Categoria</th>
                    <th className="px-4 py-4">Requisito</th>
                    <th className="px-4 py-4">Status</th>
                    <th className="px-4 py-4">Documentos</th>
                    <th className="px-4 py-4">Síntese analítica</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.extractedRequirements.map((requirement) => {
                    const matchedDocumentIds = Array.isArray(
                      requirement.requirementMatch?.matchedDocumentIds
                    )
                      ? (requirement.requirementMatch?.matchedDocumentIds as string[])
                      : [];
                    const warnings = Array.isArray(requirement.requirementMatch?.warnings)
                      ? (requirement.requirementMatch?.warnings as string[])
                      : [];

                    return (
                      <tr key={requirement.id} className="border-t border-border/70 align-top">
                        <td className="px-4 py-4 text-slate-700">
                          <div className="font-medium">
                            {REQUIREMENT_CATEGORY_LABELS[requirement.category]}
                          </div>
                          <div className="mt-2 text-xs text-muted-foreground">
                            {requirement.sourceSection
                              ? `Seção ${requirement.sourceSection}`
                              : "Extração heurística"}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="font-semibold text-slate-900">{requirement.title}</div>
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
                                <div key={documentId} className="leading-6">
                                  {documentMap.get(documentId) ?? documentId}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">
                              Nenhum documento relacionado
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <div className="break-words text-sm leading-6 text-slate-700">
                            {requirement.requirementMatch?.explanation ??
                              "Comparação ainda não executada."}
                          </div>
                          {warnings.length > 0 ? (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {warnings.map((warning) => (
                                <span
                                  key={warning}
                                  className="rounded-full border border-border/70 bg-slate-50 px-3 py-1 text-xs text-slate-600"
                                >
                                  {translateWarning(warning)}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </ReportSection>
        </section>

        <footer className="print-section mt-6 rounded-[24px] border border-border/80 bg-slate-50/90 px-6 py-5 text-sm leading-7 text-slate-700 print:rounded-none print:border-x-0 print:border-b-0 print:bg-white print:px-0 print:py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            Observação metodológica
          </p>
          <p className="mt-3">
            Este relatório foi estruturado com regras determinísticas e linguagem conservadora.
            Quando habilitada, a IA local atua apenas como camada assistiva de síntese e
            priorização, sem substituir a revisão técnica e jurídica do caso.
          </p>
        </footer>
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

function FindingBox({
  label,
  value,
  description
}: {
  label: string;
  value: string;
  description: string;
}) {
  return (
    <div className="report-stat-card">
      <div className="flex items-end justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          {label}
        </p>
        <p className="text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-700">{description}</p>
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2 text-sm text-slate-700">
      {items.map((item) => (
        <li key={item} className="rounded-[18px] bg-secondary/35 px-4 py-3 leading-6">
          {item}
        </li>
      ))}
    </ul>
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

function SectionAnalysesGrid({
  items
}: {
  items: Array<{
    section: string;
    confidence: number;
    summary: string;
    evidence: string[];
  }>;
}) {
  return (
    <div className="mt-5 grid gap-3 lg:grid-cols-2">
      {items.map((item) => (
        <div key={`${item.section}-${item.summary}`} className="report-subcard">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-slate-950">{item.section}</p>
            <span className="rounded-full border border-border/70 bg-white px-2.5 py-1 text-xs text-slate-700">
              Conf. {Math.round(item.confidence * 100)}%
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-700">{item.summary}</p>
          {item.evidence.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {item.evidence.slice(0, 4).map((evidence) => (
                <span
                  key={`${item.section}-${evidence}`}
                  className="rounded-full border border-border/70 bg-white px-2.5 py-1 text-[11px] text-slate-600"
                >
                  {evidence}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function mapBeginnerDecision(value: string | null | undefined) {
  if (!value) {
    return "Revisar antes de decidir";
  }

  if (value.includes("NAO_PARTICIPAR") || value.includes("NAO PARTICIPAR")) {
    return "Nao participar";
  }

  if (value.includes("PEDIR_ESCLARECIMENTO")) {
    return "Pedir esclarecimento antes";
  }

  if (value.includes("SANAR_PENDENCIAS") || value.includes("SANAR PENDENCIAS")) {
    return "Participar apos sanar pendencias";
  }

  if (value.includes("RESSALVAS")) {
    return "Participar com ressalvas";
  }

  return "Participar";
}

function mapBeginnerDifficulty(value: string | null | undefined) {
  if (value === "BAIXO") {
    return "Baixa";
  }

  if (value === "ALTO") {
    return "Alta";
  }

  return "Media";
}

function buildBeginnerRiskItems(input: {
  aiFindings: string[];
  snapshotFindings: string[];
  documentalRiskItems: string[];
}) {
  const merged = [...input.aiFindings, ...input.snapshotFindings, ...input.documentalRiskItems]
    .map((item) => item.trim())
    .filter(Boolean);

  if (merged.length === 0) {
    return [
      "Nao houve alerta automatico critico, mas mantenha revisao humana.",
      "Valide todos os prazos oficiais no edital.",
      "Confirme se os documentos exigidos estao atualizados."
    ];
  }

  return [...new Set(merged)].slice(0, 4);
}

function buildBeginnerStepItems(input: {
  aiNextSteps: string[];
  missingDocuments: string[];
  manualReviewItems: string[];
}) {
  const steps = [
    ...input.aiNextSteps,
    ...input.missingDocuments.map((item) => `Resolver documento pendente: ${item}`),
    ...input.manualReviewItems.map((item) => `Revisar manualmente: ${item}`)
  ]
    .map((item) => item.trim())
    .filter(Boolean);

  if (steps.length === 0) {
    return [
      "Ler resumo executivo e objeto da licitacao.",
      "Conferir checklist documental obrigatorio.",
      "Resolver pendencias antes de decidir participacao.",
      "Validar tudo no edital oficial."
    ];
  }

  return [...new Set(steps)].slice(0, 5);
}

function buildBeginnerSummary(input: {
  decision: string;
  difficulty: string;
  actionNow: string;
}) {
  return `Leitura guiada para iniciantes: a recomendacao atual e "${input.decision}", com dificuldade "${input.difficulty}". Foque primeiro em: ${input.actionNow}`;
}

function translateWarning(warning: string) {
  const translations: Record<string, string> = {
    "Missing required document.": "Documento exigido não localizado.",
    "Requirement found in edital but no matching document uploaded.":
      "Requisito identificado no edital sem documento correspondente enviado.",
    "Possible expired document relative to session date.":
      "Há indício de validade expirada ou janela temporal incompatível com a sessão.",
    "Low confidence classification.": "Identificação automática com confiança reduzida.",
    "Weak technical proof indicators detected.":
      "Há sinais de fragilidade na prova técnica apresentada.",
    "Unreadable file.": "Arquivo com legibilidade insuficiente para validação automática.",
    "Requirement-specific content was not found in document text.":
      "O conteúdo específico exigido não foi confirmado no texto extraído."
  };

  return translations[warning] ?? warning;
}

function splitExecutiveSummary(summary: string) {
  const normalized = summary
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (normalized.length > 1) {
    return normalized;
  }

  const sentences = summary.match(/[^.!?]+[.!?]+/g)?.map((item) => item.trim()) ?? [];

  if (sentences.length >= 4) {
    const pivot = Math.ceil(sentences.length / 2);

    return [
      sentences.slice(0, pivot).join(" ").trim(),
      sentences.slice(pivot).join(" ").trim()
    ].filter(Boolean);
  }

  return [summary.trim()];
}

function splitFullReport(fullReport: string) {
  return fullReport
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildMatrixStats(
  requirements: NonNullable<Awaited<ReturnType<typeof getAnalysisDetail>>>["extractedRequirements"],
  documentMap: Map<string, string>
): ReportMatrixStats {
  if (requirements.length === 0) {
    return {
      rowCount: 0,
      averageRequirementLength: 0,
      maxRequirementLength: 0,
      averageDocumentLength: 0,
      maxDocumentLength: 0,
      averageAnalysisLength: 0,
      maxAnalysisLength: 0,
      averageWarningCount: 0
    };
  }

  let totalRequirementLength = 0;
  let maxRequirementLength = 0;
  let totalDocumentLength = 0;
  let maxDocumentLength = 0;
  let totalAnalysisLength = 0;
  let maxAnalysisLength = 0;
  let totalWarningCount = 0;

  for (const requirement of requirements) {
    const requirementLength = `${requirement.title} ${requirement.description}`.trim().length;
    totalRequirementLength += requirementLength;
    maxRequirementLength = Math.max(maxRequirementLength, requirementLength);

    const matchedDocumentIds = Array.isArray(requirement.requirementMatch?.matchedDocumentIds)
      ? (requirement.requirementMatch?.matchedDocumentIds as string[])
      : [];
    const documentLength =
      matchedDocumentIds.length > 0
        ? matchedDocumentIds
            .map((documentId) => documentMap.get(documentId) ?? documentId)
            .join(" ")
            .length
        : "Nenhum documento relacionado".length;
    totalDocumentLength += documentLength;
    maxDocumentLength = Math.max(maxDocumentLength, documentLength);

    const warnings = Array.isArray(requirement.requirementMatch?.warnings)
      ? (requirement.requirementMatch?.warnings as string[])
      : [];
    const analysisLength =
      `${requirement.requirementMatch?.explanation ?? ""} ${warnings.join(" ")}`.trim().length;
    totalAnalysisLength += analysisLength;
    maxAnalysisLength = Math.max(maxAnalysisLength, analysisLength);
    totalWarningCount += warnings.length;
  }

  return {
    rowCount: requirements.length,
    averageRequirementLength: totalRequirementLength / requirements.length,
    maxRequirementLength,
    averageDocumentLength: totalDocumentLength / requirements.length,
    maxDocumentLength,
    averageAnalysisLength: totalAnalysisLength / requirements.length,
    maxAnalysisLength,
    averageWarningCount: totalWarningCount / requirements.length
  };
}

function SourceReportCard({
  check
}: {
  check: NonNullable<Awaited<ReturnType<typeof getAnalysisDetail>>>["publicSourceChecks"][number];
}) {
  const sourceConfig = getPublicSourceConfig(check.source);
  const findings = Array.isArray(check.findings)
    ? check.findings.filter((item): item is string => typeof item === "string")
    : [];

  return (
    <div className="report-source-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-slate-950">{check.source}</p>
            <SourceModeBadge mode={sourceConfig.mode} />
          </div>
          <p className="break-words text-sm leading-6 text-slate-700">{check.summary}</p>
        </div>
        <StatusBadge status={check.status} />
      </div>

      <div className="mt-4 space-y-2 text-xs leading-5 text-muted-foreground">
        <p>Modalidade: {sourceConfig.modeLabel}</p>
        <p>Portal oficial: {sourceConfig.portalLabel}</p>
        {findings.length > 0 ? (
          <ul className="space-y-1">
            {findings.slice(0, 3).map((finding) => (
              <li key={finding}>• {finding}</li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-1">
          {sourceConfig.links.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center rounded-full border border-border/70 px-3 py-1 text-slate-700 transition-colors hover:bg-slate-50"
            >
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
