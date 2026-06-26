"use client";

import { CheckCircle2, AlertTriangle, XCircle, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export type ReadinessLevel = "complete" | "partial" | "missing" | "unknown";

export type ReadinessBarProps = {
  /** 0..1 fraction of completed items. Ignored if `level` is provided. */
  value?: number;
  /** Explicit level (overrides `value`). */
  level?: ReadinessLevel;
  /** Total documents expected */
  total?: number;
  /** Completed documents count */
  ready?: number;
  /** Optional breakdown for tooltip */
  breakdown?: { name: string; status: ReadinessLevel }[];
  showLabel?: boolean;
  size?: "sm" | "md";
  className?: string;
};

/** Compute readiness level from numeric progress */
export function computeReadinessLevel(value: number): ReadinessLevel {
  if (value >= 1) return "complete";
  if (value >= 0.5) return "partial";
  if (value > 0) return "missing";
  return "missing";
}

const levelConfig: Record<
  ReadinessLevel,
  {
    label: string;
    barClass: string;
    icon: React.ComponentType<{ className?: string }>;
    iconClass: string;
    textClass: string;
  }
> = {
  unknown: {
    label: "Sem dados",
    barClass: "bg-muted",
    icon: ShieldCheck,
    iconClass: "text-muted-foreground",
    textClass: "text-muted-foreground",
  },
  complete: {
    label: "Habilitação completa",
    barClass: "bg-emerald-500",
    icon: CheckCircle2,
    iconClass: "text-emerald-400",
    textClass: "text-emerald-400",
  },
  partial: {
    label: "Parcialmente habilitado",
    barClass: "bg-amber-500",
    icon: AlertTriangle,
    iconClass: "text-amber-400",
    textClass: "text-amber-400",
  },
  missing: {
    label: "Habilitação incompleta",
    barClass: "bg-rose-500",
    icon: XCircle,
    iconClass: "text-rose-400",
    textClass: "text-rose-400",
  },
};

const sizeStyles = {
  sm: {
    container: "gap-1.5",
    barHeight: "h-1.5",
    barText: "text-[10px]",
    iconSize: "h-3 w-3",
  },
  md: {
    container: "gap-2",
    barHeight: "h-2",
    barText: "text-xs",
    iconSize: "h-4 w-4",
  },
};

export function ReadinessBar({
  value,
  level,
  total,
  ready,
  breakdown,
  showLabel = true,
  size = "md",
  className,
}: ReadinessBarProps) {
  const computedValue =
    value !== undefined
      ? value
      : total && total > 0
      ? ready !== undefined
        ? ready / total
        : undefined
      : undefined;

  const resolvedLevel: ReadinessLevel = level
    ? level
    : computedValue !== undefined
    ? computeReadinessLevel(computedValue)
    : "unknown";

  const percent =
    resolvedLevel === "unknown"
      ? 0
      : computedValue !== undefined
      ? Math.max(0, Math.min(1, computedValue)) * 100
      : 0;

  const config = levelConfig[resolvedLevel];
  const sizeConfig = sizeStyles[size];
  const Icon = config.icon;

  const tooltip =
    breakdown && breakdown.length > 0
      ? breakdown
          .map((item) => {
            const marker = item.status === "complete" ? "✓" : item.status === "partial" ? "~" : "✗";
            return `${marker} ${item.name}`;
          })
          .join("\n")
      : undefined;

  const labelText =
    total && ready !== undefined
      ? `${ready}/${total} documentos`
      : config.label;

  return (
    <div className={cn("flex flex-col", sizeConfig.container, className)}>
      {showLabel && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Icon className={cn(sizeConfig.iconSize, config.iconClass)} aria-hidden="true" />
            <span className={cn(sizeConfig.barText, config.textClass, "font-medium")}>
              {labelText}
            </span>
          </div>
          {resolvedLevel !== "unknown" && (
            <span className={cn(sizeConfig.barText, config.textClass, "tabular-nums")}>
              {Math.round(percent)}%
            </span>
          )}
        </div>
      )}
      <div
        className={cn(
          "w-full overflow-hidden rounded-full bg-muted/50",
          sizeConfig.barHeight
        )}
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={config.label}
        title={tooltip}
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500 ease-out",
            resolvedLevel === "unknown" ? "opacity-30" : config.barClass
          )}
          style={{ width: `${resolvedLevel === "unknown" ? 0 : percent}%` }}
        />
      </div>
    </div>
  );
}
