"use client";

import { KpiGrid } from "@/components/dashboard/kpi-cards";
import { DecisionDonutChart } from "@/components/dashboard/decision-donut-chart";
import { RecommendationList } from "@/components/dashboard/recommendation-list";
import { LicitacoesTable } from "@/components/dashboard/licitacoes-table";
import type { RecommendationItem } from "@/components/dashboard/recommendation-list";
import type { LicitacaoRow } from "@/components/dashboard/licitacoes-table";

type DashboardOverviewProps = {
  analisadas: number;
  participar: number;
  naoParticipar: number;
  emAnalise: number;
  recommendations: RecommendationItem[];
  licitacoes: LicitacaoRow[];
};

export function DashboardOverview({
  analisadas,
  participar,
  naoParticipar,
  emAnalise,
  recommendations,
  licitacoes
}: DashboardOverviewProps) {
  return (
    <div className="space-y-6 p-6">
      <KpiGrid
        analisadas={analisadas}
        participar={participar}
        naoParticipar={naoParticipar}
        emAnalise={emAnalise}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <DecisionDonutChart
            participar={participar}
            naoParticipar={naoParticipar}
            emAnalise={emAnalise}
          />
        </div>
        <div className="lg:col-span-2">
          <RecommendationList items={recommendations} />
        </div>
      </div>

      <LicitacoesTable rows={licitacoes} />
    </div>
  );
}
