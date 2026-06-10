"use client";

import { useMemo } from "react";
import {
  Banknote,
  Gauge,
  Target,
  Timer,
  TrendingUp,
  AlertTriangle,
  Sparkles,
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

    const prioritizeCount = visibleItems.filter(
      (i) => i.decisionAction === "PRIORIZAR"
    ).length;

    return {
      totalItems,
      visibleCount,
      totalEstimatedValue,
      openCount: openItems.length,
      closingSoonCount: closingSoon.length,
      highValueCount: highValue.length,
      avgConfidence: Math.round(avgConfidence),
      prioritizeCount
    };
  }, [response, visibleItems]);

  if (stats.visibleCount === 0 && stats.totalItems === 0) return null;

  const confidencePercent = stats.avgConfidence;
  const urgencyPercent = stats.visibleCount > 0
    ? Math.round((stats.closingSoonCount / stats.visibleCount) * 100)
    : 0;

  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-4", className)}>
      {/* Oportunidades */}
      <div className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br from-blue-500/[0.08] to-blue-600/[0.03] p-4 transition-all hover:border-blue-500/20 hover:shadow-[0_8px_30px_-12px_rgba(59,130,246,0.3)]">
        <div className="flex items-start justify-between">
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold tracking-[0.15em] uppercase text-blue-300/70">
              Oportunidades
            </p>
            <p className="text-3xl font-black tracking-tight text-foreground tabular-nums">
              {formatInteger(stats.totalItems)}
            </p>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-300">
                <Sparkles className="h-2.5 w-2.5" />
                {stats.prioritizeCount} prioritárias
              </span>
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15">
            <Target className="h-5 w-5 text-blue-400" />
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-blue-500/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-blue-400 transition-all duration-700"
            style={{ width: `${Math.min(100, (stats.openCount / Math.max(stats.totalItems, 1)) * 100)}%` }}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-blue-300/60">
          {stats.openCount} em prazo · {stats.totalItems - stats.openCount} encerradas
        </p>
      </div>

      {/* Valor estimado */}
      <div className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br from-emerald-500/[0.08] to-emerald-600/[0.03] p-4 transition-all hover:border-emerald-500/20 hover:shadow-[0_8px_30px_-12px_rgba(16,185,129,0.3)]">
        <div className="flex items-start justify-between">
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold tracking-[0.15em] uppercase text-emerald-300/70">
              Valor estimado
            </p>
            <p className="text-2xl font-black tracking-tight text-foreground tabular-nums">
              {formatCurrency(stats.totalEstimatedValue)}
            </p>
            <div className="flex items-center gap-1.5">
              {stats.highValueCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <TrendingUp className="h-2.5 w-2.5" />
                  {stats.highValueCount} acima de R$ 1M
                </span>
              )}
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15">
            <Banknote className="h-5 w-5 text-emerald-400" />
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 h-1.5 overflow-hidden rounded-full bg-emerald-500/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400"
              style={{ width: `${Math.min(100, (stats.highValueCount / Math.max(stats.visibleCount, 1)) * 100)}%` }}
            />
          </div>
          <span className="text-[10px] font-semibold text-emerald-400/70">
            {stats.highValueCount}/{stats.visibleCount}
          </span>
        </div>
      </div>

      {/* Confiança média */}
      <div className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br from-violet-500/[0.08] to-violet-600/[0.03] p-4 transition-all hover:border-violet-500/20 hover:shadow-[0_8px_30px_-12px_rgba(139,92,246,0.3)]">
        <div className="flex items-start justify-between">
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold tracking-[0.15em] uppercase text-violet-300/70">
              Confiança IA
            </p>
            <div className="flex items-baseline gap-1">
              <p className="text-3xl font-black tracking-tight text-foreground tabular-nums">
                {confidencePercent}
              </p>
              <span className="text-sm font-bold text-violet-400">%</span>
            </div>
            <p className="text-[11px] text-violet-300/60">
              {confidencePercent >= 70 ? "Alta confiabilidade" : confidencePercent >= 40 ? "Confiança moderada" : "Baixa confiança"}
            </p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/15">
            <Gauge className="h-5 w-5 text-violet-400" />
          </div>
        </div>
        <div className="mt-3 flex gap-1">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className={cn(
                "h-2 flex-1 rounded-full transition-all duration-500",
                i < Math.round(confidencePercent / 10)
                  ? "bg-gradient-to-r from-violet-500 to-violet-400"
                  : "bg-violet-500/10"
              )}
            />
          ))}
        </div>
      </div>

      {/* Encerrando em 48h */}
      <div className={cn(
        "group relative overflow-hidden rounded-2xl border p-4 transition-all",
        stats.closingSoonCount > 0
          ? "border-amber-500/20 bg-gradient-to-br from-amber-500/[0.1] to-amber-600/[0.04] hover:border-amber-500/30 hover:shadow-[0_8px_30px_-12px_rgba(245,158,11,0.3)]"
          : "border-white/[0.06] bg-white/[0.03]"
      )}>
        <div className="flex items-start justify-between">
          <div className="space-y-1.5">
            <p className={cn(
              "text-[10px] font-bold tracking-[0.15em] uppercase",
              stats.closingSoonCount > 0 ? "text-amber-300/70" : "text-muted-foreground"
            )}>
              Encerrando em 48h
            </p>
            <div className="flex items-baseline gap-1">
              <p className={cn(
                "text-3xl font-black tracking-tight tabular-nums",
                stats.closingSoonCount > 0 ? "text-amber-200" : "text-foreground"
              )}>
                {stats.closingSoonCount}
              </p>
            </div>
            {stats.closingSoonCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                <AlertTriangle className="h-2.5 w-2.5" />
                Ação urgente
              </span>
            ) : (
              <p className="text-[11px] text-muted-foreground">Nenhuma crítica</p>
            )}
          </div>
          <div className={cn(
            "flex h-11 w-11 items-center justify-center rounded-xl",
            stats.closingSoonCount > 0 ? "bg-amber-500/15" : "bg-slate-500/10"
          )}>
            <Timer className={cn("h-5 w-5", stats.closingSoonCount > 0 ? "text-amber-400" : "text-muted-foreground")} />
          </div>
        </div>
        {stats.closingSoonCount > 0 && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-amber-500/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400 animate-pulse"
              style={{ width: `${Math.min(100, urgencyPercent)}%` }}
            />
          </div>
        )}
      </div>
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
    <div className={cn("space-y-2.5", className)}>
      <p className="text-[10px] font-bold tracking-[0.15em] uppercase text-muted-foreground">
        Categorias
      </p>
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => {
          const isSelected = selectedCategory === cat.name;
          const percent = Math.round((cat.count / maxCount) * 100);
          return (
            <button
              key={cat.name}
              type="button"
              onClick={() => onSelectCategory?.(cat.name)}
              className={cn(
                "group relative overflow-hidden rounded-xl border px-3 py-2 transition-all cursor-pointer",
                isSelected
                  ? "border-blue-500/40 bg-blue-500/15 shadow-[0_4px_15px_-4px_rgba(59,130,246,0.4)]"
                  : "border-white/[0.06] bg-white/[0.03] hover:border-white/[0.12] hover:bg-white/[0.06]"
              )}
            >
              <div
                className={cn(
                  "absolute inset-y-0 left-0 transition-all duration-300",
                  isSelected ? "bg-blue-500/15" : "bg-blue-500/8 group-hover:bg-blue-500/12"
                )}
                style={{ width: `${percent}%` }}
              />
              <div className="relative z-10 flex items-center gap-2">
                <span className={cn(
                  "text-sm font-medium truncate max-w-[160px]",
                  isSelected ? "text-blue-200" : "text-foreground"
                )}>
                  {cat.name}
                </span>
                <span className={cn(
                  "text-xs font-bold rounded-full px-1.5 py-0.5 min-w-[20px] text-center",
                  isSelected ? "bg-blue-500/25 text-blue-200" : "bg-white/[0.08] text-blue-400"
                )}>
                  {cat.count}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
