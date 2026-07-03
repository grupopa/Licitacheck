"use client";

import { memo, useMemo } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from "recharts";
import { BarChart3, PieChart as PieChartIcon, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "./radar-utils";
import type { RadarOpportunity } from "./radar-types";

type RadarDashboardChartsProps = {
  items: RadarOpportunity[];
  className?: string;
};

const CHART_COLORS = [
  "#3B82F6", "#10B981", "#8B5CF6", "#F59E0B",
  "#EF4444", "#06B6D4", "#EC4899", "#84CC16",
];

function shortenModality(modality: string | null): string {
  if (!modality) return "Outros";
  if (modality.includes("Pregão")) return "Pregão";
  if (modality.includes("Dispensa")) return "Dispensa";
  if (modality.includes("Concorr")) return "Concorrência";
  if (modality.includes("Inexig")) return "Inexigibilidade";
  if (modality.includes("Credenci")) return "Credenciamento";
  if (modality.includes("Leilão") || modality.includes("Leilao")) return "Leilão";
  return modality.length > 16 ? modality.slice(0, 14) + "..." : modality;
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-white/10 bg-[#0B1728] px-3 py-2 shadow-xl">
      <p className="text-xs font-semibold text-foreground">{label}</p>
      {payload.map((entry: any, i: number) => (
        <p key={i} className="text-xs text-muted-foreground">
          {entry.name}: {typeof entry.value === "number" && entry.value > 1000
            ? formatCurrency(entry.value)
            : entry.value}
        </p>
      ))}
    </div>
  );
};

export const RadarDashboardCharts = memo(function RadarDashboardCharts({ items, className }: RadarDashboardChartsProps) {
  const modalityData = useMemo(() => {
    const map = new Map<string, { count: number; totalValue: number }>();
    for (const item of items) {
      const key = shortenModality(item.modality);
      const existing = map.get(key) ?? { count: 0, totalValue: 0 };
      existing.count++;
      existing.totalValue += item.estimatedValue ?? 0;
      map.set(key, existing);
    }
    return Array.from(map.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [items]);

  const stateData = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const uf = item.uf || "Não informado";
      map.set(uf, (map.get(uf) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [items]);

  const deadlineData = useMemo(() => {
    const now = new Date();
    const buckets: Record<string, number> = {
      "Hoje": 0,
      "1-3 dias": 0,
      "4-7 dias": 0,
      "8-14 dias": 0,
      "15-30 dias": 0,
      "30+ dias": 0,
    };
    for (const item of items) {
      if (!item.closingAt) continue;
      const diff = new Date(item.closingAt).getTime() - now.getTime();
      if (diff <= 0) continue;
      const days = diff / (1000 * 60 * 60 * 24);
      if (days <= 1) buckets["Hoje"]++;
      else if (days <= 3) buckets["1-3 dias"]++;
      else if (days <= 7) buckets["4-7 dias"]++;
      else if (days <= 14) buckets["8-14 dias"]++;
      else if (days <= 30) buckets["15-30 dias"]++;
      else buckets["30+ dias"]++;
    }
    return Object.entries(buckets).map(([name, count]) => ({ name, count }));
  }, [items]);

  const totalValue = useMemo(
    () => items.reduce((sum, i) => sum + (i.estimatedValue ?? 0), 0),
    [items]
  );

  if (items.length === 0) return null;

  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {/* Modalidade chart */}
      <div className="rounded-2xl border border-white/[0.06] bg-card/[0.03] p-4">
        <div className="flex items-center gap-2 mb-3">
          <BarChart3 className="h-4 w-4 text-blue-400" />
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Por Modalidade
          </p>
        </div>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={modalityData} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10, fill: "#94a3b8" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "#94a3b8" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="count" name="Oportunidades" radius={[4, 4, 0, 0]}>
              {modalityData.map((_, i) => (
                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} fillOpacity={0.8} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Prazos chart */}
      <div className="rounded-2xl border border-white/[0.06] bg-card/[0.03] p-4">
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp className="h-4 w-4 text-amber-400" />
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Prazos de Encerramento
          </p>
        </div>
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={deadlineData} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10, fill: "#94a3b8" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "#94a3b8" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <defs>
              <linearGradient id="deadlineGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity={0.3} />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="count"
              name="Encerramentos"
              stroke="#F59E0B"
              fill="url(#deadlineGradient)"
              strokeWidth={2}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Estado distribution */}
      <div className="rounded-2xl border border-white/[0.06] bg-card/[0.03] p-4">
        <div className="flex items-center gap-2 mb-3">
          <PieChartIcon className="h-4 w-4 text-emerald-400" />
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Por Estado
          </p>
        </div>
        <div className="flex items-center gap-4">
          <ResponsiveContainer width="50%" height={180}>
            <PieChart>
              <Pie
                data={stateData.slice(0, 6)}
                cx="50%"
                cy="50%"
                innerRadius={40}
                outerRadius={70}
                paddingAngle={2}
                dataKey="value"
              >
                {stateData.slice(0, 6).map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} fillOpacity={0.8} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="flex-1 space-y-1.5">
            {stateData.slice(0, 5).map((state, i) => (
              <div key={state.name} className="flex items-center gap-2 text-xs">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }}
                />
                <span className="font-medium text-foreground">{state.name}</span>
                <span className="ml-auto text-muted-foreground">{state.value}</span>
              </div>
            ))}
            {stateData.length > 5 && (
              <p className="text-[10px] text-muted-foreground">
                +{stateData.length - 5} outros estados
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
