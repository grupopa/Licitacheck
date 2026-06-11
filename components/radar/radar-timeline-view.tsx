"use client";

import type { Route } from "next";
import Link from "next/link";
import { useMemo } from "react";
import {
  CalendarClock,
  CalendarDays,
  Clock,
  MapPin,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { formatCurrency } from "./radar-utils";
import type { RadarOpportunity } from "./radar-types";

type TimelineGroup = {
  dateLabel: string;
  dateValue: string;
  items: RadarOpportunity[];
};

function isUrgent(item: RadarOpportunity): boolean {
  if (!item.closingAt) return false;
  const diff = new Date(item.closingAt).getTime() - Date.now();
  return diff > 0 && diff < 48 * 60 * 60 * 1000;
}

function resolveDate(item: RadarOpportunity): string {
  if (item.closingAt) return item.closingAt;
  if (item.openingAt) return item.openingAt;
  return item.publishedAt ?? "";
}

function formatDateLabel(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / (86_400_000));

  if (diffDays === 0) return "Hoje";
  if (diffDays === 1) return "Amanhã";
  if (diffDays === -1) return "Ontem";
  if (diffDays < 0 && diffDays > -7) return `Há ${Math.abs(diffDays)} dias`;
  if (diffDays < 7) return `Em ${diffDays} dias`;

  return date.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

export function RadarTimelineView({
  items,
  searchQuery,
}: {
  items: RadarOpportunity[];
  searchQuery: string;
}) {
  const groups = useMemo<TimelineGroup[]>(() => {
    const map = new Map<string, RadarOpportunity[]>();

    for (const item of items) {
      const dateStr = resolveDate(item);
      if (!dateStr) continue;
      const dateKey = dateStr.slice(0, 10);
      const existing = map.get(dateKey);
      if (existing) {
        existing.push(item);
      } else {
        map.set(dateKey, [item]);
      }
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, groupItems]) => ({
        dateLabel: formatDateLabel(dateKey),
        dateValue: dateKey,
        items: groupItems,
      }));
  }, [items]);

  if (groups.length === 0) {
    return (
      <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
          <CalendarClock className="h-5 w-5 text-muted-foreground" />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-foreground">
          Nenhuma data disponível
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
          As licitações encontradas não possuem datas de abertura, encerramento
          ou publicação definidas.
        </p>
      </div>
    );
  }

  return (
    <div className="relative ml-3">
      <div className="absolute bottom-0 left-[7px] top-0 w-px bg-gradient-to-b from-white/[0.12] via-white/[0.06] to-transparent" />

      <div className="space-y-6">
        {groups.map((group) => (
          <div key={group.dateValue} className="relative">
            <div className="mb-3 flex items-center gap-3">
              <span className="relative z-10 flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full border-2 border-white/10 bg-card">
                <span className="h-[5px] w-[5px] rounded-full bg-white/30" />
              </span>
              <span className="text-sm font-semibold text-foreground">
                {group.dateLabel}
              </span>
              <span className="text-xs text-muted-foreground">
                {group.items.length} {group.items.length === 1 ? "licitação" : "licitações"}
              </span>
            </div>

            <div className="ml-6 grid gap-3">
              {group.items.map((item) => {
                const urgent = isUrgent(item);
                const score = item.decisionConfidence != null ? Math.round(item.decisionConfidence * 100) : null;
                const isPriority = item.decisionAction === "PRIORIZAR";

                return (
                  <Link
                    key={item.numeroControlePncp}
                    href={
                      `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route
                    }
                    className={cn(
                      "group block rounded-2xl border p-4 transition-all hover:border-primary/40 hover:shadow-lg",
                      urgent
                        ? "border-rose-400/30 bg-rose-500/5"
                        : isPriority
                          ? "border-emerald-400/20 bg-emerald-500/5 hover:border-emerald-400/40"
                          : "border-white/[0.06] bg-white/[0.03]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {isPriority && (
                            <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              PRIORIDADE
                            </span>
                          )}
                          {item.modality && (
                            <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              {item.modality}
                            </span>
                          )}
                        </div>
                        <p
                          className={cn(
                            "mt-1.5 line-clamp-2 text-sm font-semibold leading-5",
                            urgent ? "text-rose-200" : "text-foreground"
                          )}
                        >
                          {item.objectSummary || item.caseName}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                          {item.city || item.uf ? (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {[item.city, item.uf].filter(Boolean).join(", ")}
                            </span>
                          ) : null}
                          <span className="truncate">{item.agency}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {item.closingAt && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                                urgent
                                  ? "border-rose-400/40 bg-rose-500/10 text-rose-300"
                                  : "border-white/10 bg-white/[0.05] text-muted-foreground"
                              )}
                            >
                              <Clock className="h-2.5 w-2.5" />
                              Encerra {new Date(item.closingAt).toLocaleDateString("pt-BR")}
                            </span>
                          )}
                          {item.estimatedValue != null && (
                            <span className="text-xs font-semibold text-blue-400">
                              {formatCurrency(item.estimatedValue)}
                            </span>
                          )}
                          {score !== null && (
                            <span className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                              score >= 70 ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                                : score >= 40 ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
                                : "border-white/10 bg-white/[0.05] text-muted-foreground"
                            )}>
                              Score {score}
                            </span>
                          )}
                        </div>
                      </div>

                      {item.modality && (
                        <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                          {item.modality}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
