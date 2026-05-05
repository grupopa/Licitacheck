import { GreetingBanner } from "@/components/dashboard/greeting-banner";
import { KpiGrid } from "@/components/dashboard/kpi-cards";
import { DecisionDonutChart } from "@/components/dashboard/decision-donut-chart";
import { RecommendationList } from "@/components/dashboard/recommendation-list";
import { LicitacoesTable } from "@/components/dashboard/licitacoes-table";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { requireCurrentUser } from "@/server/auth/session";
import { createRouteMemoryCache, getSharedRouteCache, setSharedRouteCache } from "@/server/http/route-cache";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import type { RecommendationItem } from "@/components/dashboard/recommendation-list";
import type { LicitacaoRow } from "@/components/dashboard/licitacoes-table";
import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";

export const dynamic = "force-dynamic";

type AnalysisItem = Awaited<ReturnType<typeof listOpportunityAnalyses>>[number];

const homeCache = createRouteMemoryCache<AnalysisItem[]>({ maxEntries: 200 });
const homeCacheTtlMs = 30 * 1000;

export default async function HomePage() {
  const user = await requireCurrentUser();

  const cacheKey = `home:v1:${user.id}`;
  const cachedItems = await getSharedRouteCache({ memoryCache: homeCache, key: cacheKey });
  const analyses = cachedItems?.value ?? await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!cachedItems) {
    void setSharedRouteCache({ memoryCache: homeCache, key: cacheKey, value: analyses, ttlMs: homeCacheTtlMs });
  }

  // KPI counts
  const participar = analyses.filter(
    (a) => a.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  ).length;
  const naoParticipar = analyses.filter(
    (a) => a.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
  ).length;
  const analisadas = analyses.length;
  const oportunidades = participar;

  // Recommendations (last 8 with decision)
  const recommendations: RecommendationItem[] = analyses
    .filter((a) => a.opportunityAssessment?.executiveStatus != null)
    .slice(0, 8)
    .map((a) => ({
      id: a.id,
      badge:
        a.opportunityAssessment?.executiveStatus === "PRIORIZAR"
          ? "PARTICIPAR"
          : "NAO_PARTICIPAR",
      title: a.caseName,
      agency: a.agency ?? "—",
      location: a.opportunityAssessment?.procurementObject?.slice(0, 40) ?? "—",
      value: a.opportunityAssessment?.estimatedTotalValueCents
        ? new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency: "BRL",
            maximumFractionDigits: 0
          }).format(a.opportunityAssessment.estimatedTotalValueCents / 100)
        : "—"
    }));

  // Table (last 10)
  const licitacoes: LicitacaoRow[] = analyses.slice(0, 10).map((a) => {
    const status = a.opportunityAssessment?.executiveStatus;
    const recomendacao =
      status === "PRIORIZAR"
        ? "PARTICIPAR"
        : status === "NAO_PRIORIZAR"
          ? "NAO_PARTICIPAR"
          : "PENDENTE";

    return {
      id: a.id,
      modalidade: a.editalNumber?.split("/")[0] ?? "Pregão",
      numero: a.editalNumber ?? "—",
      orgao: a.agency ?? "—",
      objeto: a.opportunityAssessment?.procurementObject ?? a.caseName,
      valorEstimado: a.opportunityAssessment?.estimatedTotalValueCents
        ? new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency: "BRL",
            maximumFractionDigits: 0
          }).format(a.opportunityAssessment.estimatedTotalValueCents / 100)
        : "—",
      abertura:
        resolveOpportunityDisplaySessionDate(a) ??
        new Date(a.sessionDate).toLocaleDateString("pt-BR"),
      recomendacao
    };
  });

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <div className="space-y-6 p-6">
        {/* Greeting + CTA */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <GreetingBanner userName={user.name} />
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8]"
          >
            <LayoutDashboard className="h-4 w-4" />
            Ir para o Pipeline
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {/* KPI Cards */}
        <KpiGrid
          analisadas={analisadas}
          oportunidades={oportunidades}
          participar={participar}
          naoParticipar={naoParticipar}
        />

        {/* Chart + Recommendations */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-1">
            <DecisionDonutChart participar={participar} naoParticipar={naoParticipar} />
          </div>
          <div className="lg:col-span-2">
            <RecommendationList items={recommendations} />
          </div>
        </div>

        {/* Table */}
        <LicitacoesTable rows={licitacoes} />
      </div>
    </WorkspacePage>
  );
}
