import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ReportPrintToolbar } from "@/components/report/report-print-toolbar";
import { ReportViewportShell } from "@/components/report/report-viewport-shell";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/constants";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import { buildReportSnapshot } from "@/server/services/report-service";
import type { AiReportInsight } from "@/lib/report-snapshot";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

const COMPETITION_LABELS = {
  LOW: "Baixa",
  MEDIUM: "Media",
  HIGH: "Alta",
  MANUAL_REVIEW: "Revisao manual"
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
  const aiInsight = latestReport?.aiInsight ?? null;
  const opportunity = analysis.opportunityAssessment;
  const generatedAt = latestReport?.generatedAt ?? new Date().toISOString();
  const score = resolveViabilityScore(opportunity?.commercialScore, aiInsight?.difficultyLevel);
  const decision = mapDecisionLabel(aiInsight?.decisionSuggested);
  const priority = mapPriorityLabel({
    decision,
    difficultyLevel: aiInsight?.difficultyLevel,
    executiveStatus: opportunity?.executiveStatus ?? null
  });
  const summary = aiInsight?.executiveSummary ?? latestReport?.summary ?? snapshot.summary;
  const technicalSummary = findSectionSummary(aiInsight, ["ANALISE TECNICA DO OBJETO"]) ??
    opportunity?.procurementObject ??
    "Objeto ainda nao estruturado com clareza.";
  const compatibilitySummary =
    findSectionSummary(aiInsight, ["COMPATIBILIDADE COM A EMPRESA", "ANALISE DE VIABILIDADE"]) ??
    "Compatibilidade depende da aderencia ao CNPJ/CNAE configurado no perfil da conta.";
  const qualificationSummary =
    findSectionSummary(aiInsight, ["ANALISE DE HABILITACAO", "DOCUMENTOS DE HABILITACAO"]) ??
    buildQualificationFallback(snapshot.statusCounts);
  const competitivenessSummary =
    findSectionSummary(aiInsight, ["ANALISE DE COMPETITIVIDADE"]) ??
    buildCompetitivenessFallback(opportunity?.competitionLevel ?? null);
  const directionSummary =
    findSectionSummary(aiInsight, ["INDICIOS DE DIRECIONAMENTO"]) ??
    "Nao ha base suficiente para classificar direcionamento com alta confianca.";
  const commercialSummary =
    findSectionSummary(aiInsight, ["ANALISE COMERCIAL"]) ??
    (opportunity?.commercialRecommendation ??
      "Consolidar preco, prazo e risco contratual antes de confirmar entrada.");
  const riskItems = buildRiskItems({
    aiCriticalFindings: aiInsight?.criticalFindings ?? [],
    clarificationPoints: opportunity?.clarificationPoints.map((item) => item.title) ?? [],
    impugnationPoints: opportunity?.impugnationPoints.map((item) => item.title) ?? []
  });
  const actionPlan = buildActionPlan({
    aiNextSteps: aiInsight?.nextSteps ?? [],
    strategyActions: opportunity?.strategyActions ?? [],
    requiredDocumentHighlights: opportunity?.requiredDocumentHighlights ?? []
  });
  const indicators = buildIndicators({
    competitionLevel: opportunity?.competitionLevel ?? null,
    statusCounts: snapshot.statusCounts,
    overallRisk: analysis.overallRisk
  });

  return (
    <ReportViewportShell className="mx-auto w-full max-w-[1024px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Relatorio da oportunidade</p>
            <h1 className="mt-2 text-2xl font-semibold md:text-[32px]">
              Resumo executivo para decisao
            </h1>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">
              Versao curta para decidir rapido: entrar, entrar com cautela ou descartar.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar para a oportunidade
              </Link>
            </Button>
            <GenerateAiReportButton analysisId={analysis.id} variant="outline" />
            <ReportPrintToolbar />
          </div>
        </div>
      </section>

      <article className="report-document surface rounded-[34px] p-5 sm:p-8 print:rounded-none print:border-none print:bg-white print:p-0 print:shadow-none">
        <header className="report-header-panel print-section">
          <div className="flex flex-col gap-6 border-b border-border/80 pb-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-4xl">
              <p className="panel-label">{APP_NAME}</p>
              <h1 className="mt-2 text-3xl font-semibold leading-tight text-slate-950 sm:text-4xl">
                Relatorio executivo de viabilidade
              </h1>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                Leitura orientada para tomada de decisao comercial, tecnica e documental.
              </p>
            </div>
            <div className="report-subcard min-w-[260px]">
              <MetaLine label="Gerado em" value={formatDateTime(generatedAt)} />
              <MetaLine label="Caso" value={analysis.caseName} />
              <MetaLine label="Orgao" value={analysis.agency} />
              <MetaLine label="Edital" value={analysis.editalNumber} />
              <MetaLine label="Sessao" value={formatDateTime(analysis.sessionDate)} />
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)]">
            <div className="report-subcard">
              <p className="panel-label">Score de viabilidade</p>
              <p className="mt-3 text-4xl font-semibold tracking-tight text-slate-950">{score}/100</p>
              <div className="mt-4 space-y-2 text-sm text-slate-700">
                <p>
                  <span className="font-semibold">Decisao:</span> {decision}
                </p>
                <p>
                  <span className="font-semibold">Prioridade:</span> {priority}
                </p>
                <p>
                  <span className="font-semibold">Status da analise:</span>{" "}
                  <span className="align-middle">
                    <StatusBadge status={analysis.status} />
                  </span>
                </p>
                <p>
                  <span className="font-semibold">Risco geral:</span>{" "}
                  <span className="align-middle">
                    <StatusBadge status={analysis.overallRisk} />
                  </span>
                </p>
              </div>
            </div>

            <div className="report-subcard">
              <p className="panel-label">Resumo executivo</p>
              <p className="mt-3 text-sm leading-7 text-slate-700">{summary}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <SmallMetric
                  label="Competitividade"
                  value={
                    opportunity
                      ? COMPETITION_LABELS[opportunity.competitionLevel]
                      : "Nao classificada"
                  }
                />
                <SmallMetric
                  label="Valor estimado"
                  value={
                    opportunity?.estimatedTotalValueCents
                      ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                      : "Nao informado"
                  }
                />
              </div>
            </div>
          </div>
        </header>

        <section className="mt-6 print-section">
          <ReportSection eyebrow="Visao rapida" title="Indicadores principais">
            <div className="overflow-hidden rounded-[20px] border border-border/70 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 text-left text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Indicador</th>
                    <th className="px-4 py-3">Nivel</th>
                    <th className="px-4 py-3">Observacao</th>
                  </tr>
                </thead>
                <tbody>
                  {indicators.map((item) => (
                    <tr key={item.label} className="border-t border-border/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{item.label}</td>
                      <td className="px-4 py-3 text-slate-700">{item.level}</td>
                      <td className="px-4 py-3 text-slate-700">{item.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReportSection>
        </section>

        <section className="mt-6 grid items-start gap-6 lg:grid-cols-2">
          <ReportSection eyebrow="Analise tecnica" title="Objeto da contratacao">
            <p className="text-sm leading-7 text-slate-700">{technicalSummary}</p>
          </ReportSection>

          <ReportSection eyebrow="Compatibilidade" title="Empresa x edital">
            <p className="text-sm leading-7 text-slate-700">{compatibilitySummary}</p>
          </ReportSection>

          <ReportSection eyebrow="Habilitacao" title="Exigencias documentais">
            <p className="text-sm leading-7 text-slate-700">{qualificationSummary}</p>
          </ReportSection>

          <ReportSection eyebrow="Riscos criticos" title="Pontos de atencao">
            <BulletList items={riskItems} />
          </ReportSection>

          <ReportSection eyebrow="Analise comercial" title="Simulacao e atratividade">
            <p className="text-sm leading-7 text-slate-700">{commercialSummary}</p>
          </ReportSection>

          <ReportSection eyebrow="Mercado" title="Competitividade e direcionamento">
            <p className="text-sm leading-7 text-slate-700">{competitivenessSummary}</p>
            <p className="mt-3 text-sm leading-7 text-slate-700">{directionSummary}</p>
          </ReportSection>
        </section>

        <section className="mt-6 grid items-start gap-6 lg:grid-cols-2 print-section">
          <ReportSection eyebrow="Decisao final" title={decision}>
            <p className="text-sm leading-7 text-slate-700">
              Prioridade {priority}. {aiInsight?.recommendedAction ?? "Conduzir diligencia final antes da entrada."}
            </p>
          </ReportSection>

          <ReportSection eyebrow="Plano de acao" title="Proximos passos">
            <BulletList items={actionPlan} />
          </ReportSection>
        </section>

        {aiInsight?.fullReport ? (
          <section className="mt-6 print:hidden">
            <details className="report-subcard">
              <summary className="cursor-pointer text-sm font-semibold text-slate-900">
                Ver relatorio tecnico completo (detalhado)
              </summary>
              <div className="mt-4 space-y-3 text-sm leading-7 text-slate-700">
                {splitFullReport(aiInsight.fullReport).map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </details>
          </section>
        ) : null}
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
    <section className="report-section-card self-start">
      <p className="panel-label">{eyebrow}</p>
      <h2 className="mt-2 text-xl font-semibold text-slate-950">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function MetaLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{value}</span>
    </div>
  );
}

function SmallMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] border border-border/70 bg-white px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm text-slate-700">{value}</p>
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2 text-sm leading-6 text-slate-700">
      {items.map((item) => (
        <li key={item} className="rounded-[14px] bg-white px-3 py-2">
          {item}
        </li>
      ))}
    </ul>
  );
}

