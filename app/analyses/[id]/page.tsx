import type { Route } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CircleAlert,
  FileSearch,
  FileText,
  ShieldAlert,
  TriangleAlert
} from "lucide-react";

import { AnalysisDetailTabs } from "@/components/analyses/analysis-detail-tabs";
import { QualificationReadinessCard } from "@/components/analyses/qualification-readiness-card";
import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  RiskIndicator,
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { formatCompanyIdentifier, formatDateTime, formatOfficialSessionDateTime } from "@/lib/format";
import { sanitizeOpportunityDisplayName } from "@/lib/opportunity-display";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import { getQualificationReadinessByAnalysis } from "@/server/services/compliance/qualification-readiness-service";
import { prisma } from "@/server/infra/database/db";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export default async function AnalysisDetailPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const detail = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (detail === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!detail) {
    notFound();
  }

  if (detail.kind === "OPPORTUNITY_SCOUT") {
    redirect(`/opportunities/${detail.id}`);
  }

  const analysis = serializeAnalysisDetail(detail);
  const displaySessionDate = formatOfficialSessionDateTime(analysis.sessionDate);
  const qualificationReadiness = await getQualificationReadinessByAnalysis({
    userId: user.id,
    analysisId: analysis.id
  }).catch(() => null);
  const company = analysis.companyCheck;

  // Verifica se há relatório profissional do AI Lab salvo em algum snapshot
  const reportSnapshots = await prisma.analysisSnapshot.findMany({
    where: { analysisId: analysis.id },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { contentSnapshot: true },
  }).catch(() => []);
  const hasAiLabReport = reportSnapshots.some((snap) => {
    const cs = snap.contentSnapshot as Record<string, any> | null;
    const aiInsight = cs?.aiInsight as Record<string, any> | null;
    const pr = aiInsight?.professionalReport as Record<string, any> | null;
    return Boolean(pr && typeof pr === "object" && Object.keys(pr).length > 0);
  });

  const warningSources = analysis.publicSourceChecks.filter(
    (source) => source.status === "ALERT" || source.status === "RESTRICTED"
  );

  const pendingDocumentRead = analysis.uploadedDocuments.filter(
    (document) => document.extractionStatus !== "EXTRACTED" || document.unreadable
  ).length;

  const nonCompliantCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "NON_COMPLIANT"
  ).length;

  const redFlagsCount = company?.redFlags.length ?? 0;

  const displayTitle = sanitizeOpportunityDisplayName({
    caseName: analysis.caseName,
    editalNumber: analysis.editalNumber,
    procurementObject: analysis.opportunityAssessment?.procurementObject,
    agency: analysis.agency
  });

  const decisionSummary = buildDecisionSummary({
    risk: analysis.overallRisk,
    warningSources: warningSources.length,
    pendingDocumentRead,
    nonCompliantCount,
    redFlagsCount
  });

  return (
    <WorkspacePage>
      <Breadcrumb
        items={[
          { label: "Análises", href: "/analyses" },
          { label: displayTitle }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Avaliar concorrente"
        title={displayTitle}
        description={`${analysis.agency} | Edital/Pregão: ${analysis.editalNumber} | Sessão ${displaySessionDate}`}
        actions={
          <>
            <Button asChild variant="outline" className="border-border">
              <Link href={"/analyses" as Route} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar para análises
              </Link>
            </Button>
            <RerunAnalysisButton analysisId={analysis.id} size="default" />
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_380px]">
        <div className="space-y-4">
          <SectionCard
            title="Resumo executivo"
            subtitle="Leitura rápida para decidir o próximo passo."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={analysis.status} />
                <StatusBadge status={analysis.overallRisk} />
              </div>

              <DecisionPanel
                title={decisionSummary.title}
                description={decisionSummary.description}
                tone={decisionSummary.tone}
              />

              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <KpiTile
                  label="Fontes com alerta"
                  value={String(warningSources.length)}
                  tone={warningSources.length > 0 ? "warn" : "neutral"}
                />
                <KpiTile
                  label="Leitura pendente"
                  value={String(pendingDocumentRead)}
                  tone={pendingDocumentRead > 0 ? "warn" : "neutral"}
                />
                <KpiTile
                  label="Não conformes"
                  value={String(nonCompliantCount)}
                  tone={nonCompliantCount > 0 ? "danger" : "neutral"}
                />
                <KpiTile
                  label="Red flags"
                  value={String(redFlagsCount)}
                  tone={redFlagsCount > 0 ? "danger" : "neutral"}
                />
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Visão forense do concorrente"
            subtitle="Leitura cadastral e sinais para auditoria de CNPJ."
          >
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <InfoBlock
                  icon={Building2}
                  label="Razão social"
                  value={company?.companyName ?? "Não localizado"}
                />
                <InfoBlock
                  icon={FileSearch}
                  label="CNPJ"
                  value={company?.cnpj ?? formatCompanyIdentifier(analysis.competitorCnpj)}
                />
                <InfoBlock
                  icon={ShieldAlert}
                  label="Situação cadastral"
                  value={company?.registrationStatus ?? "Não informada"}
                />
                <InfoBlock
                  icon={TriangleAlert}
                  label="Consultado em"
                  value={company ? formatDateTime(company.checkedAt) : "Sem consulta registrada"}
                />
              </div>

              <TextBlock
                title="Resumo empresarial"
                value={
                  company?.riskSummary ??
                  "Não há resumo consolidado. Reexecute a consulta para atualizar sinais do CNPJ."
                }
              />

              <TextBlock
                title="Observações do caso"
                value={analysis.notes ?? "Sem observações adicionais registradas."}
              />
            </div>
          </SectionCard>

          <SectionCard
            title="Sinais encontrados na documentação"
            subtitle="Alertas relevantes para challenge, diligência e tomada de decisão."
          >
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-sm font-semibold text-neutral-900">Red flags</p>

                {company?.redFlags.length ? (
                  <ul className="space-y-2">
                    {company.redFlags.map((flag) => (
                      <li
                        key={flag}
                        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm leading-6 text-destructive"
                      >
                        {flag}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-500">
                    Nenhum red flag adicional registrado até agora.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-neutral-900">Fontes públicas consultadas</p>

                {analysis.publicSourceChecks.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-500">
                    Nenhuma fonte consolidada nesta rodada.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {analysis.publicSourceChecks.map((source) => (
                      <article
                        key={source.id}
                        className="rounded-xl border border-neutral-200 bg-white px-4 py-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-neutral-900">
                              {source.source}
                            </p>
                            <p className="mt-1 text-sm leading-6 text-neutral-500">
                              {source.summary}
                            </p>
                          </div>
                          <StatusBadge status={source.status} />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <QualificationReadinessCard readiness={qualificationReadiness} />

          <SectionCard
            title="Painel de risco"
            subtitle="Indicadores centrais para revisar o caso."
          >
            <div className="space-y-3">
              <RiskIndicator level={mapRiskLevel(analysis.overallRisk)} />
              <QuickMetric
                label="Fontes com alerta/restrição"
                value={String(warningSources.length)}
              />
              <QuickMetric
                label="Leitura documental pendente"
                value={String(pendingDocumentRead)}
              />
              <QuickMetric
                label="Requisitos não conformes"
                value={String(nonCompliantCount)}
              />
              <QuickMetric label="Red flags" value={String(redFlagsCount)} />
            </div>
          </SectionCard>

          <SectionCard
            title="Próxima ação recomendada"
            subtitle="Encaminhamento operacional do caso."
          >
            <div className="space-y-3">
              <p className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-4 text-sm leading-6 text-neutral-500">
                {decisionSummary.nextAction}
              </p>

              <Button asChild variant="outline" className="w-full border-neutral-200">
                <Link href={`/analyses/${analysis.id}`} className="gap-2">
                  Abrir análise completa
                </Link>
              </Button>
            </div>
          </SectionCard>

          <SectionCard
            title="Leitura rápida"
            subtitle="Contexto resumido do caso."
          >
            <div className="space-y-3">
              <QuickMetric label="Órgão" value={analysis.agency} />
              <QuickMetric label="Edital/Pregão" value={analysis.editalNumber} />
              {analysis.pncpControlNumber ? (
                <QuickMetric label="ID PNCP" value={analysis.pncpControlNumber} />
              ) : null}
              <QuickMetric
                label="Sessão"
                value={displaySessionDate}
              />
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Evidências, checklist e trilha de auditoria"
        subtitle="Use as abas para documentos, requisitos e conformidade."
      >
        <AnalysisDetailTabs analysis={analysis} />
      </SectionCard>
    </WorkspacePage>
  );
}

function DecisionPanel({
  title,
  description,
  tone
}: {
  title: string;
  description: string;
  tone: "good" | "warn" | "danger";
}) {
  const toneClasses =
    tone === "good"
      ? "border-success/30 bg-success/10 text-success"
      : tone === "warn"
        ? "border-warning/30 bg-warning/10 text-amber-700"
        : "border-destructive/30 bg-destructive/10 text-destructive";

  return (
    <div className={`rounded-2xl border px-4 py-4 ${toneClasses}`}>
      <div className="flex items-start gap-3">
        <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-1 text-sm leading-6">{description}</p>
        </div>
      </div>
    </div>
  );
}

function InfoBlock({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white px-4 py-4">
      <div className="flex items-center gap-2 text-neutral-500">
        <Icon className="h-4 w-4 text-primary" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500">
          {label}
        </p>
      </div>
      <p className="mt-2 text-sm font-semibold text-neutral-900">{value}</p>
    </div>
  );
}

function TextBlock({
  title,
  value
}: {
  title: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-4">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500">
        {title}
      </p>
      <p className="mt-2 text-sm leading-6 text-neutral-500">{value}</p>
    </div>
  );
}

function KpiTile({
  label,
  value,
  tone = "neutral"
}: {
  label: string;
  value: string;
  tone?: "neutral" | "warn" | "danger";
}) {
  const valueClass =
    tone === "danger"
      ? "text-destructive"
      : tone === "warn"
        ? "text-warning-foreground"
        : "text-neutral-900";

  return (
    <div className="rounded-xl border border-neutral-200 bg-white px-4 py-4">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500">
        {label}
      </p>
      <p className={`mt-2 text-2xl font-semibold ${valueClass}`}>{value}</p>
    </div>
  );
}

function QuickMetric({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-neutral-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-neutral-900">{value}</p>
    </div>
  );
}

function mapRiskLevel(value: "LOW" | "MEDIUM" | "HIGH") {
  if (value === "LOW") {
    return "LOW" as const;
  }

  if (value === "HIGH") {
    return "HIGH" as const;
  }

  return "MEDIUM" as const;
}

function buildDecisionSummary(input: {
  risk: "LOW" | "MEDIUM" | "HIGH";
  warningSources: number;
  pendingDocumentRead: number;
  nonCompliantCount: number;
  redFlagsCount: number;
}) {
  const criticalSignals =
    input.warningSources + input.nonCompliantCount + input.redFlagsCount;

  if (input.risk === "HIGH" || criticalSignals >= 3) {
    return {
      tone: "danger" as const,
      title: "Atenção: risco elevado para seguir sem revisão",
      description:
        "O caso apresenta sinais suficientes para exigir leitura aprofundada antes de qualquer validação final.",
      nextAction:
        "Suspenda a decisão final por enquanto. Revise fontes públicas com alerta, valide as não conformidades e consolide evidências antes de avançar."
    };
  }

  if (input.pendingDocumentRead > 0 || input.warningSources > 0 || input.nonCompliantCount > 0) {
    return {
      tone: "warn" as const,
      title: "Caso viável, mas ainda pede validação complementar",
      description:
        "Há pontos pendentes que podem alterar a percepção de risco e precisam ser confirmados antes da conclusão.",
      nextAction:
        "Priorize leitura documental pendente, confirme alertas em bases oficiais e reavalie a conclusão após a revisão."
    };
  }

  return {
    tone: "good" as const,
    title: "Caso sob controle para conclusão",
    description:
      "Não há sinais críticos relevantes nesta etapa e a leitura está mais consistente para encaminhamento.",
    nextAction:
      "Consolide a recomendação final, registre as evidências principais e finalize a análise executiva."
  };
}
