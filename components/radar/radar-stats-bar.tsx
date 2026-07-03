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
  MousePointerClick,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { formatCurrency, formatInteger } from "./radar-utils";
import type { RadarOpportunity, RadarSearchResponse } from "./radar-types";

/**
 * Normaliza um score de confiança para exibição: nunca negativo e sem casas
 * decimais. Mantém o valor real (não reescala), apenas aplica piso em 0 e
 * trunca a fração.
 */
export function normalizeRadarConfidenceDisplay(value: number): number {
  return Math.max(0, Math.floor(value));
}

type RadarStatsBarProps = {
  response: RadarSearchResponse;
  visibleItems: RadarOpportunity[];
  className?: string;
  onOpenClosingSoon?: () => void;
  onHighConfidence?: () => void;
  onHighValue?: () => void;
  onOpenAll?: () => void;
};

export function RadarStatsBar({
  response,
  visibleItems,
  className,
  onOpenClosingSoon,
  onHighConfidence,
  onHighValue,
  onOpenAll,
}: RadarStatsBarProps) {
  const stats = useMemo(() => {
    const totalItems = response.total ?? 0;
    const apiStats = response.stats;

    if (apiStats) {
      // Nível 1: universo filtrado (API/IA)
      const totalEstimatedValue = apiStats.totalEstimatedValue;
      const openCount = apiStats.openCount;
      const closingSoonCount = apiStats.closingSoonCount;
      const highValueCount = apiStats.highValueCount;
      const prioritizeCountFromApi = apiStats.prioritizeCount;
      const avgConfidenceFromApi =
        typeof apiStats.avgDecisionConfidence === "number" &&
        Number.isFinite(apiStats.avgDecisionConfidence)
          ? Math.round(apiStats.avgDecisionConfidence)
          : null;

      // Nível 2: fallback de amostra da página quando API não fornece sinal
      const pagePrioritize = visibleItems.filter((i) => i.decisionAction === "PRIORIZAR").length;
      const pageConfidenceValues = visibleItems
        .map((i) => i.decisionConfidence)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      const avgConfidenceFromPage = pageConfidenceValues.length > 0
        ? Math.round(pageConfidenceValues.reduce((a, b) => a + b, 0) / pageConfidenceValues.length)
        : 0;

      return {
        totalItems,
        totalEstimatedValue,
        openCount,
        closingSoonCount,
        highValueCount,
        prioritizeCount: prioritizeCountFromApi > 0 ? prioritizeCountFromApi : pagePrioritize,
        avgConfidence: avgConfidenceFromApi ?? avgConfidenceFromPage,
        confidenceSampleSize:
          avgConfidenceFromApi != null
            ? Math.max(1, openCount)
            : pageConfidenceValues.length,
        source: "api+page" as const,
      };
    }

    // Fallback: comportamento atual (página) — não quebra se stats não vier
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

    const confidenceValues = visibleItems
      .map((i) => i.decisionConfidence)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const avgConfidence = visibleItems.length > 0
      ? Math.round(confidenceValues.reduce((sum, v) => sum + v, 0) / visibleItems.length)
      : 0;

    const prioritizeCount = visibleItems.filter((i) => i.decisionAction === "PRIORIZAR").length;

    return {
      totalItems,
      totalEstimatedValue,
      openCount: openItems.length,
      closingSoonCount: closingSoon.length,
      highValueCount: highValue.length,
      avgConfidence,
      prioritizeCount,
      confidenceSampleSize: confidenceValues.length,
      source: "page" as const,
    };
  }, [response, visibleItems]);

  const confidencePercent = normalizeRadarConfidenceDisplay(stats.avgConfidence);
  const confidenceLabel = confidencePercent >= 70
    ? "Alta confiabilidade"
    : confidencePercent >= 40
      ? "Confiança moderada"
      : "Baixa confiança";

  // Badge de amostra quando confiança é calculada sobre menos itens que o total
  const showConfidenceSample = stats.source === "api+page" &&
    stats.confidenceSampleSize > 0 &&
    stats.confidenceSampleSize < stats.totalItems;

  const urgencyPercent = stats.totalItems > 0
    ? Math.round((stats.closingSoonCount / stats.totalItems) * 100)
    : 0;

  const hasClickHandlers = onOpenClosingSoon || onHighConfidence || onHighValue || onOpenAll;

  const renderCard = (
    title: string,
    value: React.ReactNode,
    badge: React.ReactNode,
    icon: React.ReactNode,
    iconBg: string,
    progressBar: React.ReactNode,
    subtitle: React.ReactNode,
    cardClassName: string,
    onClick?: () => void,
    ariaLabel?: string
  ) => {
    const cardContent = (
      <div
        className={cn(
          "group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-gradient-to-br p-4 transition-all",
          cardClassName,
          onClick && "cursor-pointer hover:scale-[1.01] hover:border-blue-500/20 hover:shadow-[0_8px_30px_-12px_rgba(59,130,246,0.3)] focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        )}
      >
        {onClick && (
          <div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100">
            <MousePointerClick className="h-3.5 w-3.5 text-blue-400" />
          </div>
        )}
        <div className="flex items-start justify-between">
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold tracking-[0.15em] uppercase text-blue-300/70">
              {title}
            </p>
            {value}
            {badge && <div className="flex items-center gap-1.5">{badge}</div>}
            {subtitle && <p className="text-[11px] text-blue-300/60">{subtitle}</p>}
          </div>
          <div className={cn("flex h-11 w-11 items-center justify-center rounded-xl", iconBg)}>
            <span className="text-blue-400">{icon}</span>
          </div>
        </div>
        {progressBar}
      </div>
    );

    if (onClick) {
      return (
        <button
          type="button"
          onClick={onClick}
          aria-label={ariaLabel}
          className="w-full text-left"
        >
          {cardContent}
        </button>
      );
    }

    return cardContent;
  };

  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-4", className)}>
      {/* Oportunidades */}
      {renderCard(
        "Oportunidades",
        <p className="text-3xl font-black tracking-tight text-foreground tabular-nums">
          {formatInteger(stats.totalItems)}
        </p>,
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-semibold text-blue-300">
          <Sparkles className="h-2.5 w-2.5" />
          {stats.prioritizeCount} prioritárias
        </span>,
        <Target className="h-5 w-5 text-blue-400" />,
        "bg-blue-500/15",
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-blue-500/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-blue-400 transition-all duration-700"
            style={{ width: `${Math.min(100, (stats.openCount / Math.max(stats.totalItems, 1)) * 100)}%` }}
          />
        </div>,
        <p className="mt-1.5 text-[11px] text-blue-300/60">
          {stats.openCount} em prazo · {stats.totalItems - stats.openCount} encerradas
        </p>,
        "from-blue-500/[0.08] to-blue-600/[0.03]",
        hasClickHandlers ? onOpenAll : undefined,
        `Ver todas as ${stats.totalItems} oportunidades`
      )}

      {/* Valor estimado */}
      {renderCard(
        "Valor estimado",
        <p className="text-2xl font-black tracking-tight text-foreground tabular-nums">
          {formatCurrency(stats.totalEstimatedValue)}
        </p>,
        stats.highValueCount > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <TrendingUp className="h-2.5 w-2.5" />
            {stats.highValueCount} acima de R$ 1M
          </span>
        ) : <></>,
        <Banknote className="h-5 w-5 text-emerald-400" />,
        "bg-emerald-500/15",
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 h-1.5 overflow-hidden rounded-full bg-emerald-500/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400"
              style={{ width: `${Math.min(100, (stats.highValueCount / Math.max(stats.totalItems, 1)) * 100)}%` }}
            />
          </div>
          <span className="text-[10px] font-semibold text-emerald-400/70">
            {stats.highValueCount}/{stats.totalItems}
          </span>
        </div>,
        <></>,
        "from-emerald-500/[0.08] to-emerald-600/[0.03]",
        hasClickHandlers ? onHighValue : undefined,
        `Ver ${stats.highValueCount} oportunidades acima de R$ 1M`
      )}

      {/* Confiança média */}
      {renderCard(
        "Confiança IA",
        <div className="flex items-baseline gap-1">
          <p className="text-3xl font-black tracking-tight text-foreground tabular-nums">
            {confidencePercent}
          </p>
          <span className="text-sm font-bold text-violet-400">%</span>
        </div>,
        showConfidenceSample ? (
          <p className="text-[11px] text-violet-300/60">
            ~{confidencePercent}% (média de {stats.confidenceSampleSize} visíveis)
          </p>
        ) : (
          <p className="text-[11px] text-violet-300/60">{confidenceLabel}</p>
        ),
        <Gauge className="h-5 w-5 text-violet-400" />,
        "bg-violet-500/15",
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
        </div>,
        <></>,
        "from-violet-500/[0.08] to-violet-600/[0.03]",
        hasClickHandlers ? onHighConfidence : undefined,
        "Ver oportunidades com alta confiança da recomendação"
      )}

      {/* Encerrando em 48h */}
      {renderCard(
        "Encerrando em 48h",
        <div className="flex items-baseline gap-1">
          <p className={cn(
            "text-3xl font-black tracking-tight tabular-nums",
            stats.closingSoonCount > 0 ? "text-amber-200" : "text-foreground"
          )}>
            {stats.closingSoonCount}
          </p>
        </div>,
        stats.closingSoonCount > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
            <AlertTriangle className="h-2.5 w-2.5" />
            Ação urgente
          </span>
        ) : (
          <p className="text-[11px] text-muted-foreground">Nenhuma crítica</p>
        ),
        <Timer className={cn("h-5 w-5", stats.closingSoonCount > 0 ? "text-amber-400" : "text-muted-foreground")} />,
        stats.closingSoonCount > 0 ? "bg-amber-500/15" : "bg-slate-500/10",
        stats.closingSoonCount > 0 ? (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-amber-500/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-400 animate-pulse"
              style={{ width: `${Math.min(100, urgencyPercent)}%` }}
            />
          </div>
        ) : <></>,
        <></>,
        stats.closingSoonCount > 0
          ? "border-amber-500/20 from-amber-500/[0.1] to-amber-600/[0.04]"
          : "border-white/[0.06] from-card/[0.03] to-transparent",
        hasClickHandlers ? onOpenClosingSoon : undefined,
        `Ver as ${stats.closingSoonCount} oportunidades que encerram em 48h`
      )}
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
      .slice(0, 20);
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
                  : "border-white/[0.06] bg-card/[0.03] hover:border-white/[0.12] hover:bg-card/[0.06]"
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
                  isSelected ? "bg-blue-500/25 text-blue-200" : "bg-card/[0.08] text-blue-400"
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