function mapDecisionLabel(value: string | null | undefined) {
  if (!value) {
    return "PEDIR ESCLARECIMENTO ANTES DE DECIDIR";
  }

  const normalized = normalizeLoose(value);
  if (normalized.includes("NAO PARTICIPAR")) {
    return "NAO PARTICIPAR";
  }

  if (normalized.includes("RESSALVAS")) {
    return "PARTICIPAR COM RESSALVAS";
  }

  if (normalized.includes("SANAR PENDENCIAS")) {
    return "PARTICIPAR APENAS SE SANAR PENDENCIAS";
  }

  if (normalized.includes("PEDIR ESCLARECIMENTO")) {
    return "PEDIR ESCLARECIMENTO ANTES DE DECIDIR";
  }

  return "PARTICIPAR";
}

function mapPriorityLabel(input: {
  decision: string;
  difficultyLevel: "BAIXO" | "MEDIO" | "ALTO" | null | undefined;
  executiveStatus: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null;
}) {
  if (input.decision === "NAO PARTICIPAR") {
    return "BAIXA";
  }

  if (input.executiveStatus === "PRIORIZAR" && input.difficultyLevel !== "ALTO") {
    return "ALTA";
  }

  return "MEDIA";
}

function resolveViabilityScore(
  score: number | null | undefined,
  difficultyLevel: "BAIXO" | "MEDIO" | "ALTO" | null | undefined
) {
  if (typeof score === "number" && Number.isFinite(score)) {
    return Math.max(0, Math.min(100, Math.round(score)));
  }

  if (difficultyLevel === "BAIXO") {
    return 82;
  }

  if (difficultyLevel === "ALTO") {
    return 54;
  }

  return 68;
}

