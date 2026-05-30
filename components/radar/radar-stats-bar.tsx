"use client";

import { useMemo } from "react";
import {
  Banknote,
  Gauge,
  Target,
  Timer,
  TrendingUp
} from "lucide-react";

import { cn } from "@/lib/utils";
import { formatCurrency, formatInteger } from "./radar-utils";
import type { RadarOpportunity, RadarSearchResponse } from "./radar-types";

type RadarStatsBarProps = {
  response: RadarSearchResponse;
  visibleItems: RadarOpportunity[];
  className?: string;
};

export function RadarStatsBar({ response, visibleItems, className }: RadarStatsBarProps) {
  const stats = useMemo(() => {
    const totalItems = response.total ?? 0;
    const visibleCount = visibleItems.length;

    const withValue = visibleItems.filter((i) => i.estimatedValue != null && i.estimatedValue > 0);
    const totalEstimatedValue = withValue.reduce((sum, i) => sum + (i.estimatedValue ?? 0), 0);

    const openItems = visibleItems.filter((i) => {
      if (!i.closingAt) return true;
      return new Date(i.closingAt) > new Date();
    });

    const closingSoon = visibleItems.filter((i) => {
      if (!i.closingAt) return false;
      const diff = new Date(i.closingAt).getTime() - Date.now();
      return diff > 0 && diff < 48 * 60 * 60 * 1000;
    });

    const highValue = visibleItems.filter(
      (i) => i.estimatedValue != null && i.estimatedValue >= 1_000_000
    );

    const avgConfidence = visibleItems.length > 0
      ? visibleItems.reduce((sum, i) => sum + (i.decisionConfidence ?? 50), 0) / visibleItems.length
      : 0;

    return {
      totalItems,
      visibleCount,
      totalEstimatedValue,
      openCount: openItems.length,
      closingSoonCount: closingSoon.length,
      highValueCount: highValue.length,
      avgConfidence: Math.round(avgConfidence)
    };
  }, [response, visibleItems]);

  if (stats.visibleCount === 0 && stats.totalItems === 0) return null;

  const cards = [
    {
      label: "Oportunidades",
      value: formatInteger(stats.totalItems),
      sub: `${stats.openCount} em prazo`,
      icon: Target,
      color: "text-blue-400",
      bg: "bg-blue-500/10"
    },
    {
      label: "Valor estimado",
      value: formatCurrency(stats.totalEstimatedValue),
      sub: `${stats.highValueCount} acima de R\$ 1M`,
      icon: Banknote,
      color: "text-emerald-400",
      bg: "bg-emerald-500/10"
    },
    {
      label: "Confiança média",
      value: `${stats.avgConfidence}%`,
      sub: `${stats.visibleCount} resultados visíveis`,
      icon: Gauge,
      color: "text-violet-400",
      bg: "bg-violet-500/10"
    },
    {
      label: "Encerrando em 48h",
      value: String(stats.closingSoonCount),
      sub: stats.closingSoonCount > 0 ? "Correm risco" : "Nenhum crítico",
      icon: Timer,
      color: stats.closingSoonCount > 0 ? "text-amber-400" : "text-muted-foreground",
      bg: stats.closingSoonCount > 0 ? "bg-amber-500/10" : "bg-slate-500/10"
    }
  ];

  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-4", className)}>
      {cards.map((card) => (
        <div
          key={card.label}
          className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 transition-colors hover:border-white/[0.12]"
        >
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {card.label}
              </p>
              <p className="text-2xl font-bold tracking-tight text-foreground">
                {card.value}
              </p>
              <p className="text-xs text-muted-foreground">
                {card.sub}
              </p>
            </div>
            <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", card.bg)}>
              <card.icon className={cn("h-5 w-5", card.color)} />
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />
        </div>
      ))}
    </div>
  );
}

type RadarCategoryBreakdownProps = {
  items: RadarOpportunity[];
  selectedCategory?: string | null;
  className?: string;
  onSelectCategory?: (categoryName: string) => void;
};

export function RadarCategoryBreakdown({ items, selectedCategory, className, onSelectCategory }: RadarCategoryBreakdownProps) {
  const categories = useMemo(() => {
    const map = new Map<string, { count: number; totalValue: number }>();

    for (const item of items) {
      const cat = item.objectCategory || item.modality || "Outros";
      const existing = map.get(cat) ?? { count: 0, totalValue: 0 };
      existing.count++;
      existing.totalValue += item.estimatedValue ?? 0;
      map.set(cat, existing);
    }

    return Array.from(map.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [items]);

  if (categories.length === 0) return null;

  const maxCount = Math.max(...categories.map((c) => c.count));

  return (
    <div className={cn("space-y-3", className)}>
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Categorias
      </p>
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat.name}
            type="button"
            onClick={() => onSelectCategory?.(cat.name)}
            className={cn(
              "group relative overflow-hidden rounded-xl border px-3 py-2 transition-all cursor-pointer hover:bg-white/[0.06]",
              selectedCategory === cat.name
                ? "border-blue-500/40 bg-blue-500/10"
                : "border-white/[0.06] bg-white/[0.03] hover:border-white/[0.12]"
            )}
          >
            <div
              className="absolute inset-y-0 left-0 bg-blue-500/10 transition-all group-hover:bg-blue-500/15"
              style={{ width: `${(cat.count / maxCount) * 100}%` }}
            />
            <div className="relative z-10 flex items-center gap-2">
              <span className="text-sm font-medium text-foreground truncate max-w-[160px]">
                {cat.name}
              </span>
              <span className="text-xs font-semibold text-blue-400 whitespace-nowrap">
                {cat.count}
              </span>
              {cat.totalValue > 0 && (
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {formatCurrency(cat.totalValue)}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
