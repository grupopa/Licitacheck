import type { Route } from "next";
import Link from "next/link";
import { ArrowRight, Search, ShieldAlert } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  MetricCard,
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { listCompetitorAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function AnalysesPage() {
  const user = await requireCurrentUser();
  const canAccessCompetitor = user.subscription.plan.key !== "FREE_TRIAL";
  const analyses = await listCompetitorAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const total = analyses.length;
  const highRisk = analyses.filter((analysis) => analysis.overallRisk === "HIGH").length;
  const withReports = analyses.filter((analysis) => analysis.generatedReports.length > 0).length;
  const pending = analyses.filter((analysis) => analysis.status === "PENDING_REVIEW").length;

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Avaliar"
        title="Análises de concorrentes"
        description="Auditoria por CNPJ com evidências documentais, sinais de risco e recomendação operacional."
        actions={
          <Button asChild className="bg-[#22C55E] text-white hover:bg-[#16A34A]">
            <Link href={canAccessCompetitor ? "/analyses/new" : "/opportunities/new"} className="gap-2">
              {canAccessCompetitor ? "Novo concorrente" : "Nova oportunidade"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Casos ativos" value={String(total)} hint="Auditorias cadastradas" />
        <MetricCard
          label="Risco alto"
          value={String(highRisk)}
          hint="Demandam validação imediata"
          tone={highRisk > 0 ? "danger" : "neutral"}
        />
        <MetricCard
          label="Pendentes"
          value={String(pending)}
          hint="Esperando revisão"
          tone={pending > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Com relatório"
          value={String(withReports)}
          hint="Prontos para decisão executiva"
          tone={withReports > 0 ? "success" : "neutral"}
        />
      </div>

      <SectionCard
        title="Fila de auditoria"
        subtitle="Estrutura orientada a risco para leitura de concorrentes."
      >
        {analyses.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nenhuma análise de concorrente encontrada"
            description="Abra um novo caso para iniciar auditoria de CNPJ com evidências."
          />
        ) : (
          <div className="space-y-3">
            {analyses.map((analysis) => (
              <Link
                key={analysis.id}
                href={`/analyses/${analysis.id}` as Route}
                className="block rounded-lg border border-[#E5E7EB] bg-white px-4 py-4 transition-colors hover:bg-[#F8FAFC]"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <h3 className="text-base font-semibold text-[#0B0F1A]">{analysis.caseName}</h3>
                    <p className="text-sm text-[#475467]">
                      {analysis.agency} | Edital {analysis.editalNumber}
                    </p>
                    <p className="text-sm text-[#475467]">
                      {analysis.companyCheck?.companyName ?? "Empresa não consolidada"} |{" "}
                      {formatCompanyIdentifier(analysis.competitorCnpj)}
                    </p>
                    <p className="text-xs text-[#9CA3AF]">
                      Sessão {formatDateTime(analysis.sessionDate)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={analysis.status} />
                    <StatusBadge status={analysis.overallRisk} />
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-xs font-semibold text-[#92400E]">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {analysis.generatedReports.length > 0 ? "Com relatório" : "Sem relatório"}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </SectionCard>
    </WorkspacePage>
  );
}
