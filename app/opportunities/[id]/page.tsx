import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  FileSearch,
  Scale,
  ShieldAlert,
  Target
} from "lucide-react";

import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { OpportunityDetailTabs } from "@/components/opportunities/opportunity-detail-tabs";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  RiskIndicator,
  ScoreBadge,
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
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
  const opportunity = analysis.opportunityAssessment;
  const nonCompliantCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "NON_COMPLIANT"
  ).length;
  const manualReviewCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "MANUAL_REVIEW"
  ).length;
  const clarificationCount = opportunity?.clarificationPoints.length ?? 0;
  const impugnationCount = opportunity?.impugnationPoints.length ?? 0;
  const evidenceSnippets = analysis.extractedRequirements
    .filter((requirement) => requirement.sourceExcerpt)
    .slice(0, 6);
  const headerTitle = buildOpportunityHeaderTitle({
    caseName: analysis.caseName,
    editalNumber: analysis.editalNumber,
    procurementObject: opportunity?.procurementObject
  });

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Decidir"
        title={headerTitle}
        description={`${analysis.agency} | Edital ${analysis.editalNumber} | Sessao ${formatDateTime(analysis.sessionDate)}`}
        actions={
          <>
            <Button asChild variant="outline" className="border-[#E5E7EB]">
              <Link href="/opportunities" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar ao pipeline
              </Link>
            </Button>
            <GenerateAiReportButton analysisId={analysis.id} variant="outline" />
            <RerunAnalysisButton analysisId={analysis.id} size="default" />
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_360px]">
        <div className="space-y-4">
          <SectionCard
            title="Resumo executivo"
            subtitle="Leitura consolidada para decidir entrada na disputa."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={analysis.status} />
                <StatusBadge status={analysis.overallRisk} />
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 text-xs font-semibold text-[#475467]">
                  <CalendarClock className="h-3.5 w-3.5" />
                  Sessao: {formatDateTime(analysis.sessionDate)}
                </span>
              </div>

              <SummaryBlock
                title="Objeto da contratacao"
                value={
                  opportunity?.procurementObject ??
                  "Nao localizado com clareza no edital consolidado."
                }
              />

              <div className="grid gap-3 md:grid-cols-2">
                <KeyValue
                  label="Valor estimado"
                  value={
                    opportunity?.estimatedTotalValueCents != null
                      ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                      : "Nao informado"
                  }
                />
                <KeyValue
                  label="Nível de competicao"
                  value={mapCompetitionLevel(opportunity?.competitionLevel ?? "MANUAL_REVIEW")}
                />
                <KeyValue
                  label="Status executivo"
                  value={mapExecutiveStatus(opportunity?.executiveStatus ?? null).label}
                />
                <KeyValue
                  label="Itens estruturados"
                  value={String(opportunity?.items.length ?? 0)}
                />
              </div>

              <SummaryBlock
                title="Compatibilidade comercial"
                value={
                  opportunity?.commercialRecommendation ??
                  "Compatibilidade ainda nao consolidada automaticamente."
                }
              />

              <SummaryBlock
                title="Contexto de mercado"
                value={
                  opportunity?.marketSourceSummary ??
                  "Sem contexto de mercado consolidado nesta rodada."
                }
              />
            </div>
          </SectionCard>

          <SectionCard
            title="Exigencias e pontos de atencao"
            subtitle="Riscos documentais e obrigacoes acessorias que podem afetar a participacao."
          >
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                <AlertCount
                  icon={ShieldAlert}
                  label="Nao conformes"
                  value={nonCompliantCount}
                  tone="danger"
                />
                <AlertCount
                  icon={FileSearch}
                  label="Revisao manual"
                  value={manualReviewCount}
                  tone="warning"
                />
                <AlertCount
                  icon={AlertTriangle}
                  label="Esclarecimentos"
                  value={clarificationCount}
                  tone="warning"
                />
                <AlertCount
                  icon={Scale}
                  label="Impugnacao potencial"
                  value={impugnationCount}
                  tone="danger"
                />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-[#0B0F1A]">
                  Documentos e acoes recomendadas
                </p>
                {opportunity?.requiredDocumentHighlights?.length ? (
                  <ul className="space-y-2">
                    {opportunity.requiredDocumentHighlights.map((item) => (
                      <li
                        key={item}
                        className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-sm text-[#475467]"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] px-3 py-3 text-sm text-[#475467]">
                    Sem destaques de documentos nesta rodada.
                  </p>
                )}
              </div>

              {opportunity?.technicalQualificationNote ? (
                <SummaryBlock
                  title="Qualificacao tecnica"
                  value={opportunity.technicalQualificationNote}
                />
              ) : null}
            </div>
          </SectionCard>

          <SectionCard
            title="Trechos relevantes do edital"
            subtitle="Evidencias extraidas para revisao rapida da equipe."
          >
            {evidenceSnippets.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] px-3 py-3 text-sm text-[#475467]">
                Nenhum trecho destacado ainda. Faça upload de edital/termo para enriquecer a base.
              </p>
            ) : (
              <div className="space-y-3">
                {evidenceSnippets.map((requirement) => (
                  <article
                    key={requirement.id}
                    className="rounded-lg border border-[#E5E7EB] bg-white px-4 py-3"
                  >
                    <p className="text-sm font-semibold text-[#0B0F1A]">{requirement.title}</p>
                    {requirement.sourceSection ? (
                      <p className="mt-1 text-xs font-medium text-[#2563EB]">
                        {requirement.sourceSection}
                      </p>
                    ) : null}
                    <p className="mt-2 text-sm leading-6 text-[#475467]">
                      {requirement.sourceExcerpt}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard
            title="Cockpit de decisao"
            subtitle="Indicadores que sustentam a decisao de entrar ou nao."
          >
            <div className="space-y-3">
              <ScoreBadge score={opportunity?.commercialScore ?? null} label="Viabilidade" />
              <RiskIndicator level={mapRiskLevel(analysis.overallRisk)} />
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Decisao executiva
                </p>
                <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">
                  {mapExecutiveStatus(opportunity?.executiveStatus ?? null).label}
                </p>
                <p className="mt-1 text-sm text-[#475467]">
                  {mapExecutiveStatus(opportunity?.executiveStatus ?? null).description}
                </p>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Proxima acao recomendada"
            subtitle="Encaminhamento pratico para o time comercial."
          >
            <div className="space-y-3">
              {opportunity?.strategyActions?.length ? (
                <ul className="space-y-2">
                  {opportunity.strategyActions.slice(0, 5).map((action) => (
                    <li
                      key={action}
                      className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-sm text-[#475467]"
                    >
                      {action}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] px-3 py-3 text-sm text-[#475467]">
                  Sem proxima acao automatica. Revisar abas de requisitos e conformidade.
                </p>
              )}

              <Button asChild variant="outline" className="w-full border-[#E5E7EB]">
                <Link href={`/opportunities/${analysis.id}/report`} className="gap-2">
                  Abrir relatorio executivo
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Checklist, anexos e trilha da analise"
        subtitle="Use as abas para documentos, requisitos, estrategia e assistente."
      >
        <OpportunityDetailTabs analysis={analysis} />
      </SectionCard>
    </WorkspacePage>
  );
}

function SummaryBlock({
  title,
  value
}: {
  title: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[#475467]">{value}</p>
    </div>
  );
}

function KeyValue({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">{label}</p>
      <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">{value}</p>
    </div>
  );
}

function AlertCount({
  icon: Icon,
  label,
  value,
  tone
}: {
  icon: typeof ShieldAlert;
  label: string;
  value: number;
  tone: "warning" | "danger";
}) {
  const toneClass =
    tone === "danger"
      ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
      : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]";

  return (
    <div className={`rounded-lg border px-3 py-3 ${toneClass}`}>
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em]">{label}</p>
      </div>
      <p className="mt-2 text-xl font-semibold">{value}</p>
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

function mapExecutiveStatus(status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null) {
  if (status === "PRIORIZAR") {
    return {
      label: "Priorizar participacao",
      description: "Cenario favoravel para seguir com estrategia comercial e habilitacao."
    };
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return {
      label: "Entrar com cautela",
      description: "Oportunidade viavel, mas depende de controle mais rigido de risco e prazo."
    };
  }

  if (status === "NAO_PRIORIZAR") {
    return {
      label: "Nao priorizar no momento",
      description: "Risco atual elevado para mobilizar time e preco com seguranca."
    };
  }

  return {
    label: "Aguardando consolidacao",
    description: "Ainda sem sinal executivo consolidado pela analise."
  };
}

function mapCompetitionLevel(level: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW") {
  if (level === "LOW") {
    return "Baixa";
  }

  if (level === "MEDIUM") {
    return "Media";
  }

  if (level === "HIGH") {
    return "Alta";
  }

  return "Revisao manual";
}

function buildOpportunityHeaderTitle(input: {
  caseName: string;
  editalNumber: string;
  procurementObject: string | null | undefined;
}) {
  const normalizedObject = (input.procurementObject ?? "").replace(/\s+/g, " ").trim();

  if (!normalizedObject) {
    return input.caseName;
  }

  return `Oportunidade ${input.editalNumber} - ${normalizedObject}`;
}
