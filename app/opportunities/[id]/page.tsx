import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { 
  FileText, 
  AlertTriangle, 
  TrendingUp, 
  Calendar,
  DollarSign,
  Target,
  RefreshCw
} from "lucide-react";

import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { OpportunityDetailTabs } from "@/components/opportunities/opportunity-detail-tabs";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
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
  const opportunity = analysis.opportunityAssessment;

  return (
    <div className="min-h-screen bg-[#F5F7FA]">
      <div className="p-6 lg:p-8">
        <div className="mx-auto max-w-7xl space-y-6">
          {/* Header */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <StatusBadge status={analysis.status} />
                  <StatusBadge status={analysis.overallRisk} />
                </div>
                <h1 className="mt-3 text-2xl font-semibold text-[#0B0F1A]">
                  {analysis.caseName}
                </h1>
                <p className="mt-2 text-sm text-[#475467]">
                  {analysis.agency} • Edital {analysis.editalNumber}
                </p>
              </div>
              <RerunAnalysisButton analysisId={analysis.id} size="default" />
            </div>
          </div>

          {/* Two-column layout */}
          <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
            {/* Left column - main content */}
            <div className="space-y-6">
              {/* Quick facts */}
              <div className="grid gap-4 sm:grid-cols-2">
                <InfoCard
                  icon={Calendar}
                  label="Data da sessão"
                  value={formatDateTime(analysis.sessionDate)}
                />
                <InfoCard
                  icon={DollarSign}
                  label="Valor estimado"
                  value={
                    opportunity?.estimatedTotalValueCents
                      ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                      : "Não informado"
                  }
                />
                <InfoCard
                  icon={Target}
                  label="Score comercial"
                  value={
                    typeof opportunity?.commercialScore === "number"
                      ? `${opportunity.commercialScore}/100`
                      : "Aguardando análise"
                  }
                />
                <InfoCard
                  icon={FileText}
                  label="Total de itens"
                  value={String(opportunity?.items.length ?? 0)}
                />
              </div>

              {/* Object description */}
              {opportunity?.procurementObject && (
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
                  <h3 className="text-sm font-semibold text-[#0B0F1A]">Objeto da licitação</h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#475467]">
                    {opportunity.procurementObject}
                  </p>
                </div>
              )}

              {/* Notes */}
              {analysis.notes && (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#FFF9E6] p-6">
                  <h3 className="text-sm font-semibold text-[#0B0F1A]">Observações</h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#475467]">
                    {analysis.notes}
                  </p>
                </div>
              )}
            </div>

            {/* Right column - decision panel */}
            <div className="space-y-6">
              {/* Executive decision */}
              {opportunity?.executiveStatus && (
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
                  <h3 className="text-sm font-semibold text-[#0B0F1A]">Decisão executiva</h3>
                  <div className="mt-4">
                    <ExecutiveStatusDisplay status={opportunity.executiveStatus} />
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-[#475467]">
                    {getExecutiveStatusDescription(opportunity.executiveStatus)}
                  </p>
                </div>
              )}

              {/* Commercial recommendation */}
              {opportunity?.commercialRecommendation && (
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
                  <h3 className="text-sm font-semibold text-[#0B0F1A]">Recomendação comercial</h3>
                  <p className="mt-4 text-sm leading-relaxed text-[#475467]">
                    {opportunity.commercialRecommendation}
                  </p>
                </div>
              )}

              {/* Market context */}
              {opportunity?.marketSourceSummary && (
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
                  <h3 className="text-sm font-semibold text-[#0B0F1A]">Contexto de mercado</h3>
                  <p className="mt-4 text-sm leading-relaxed text-[#475467]">
                    {opportunity.marketSourceSummary}
                  </p>
                </div>
              )}

              {/* Competition level */}
              {opportunity && (
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
                  <h3 className="text-sm font-semibold text-[#0B0F1A]">Nível de competição</h3>
                  <div className="mt-4">
                    <CompetitionDisplay level={opportunity.competitionLevel} />
                  </div>
                </div>
              )}

              {/* Risk indicators */}
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
                <h3 className="text-sm font-semibold text-[#0B0F1A]">Sinais de risco</h3>
                <div className="mt-4 space-y-3">
                  <RiskIndicator
                    label="Pontos de esclarecimento"
                    count={opportunity?.clarificationPoints.length ?? 0}
                  />
                  <RiskIndicator
                    label="Pontos de impugnação"
                    count={opportunity?.impugnationPoints.length ?? 0}
                    variant="warning"
                  />
                  <RiskIndicator
                    label="Requisitos não conformes"
                    count={
                      analysis.extractedRequirements.filter(
                        (r) => r.requirementMatch?.status === "NON_COMPLIANT"
                      ).length
                    }
                    variant="danger"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Detailed tabs */}
          <OpportunityDetailTabs analysis={analysis} />
        </div>
      </div>
    </div>
  );
}

function InfoCard({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Calendar;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
      <div className="flex items-center gap-2 text-[#9CA3AF]">
        <Icon className="h-4 w-4" />
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="mt-2 text-base font-semibold text-[#0B0F1A]">{value}</p>
    </div>
  );
}

function ExecutiveStatusDisplay({
  status
}: {
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR";
}) {
  const config = {
    PRIORIZAR: {
      label: "Priorizar entrada",
      color: "text-[#22C55E]",
      bg: "bg-[#D1FAE5]"
    },
    ENTRAR_COM_CAUTELA: {
      label: "Entrar com cautela",
      color: "text-[#F59E0B]",
      bg: "bg-[#FEF3C7]"
    },
    NAO_PRIORIZAR: {
      label: "Não priorizar",
      color: "text-[#EF4444]",
      bg: "bg-[#FEE2E2]"
    }
  };

  const item = config[status];

  return (
    <div className={`rounded-lg ${item.bg} px-4 py-3`}>
      <p className={`text-lg font-semibold ${item.color}`}>{item.label}</p>
    </div>
  );
}

function CompetitionDisplay({
  level
}: {
  level: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW";
}) {
  const config = {
    LOW: { label: "Baixa", color: "text-[#22C55E]" },
    MEDIUM: { label: "Média", color: "text-[#F59E0B]" },
    HIGH: { label: "Alta", color: "text-[#EF4444]" },
    MANUAL_REVIEW: { label: "Requer revisão", color: "text-[#9CA3AF]" }
  };

  const item = config[level];

  return <p className={`text-base font-semibold ${item.color}`}>{item.label}</p>;
}

function RiskIndicator({
  label,
  count,
  variant = "default"
}: {
  label: string;
  count: number;
  variant?: "default" | "warning" | "danger";
}) {
  const colors = {
    default: "text-[#2563EB]",
    warning: "text-[#F59E0B]",
    danger: "text-[#EF4444]"
  };

  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-[#475467]">{label}</span>
      <span className={`font-semibold ${colors[variant]}`}>{count}</span>
    </div>
  );
}

function getExecutiveStatusDescription(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR"
) {
  const descriptions = {
    PRIORIZAR:
      "Oportunidade com alto potencial. Base suficiente para mobilização comercial imediata.",
    ENTRAR_COM_CAUTELA:
      "Oportunidade viável, mas requer fechamento antecipado de pontos sensíveis do edital.",
    NAO_PRIORIZAR:
      "Risco ou incerteza acima do aceitável. Recomenda-se aguardar maior clareza antes de investir."
  };

  return descriptions[status];
}
