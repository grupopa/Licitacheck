import type { Route } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { HorizontalBarChart, type BarChartData } from "@/components/shared/charts";
import { CHART_COLORS } from "@/components/shared/charts";
import type { OpportunityPipelineStage } from "@prisma/client";

const stageConfig: Record<
  OpportunityPipelineStage,
  { label: string; color: string }
> = {
  NOVA_OPORTUNIDADE: { label: "Novas", color: CHART_COLORS.info },
  EM_TRIAGEM: { label: "Triagem", color: CHART_COLORS.warning },
  EM_ANALISE: { label: "Em análise", color: CHART_COLORS.primary },
  APROVADA: { label: "Aprovadas", color: CHART_COLORS.success },
  DESCARTADA: { label: "Descartadas", color: CHART_COLORS.neutral },
  ACOMPANHAMENTO: { label: "Acompanhando", color: "#06B6D4" },
  GANHA: { label: "Ganhas", color: "#16A34A" },
  FAILED: { label: "Falhas", color: "#DC2626" },
  PROPOSTA_ENVIADA: { label: "Proposta Enviada", color: "#8B5CF6" },
  RESULTADO_LICITACAO: { label: "Resultado", color: "#EC4899" },
  EM_ENTREGA: { label: "Em Entrega", color: "#F59E0B" },
  CONTRATADA: { label: "Contratada", color: "#10B981" },
  HOMOLOGADA: { label: "Homologada", color: "#3B82F6" },
  FINALIZADA: { label: "Finalizada", color: "#6B7280" },
  PERDIDA: { label: "Perdida", color: "#EF4444" },
};

interface StatusSummaryData {
  stage: OpportunityPipelineStage;
  count: number;
}

export function StatusSummarySection({
  data,
  totalAnalyses = 0,
}: {
  data: StatusSummaryData[];
  totalAnalyses?: number;
}) {
  const chartData: BarChartData[] = data
    .filter((d) => d.count > 0)
    .map((d) => {
      const config = stageConfig[d.stage];
      return {
        label: config?.label ?? d.stage,
        value: d.count,
        color: config?.color ?? CHART_COLORS.neutral,
      };
    })
    .sort((a, b) => b.value - a.value);

  if (chartData.length === 0) {
    return null;
  }

  const total = chartData.reduce((sum, d) => sum + d.value, 0);

  return (
    <section className="content-card">
      <div className="content-card-header">
        <div>
          <p className="panel-label">Pipeline</p>
          <h2 className="mt-1 text-lg font-semibold text-foreground">
            Resumo por status
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {total} {total === 1 ? "licitação" : "licitações"} no pipeline ·{" "}
            {totalAnalyses > 0 ? `${totalAnalyses} ${totalAnalyses === 1 ? "análise" : "análises"} no mês` : ""}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={"/opportunities" as Route}>Abrir pipeline</Link>
        </Button>
      </div>
      <div className="content-card-body">
        <HorizontalBarChart data={chartData} height={Math.max(160, chartData.length * 40)} />
      </div>
    </section>
  );
}