function findSectionSummary(
  aiInsight: AiReportInsight | null,
  aliases: string[]
) {
  if (!aiInsight?.sectionAnalyses?.length) {
    return null;
  }

  const normalizedAliases = aliases.map((alias) => normalizeLoose(alias));
  const match = aiInsight.sectionAnalyses.find((item) => {
    const section = normalizeLoose(item.section);
    return normalizedAliases.some((alias) => section.includes(alias));
  });

  return match?.summary?.trim() || null;
}

function buildQualificationFallback(statusCounts: {
  COMPLIANT: number;
  PARTIALLY_COMPLIANT: number;
  NON_COMPLIANT: number;
  MANUAL_REVIEW: number;
}) {
  return [
    `Conformes: ${statusCounts.COMPLIANT}`,
    `Ajuste necessario: ${statusCounts.PARTIALLY_COMPLIANT}`,
    `Criticos: ${statusCounts.NON_COMPLIANT}`,
    `Revisao manual: ${statusCounts.MANUAL_REVIEW}`
  ].join(" | ");
}

function buildCompetitivenessFallback(
  level: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW" | null
) {
  if (!level) {
    return "Competitividade ainda nao consolidada.";
  }

  if (level === "HIGH") {
    return "Concorrencia alta, ambiente de disputa com pressao forte de preco.";
  }

  if (level === "LOW") {
    return "Concorrencia baixa, janela mais favoravel para proposta estruturada.";
  }

  if (level === "MEDIUM") {
    return "Concorrencia media, exige estrategia de preco e habilitacao bem alinhadas.";
  }

  return "Competitividade em revisao manual.";
}

