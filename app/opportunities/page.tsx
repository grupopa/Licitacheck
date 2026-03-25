import Link from "next/link";
import { Plus, Search } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage() {
  const user = await requireCurrentUser();
  const analyses = await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-[#0B0F1A]">Oportunidades</h2>
            <p className="mt-1 text-sm text-[#475467]">
              Pipeline de análises de participação em licitações
            </p>
          </div>
          <Button asChild variant="outline" className="gap-2 hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
            <Link href="/opportunities/new">
              <Plus className="h-4 w-4" />
              Nova oportunidade
            </Link>
          </Button>
        </div>

        {/* Content */}
        {analyses.length === 0 ? (
          <div className="flex min-h-[400px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white">
            <EmptyState
              icon={Search}
              title="Nenhuma oportunidade encontrada"
              description="Crie uma nova análise de oportunidade para começar a avaliar licitações."
            />
          </div>
        ) : (
          <div className="space-y-3">
            {analyses.map((analysis) => (
              <OpportunityCard key={analysis.id} analysis={analysis} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function OpportunityCard({ analysis }: { analysis: any }) {
  const opportunity = analysis.opportunityAssessment;
  const executiveStatus = opportunity?.executiveStatus;
  
  return (
    <Link
      href={`/opportunities/${analysis.id}`}
      className="block rounded-xl border border-[#E5E7EB] bg-white p-6 transition-shadow hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-3">
          {/* Title and meta */}
          <div>
            <h3 className="text-lg font-semibold text-[#0B0F1A]">{analysis.caseName}</h3>
            <p className="mt-1 text-sm text-[#9CA3AF]">
              {analysis.agency} • {analysis.editalNumber}
            </p>
          </div>

          {/* Object */}
          {opportunity?.procurementObject && (
            <p className="text-sm leading-relaxed text-[#475467]">
              {opportunity.procurementObject.length > 200
                ? `${opportunity.procurementObject.slice(0, 200)}...`
                : opportunity.procurementObject}
            </p>
          )}

          {/* Metrics row */}
          <div className="flex flex-wrap gap-4 text-sm">
            <div>
              <span className="text-[#9CA3AF]">Sessão: </span>
              <span className="font-medium text-[#0B0F1A]">
                {formatDateTime(analysis.sessionDate)}
              </span>
            </div>
            
            {typeof opportunity?.commercialScore === "number" && (
              <div>
                <span className="text-[#9CA3AF]">Score: </span>
                <span className="font-semibold text-[#0B0F1A]">
                  {opportunity.commercialScore}/100
                </span>
              </div>
            )}
            
            {opportunity?.estimatedTotalValueCents && (
              <div>
                <span className="text-[#9CA3AF]">Valor estimado: </span>
                <span className="font-medium text-[#0B0F1A]">
                  {formatCurrencyBRL(opportunity.estimatedTotalValueCents)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right side - status indicators */}
        <div className="flex shrink-0 flex-col items-end gap-2">
          <StatusBadge status={analysis.overallRisk} />
          <StatusBadge status={analysis.status} />
          {executiveStatus && (
            <ExecutiveStatusBadge status={executiveStatus} />
          )}
        </div>
      </div>

      {/* Recommendation */}
      {opportunity?.commercialRecommendation && (
        <div className="mt-4 rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] p-3">
          <p className="text-xs font-medium text-[#9CA3AF]">RECOMENDAÇÃO</p>
          <p className="mt-1 text-sm leading-relaxed text-[#475467]">
            {opportunity.commercialRecommendation}
          </p>
        </div>
      )}
    </Link>
  );
}

function ExecutiveStatusBadge({
  status
}: {
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR";
}) {
  const config = {
    PRIORIZAR: {
      label: "Priorizar",
      className: "bg-[#D1FAE5] text-[#16A34A]"
    },
    ENTRAR_COM_CAUTELA: {
      label: "Entrar com cautela",
      className: "bg-[#FEF3C7] text-[#D97706]"
    },
    NAO_PRIORIZAR: {
      label: "Não priorizar",
      className: "bg-[#FEE2E2] text-[#DC2626]"
    }
  };

  const item = config[status];

  return (
    <div
      className={`rounded-md px-2.5 py-1 text-xs font-semibold ${item.className}`}
    >
      {item.label}
    </div>
  );
}
