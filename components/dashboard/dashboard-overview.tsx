"use client";

import { KpiGrid } from "@/components/dashboard/kpi-cards";
import { DecisionDonutChart } from "@/components/dashboard/decision-donut-chart";
import { RecommendationList } from "@/components/dashboard/recommendation-list";
import { LicitacoesTable } from "@/components/dashboard/licitacoes-table";
import type { RecommendationItem } from "@/components/dashboard/recommendation-list";
import type { LicitacaoRow } from "@/components/dashboard/licitacoes-table";

type DashboardOverviewProps = {
  analisadas: number;
  oportunidades: number;
  participar: number;
  naoParticipar: number;
  recommendations: RecommendationItem[];
  licitacoes: LicitacaoRow[];
};

export function DashboardOverview({
  analisadas,
  oportunidades,
  participar,
  naoParticipar,
  recommendations,
  licitacoes
}: DashboardOverviewProps) {
  return (
    <div className="space-y-6 p-6">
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
          <DecisionDonutChart
            participar={participar}
            naoParticipar={naoParticipar}
          />
        </div>
        <div className="lg:col-span-2">
          <RecommendationList items={recommendations} />
        </div>
      </div>

      {/* Table */}
      <LicitacoesTable rows={licitacoes} />
    </div>
  );
}