function buildIndicators(input: {
  competitionLevel: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW" | null;
  statusCounts: {
    COMPLIANT: number;
    PARTIALLY_COMPLIANT: number;
    NON_COMPLIANT: number;
    MANUAL_REVIEW: number;
  };
  overallRisk: string;
}) {
  const technicalLevel =
    input.competitionLevel === "HIGH"
      ? "ALTO"
      : input.competitionLevel === "LOW"
        ? "BAIXO"
        : "MEDIO";

  const documentalLevel =
    input.statusCounts.NON_COMPLIANT > 0
      ? "CRITICO"
      : input.statusCounts.PARTIALLY_COMPLIANT > 0 || input.statusCounts.MANUAL_REVIEW > 0
        ? "ATENCAO"
        : "OK";

  const riskLevel = normalizeLoose(input.overallRisk).includes("HIGH")
    ? "ALTO"
    : normalizeLoose(input.overallRisk).includes("LOW")
      ? "BAIXO"
      : "MEDIO";

  const competitionLevel =
    input.competitionLevel === "HIGH"
      ? "ALTA"
      : input.competitionLevel === "LOW"
        ? "BAIXA"
        : input.competitionLevel === "MANUAL_REVIEW"
          ? "REVISAO"
          : "MEDIA";

  return [
    {
      label: "Tecnico",
      level: technicalLevel,
      note: "Complexidade do objeto e pressao da disputa."
    },
    {
      label: "Documental",
      level: documentalLevel,
      note: "Leitura de conformidade da habilitacao."
    },
    {
      label: "Risco",
      level: riskLevel,
      note: "Risco geral consolidado da oportunidade."
    },
    {
      label: "Concorrencia",
      level: competitionLevel,
      note: "Indicador de competitividade do certame."
    }
  ];
}

function buildRiskItems(input: {
  aiCriticalFindings: string[];
  clarificationPoints: string[];
  impugnationPoints: string[];
}) {
  const merged = [
    ...input.aiCriticalFindings,
    ...input.impugnationPoints,
    ...input.clarificationPoints
  ]
    .map((item) => item.trim())
    .filter(Boolean);

  if (merged.length === 0) {
    return [
      "Nao foram detectados riscos criticos automaticos com alta confianca.",
      "Confirme prazos oficiais no edital e no portal da disputa.",
      "Revise validade de certidoes e requisitos tecnicos antes de enviar proposta."
    ];
  }

  return [...new Set(merged)].slice(0, 6);
}

function buildActionPlan(input: {
  aiNextSteps: string[];
  strategyActions: string[];
  requiredDocumentHighlights: string[];
}) {
  const actions = [
    ...input.aiNextSteps,
    ...input.strategyActions,
    ...input.requiredDocumentHighlights.map((item) => `Conferir documento: ${item}`)
  ]
    .map((item) => item.trim())
    .filter(Boolean);

  if (actions.length === 0) {
    return [
      "Confirmar elegibilidade documental da empresa.",
      "Travar estrategia de preco com margem minima.",
      "Revisar prazos criticos e preparar pedido de esclarecimento quando necessario."
    ];
  }

  return [...new Set(actions)].slice(0, 8);
}

function splitFullReport(fullReport: string) {
  return fullReport
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeLoose(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
