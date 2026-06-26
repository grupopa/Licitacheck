"use client";

import Link from "next/link";
import type { Route } from "next";
import {
  Radar,
  FileSearch,
  FileText,
  Target,
  Truck,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

// ── Types ─────────────────────────────────────────────────────────────────

export type GoldenPathStage =
  | "search"
  | "analyze"
  | "decide"
  | "propose"
  | "track"
  | "deliver";

export type NextAction = {
  label: string;
  description: string;
  href: string;
  icon: "radar" | "file-search" | "file-text" | "target" | "truck";
  priority: "critical" | "warning" | "normal";
  stage: GoldenPathStage;
};

// ── Stage config ───────────────────────────────────────────────────────────

const STAGES: {
  stage: GoldenPathStage;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}[] = [
  {
    stage: "search",
    label: "Buscar Oportunidades",
    shortLabel: "Buscar",
    icon: Radar,
    color: "text-blue-400",
  },
  {
    stage: "analyze",
    label: "Analisar Editais",
    shortLabel: "Analisar",
    icon: FileSearch,
    color: "text-purple-400",
  },
  {
    stage: "decide",
    label: "Decidir",
    shortLabel: "Decidir",
    icon: Target,
    color: "text-amber-400",
  },
  {
    stage: "propose",
    label: "Elaborar Proposta",
    shortLabel: "Proposta",
    icon: FileText,
    color: "text-emerald-400",
  },
  {
    stage: "track",
    label: "Acompanhar Resultado",
    shortLabel: "Acompanhar",
    icon: Clock,
    color: "text-sky-400",
  },
  {
    stage: "deliver",
    label: "Entregar",
    shortLabel: "Entregar",
    icon: Truck,
    color: "text-orange-400",
  },
];

const STAGE_ORDER: GoldenPathStage[] = [
  "search",
  "analyze",
  "decide",
  "propose",
  "track",
  "deliver",
];

// ── Icon mapper ────────────────────────────────────────────────────────────

function ActionIcon({
  icon,
  className,
}: {
  icon: NextAction["icon"];
  className?: string;
}) {
  const icons: Record<NextAction["icon"], React.ComponentType<{ className?: string }>> = {
    radar: Radar,
    "file-search": FileSearch,
    "file-text": FileText,
    target: Target,
    truck: Truck,
  };
  const Icon = icons[icon] ?? Target;
  return <Icon className={className} />;
}

// ── Priority badge ─────────────────────────────────────────────────────────

const priorityConfig = {
  critical: {
    bg: "bg-rose-500/10 border-rose-500/30",
    text: "text-rose-300",
    dot: "bg-rose-400 animate-pulse",
    label: "Urgente",
  },
  warning: {
    bg: "bg-amber-500/10 border-amber-500/30",
    text: "text-amber-300",
    dot: "bg-amber-400",
    label: "Atenção",
  },
  normal: {
    bg: "bg-blue-500/10 border-blue-500/30",
    text: "text-blue-300",
    dot: "bg-blue-400",
    label: "Próximo passo",
  },
};

// ── Main component ─────────────────────────────────────────────────────────

export type GoldenPathBannerProps = {
  nextAction: NextAction | null;
  currentStage?: GoldenPathStage | null;
  pendingCount?: number;
  analyzingCount?: number;
  proposingCount?: number;
  className?: string;
};

export function GoldenPathBanner({
  nextAction,
  currentStage = null,
  pendingCount = 0,
  analyzingCount = 0,
  proposingCount = 0,
  className,
}: GoldenPathBannerProps) {
  // ── Action banner (priority > 0) ─────────────────────────────────────
  if (nextAction) {
    const cfg = priorityConfig[nextAction.priority];
    const iconCfg = priorityConfig[nextAction.priority];

    return (
      <div
        className={cn(
          "rounded-2xl border px-5 py-4",
          "bg-gradient-to-r from-[#0B1728] to-[#0F1E32]",
          cfg.bg,
          className
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                cfg.bg
              )}
            >
              <ActionIcon icon={nextAction.icon} className={cn("h-4 w-4", cfg.text)} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest",
                    cfg.bg,
                    cfg.text
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", iconCfg.dot)} />
                  {cfg.label}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-foreground">
                {nextAction.label}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {nextAction.description}
              </p>
            </div>
          </div>
          <Button asChild size="sm" className="shrink-0 gap-2">
            <Link href={nextAction.href as Route}>
              {nextAction.label.split(" ").slice(-1)[0]}
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  // ── Stage path ────────────────────────────────────────────────────────
  const currentIndex = currentStage ? STAGE_ORDER.indexOf(currentStage) : -1;

  return (
    <div
      className={cn(
        "rounded-2xl border border-border/50 bg-gradient-to-r from-[#0B1728] to-[#0F1E32] px-5 py-4",
        className
      )}
    >
      <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Seu fluxo de trabalho
      </p>

      {/* Desktop: horizontal path */}
      <div className="hidden items-stretch gap-0 sm:flex">
        {STAGES.map((s, i) => {
          const isActive = currentStage === s.stage;
          const isPast = currentIndex >= 0 && i < currentIndex;
          const isFuture = currentIndex >= 0 && i > currentIndex;
          const Icon = s.icon;
          const stageCounts: Record<GoldenPathStage, number> = {
            search: 0,
            analyze: analyzingCount,
            decide: pendingCount,
            propose: proposingCount,
            track: 0,
            deliver: 0,
          };
          const count = stageCounts[s.stage];

          return (
            <div key={s.stage} className="flex flex-1 items-stretch">
              <div
                className={cn(
                  "flex flex-1 flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-center transition-all",
                  isActive && "border-blue-500/40 bg-blue-500/10",
                  isPast && "border-emerald-500/30 bg-emerald-500/5",
                  isFuture && "border-white/5 bg-white/[0.02]"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4",
                    isActive && "text-blue-400",
                    isPast && "text-emerald-400/60",
                    isFuture && "text-muted-foreground/40"
                  )}
                />
                <span
                  className={cn(
                    "text-[10px] font-semibold leading-tight",
                    isActive && "text-blue-300",
                    isPast && "text-emerald-300/60",
                    isFuture && "text-muted-foreground/40"
                  )}
                >
                  {s.shortLabel}
                </span>
                {count > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                      isActive
                        ? "bg-blue-500/20 text-blue-300"
                        : "bg-white/10 text-muted-foreground"
                    )}
                  >
                    {count}
                  </span>
                )}
              </div>

              {/* Connector (not after last) */}
              {i < STAGES.length - 1 && (
                <div
                  className={cn(
                    "mx-1 flex w-5 items-center justify-center",
                    isPast ? "text-emerald-400/40" : "text-white/10"
                  )}
                >
                  <ChevronRight className="h-3 w-3" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Mobile: compact pills */}
      <div className="flex flex-wrap gap-2 sm:hidden">
        {STAGES.map((s) => {
          const isActive = currentStage === s.stage;
          const Icon = s.icon;
          return (
            <Link
              key={s.stage}
              href={
                s.stage === "search"
                  ? "/radar"
                  : s.stage === "analyze"
                    ? "/opportunities"
                    : s.stage === "decide"
                      ? "/opportunities"
                      : s.stage === "propose"
                        ? "/ferramentas/propostas"
                        : s.stage === "track"
                          ? "/opportunities"
                          : "/ferramentas"
              }
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all",
                isActive
                  ? "border-blue-500/40 bg-blue-500/10 text-blue-300"
                  : "border-white/10 bg-white/5 text-muted-foreground hover:border-white/20"
              )}
            >
              <Icon className="h-3 w-3" />
              {s.shortLabel}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
