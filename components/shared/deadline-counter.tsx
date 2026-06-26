"use client";

import { useEffect, useState } from "react";
import { differenceInHours, differenceInDays, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Clock, AlertTriangle, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type DeadlineUrgency = "none" | "normal" | "warning" | "critical";

export type DeadlineCounterProps = {
  date: string | null | undefined;
  showIcon?: boolean;
  size?: "sm" | "md";
  /** Override the default text label */
  label?: string;
  className?: string;
};

/** Compute urgency from a date string */
export function getDeadlineUrgency(date: string | null | undefined): DeadlineUrgency {
  if (!date) return "none";
  const diff = new Date(date).getTime() - Date.now();
  if (diff <= 0) return "none";
  if (diff < 24 * 60 * 60 * 1000) return "critical";
  if (diff < 3 * 24 * 60 * 60 * 1000) return "warning";
  if (diff < 7 * 24 * 60 * 60 * 1000) return "warning";
  return "normal";
}

/** Compute the human-readable countdown label */
export function getDeadlineLabel(date: string | null | undefined): string | null {
  if (!date) return null;
  const target = new Date(date);
  if (Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - Date.now();
  if (diffMs <= 0) return null;
  const hours = differenceInHours(target, new Date());
  if (hours < 24) {
    const h = Math.floor(diffMs / (1000 * 60 * 60));
    const m = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return `Fecha em ${h}h ${m}m`;
  }
  const days = differenceInDays(target, new Date());
  if (days <= 7) {
    return `Fecha em ${days} dia${days !== 1 ? "s" : ""}`;
  }
  return `Fecha ${formatDistanceToNow(target, { locale: ptBR, addSuffix: true })}`;
}

// ── Component ──

const urgencyConfig: Record<
  DeadlineUrgency,
  {
    icon: React.ComponentType<{ className?: string }>;
    textClass: string;
    containerClass: string;
    iconClass: string;
  }
> = {
  none: {
    icon: Clock,
    textClass: "text-muted-foreground",
    containerClass: "",
    iconClass: "text-muted-foreground",
  },
  normal: {
    icon: Clock,
    textClass: "text-sky-400 dark:text-sky-300",
    containerClass: "",
    iconClass: "text-sky-400 dark:text-sky-300",
  },
  warning: {
    icon: AlertTriangle,
    textClass: "text-amber-400 dark:text-amber-300",
    containerClass: "",
    iconClass: "text-amber-400 dark:text-amber-300",
  },
  critical: {
    icon: AlertCircle,
    textClass: "text-rose-400 dark:text-rose-300 font-semibold",
    containerClass: "",
    iconClass: "text-rose-400 dark:text-rose-300",
  },
};

const sizeClasses = {
  sm: {
    container: "gap-1",
    icon: "h-3 w-3",
    text: "text-[11px]",
  },
  md: {
    container: "gap-1.5",
    icon: "h-4 w-4",
    text: "text-xs",
  },
};

export function DeadlineCounter({
  date,
  showIcon = true,
  size = "md",
  label,
  className,
}: DeadlineCounterProps) {
  const urgency = getDeadlineUrgency(date);

  const [displayLabel, setDisplayLabel] = useState<string | null>(() =>
    label ?? getDeadlineLabel(date)
  );

  // Live countdown — update every minute
  useEffect(() => {
    setDisplayLabel(label ?? getDeadlineLabel(date));
    if (!date) return;
    const interval = setInterval(() => {
      setDisplayLabel(label ?? getDeadlineLabel(date));
    }, 60_000);
    return () => clearInterval(interval);
  }, [date, label]);

  if (!displayLabel) {
    return (
      <span className={cn("inline-flex items-center text-muted-foreground", className)}>
        Sem prazo definido
      </span>
    );
  }

  const config = urgencyConfig[urgency];
  const sizeConfig = sizeClasses[size];
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center",
        sizeConfig.container,
        urgency === "critical" && "animate-pulse",
        className
      )}
    >
      {showIcon && <Icon className={cn(sizeConfig.icon, config.iconClass)} aria-hidden="true" />}
      <span className={cn(sizeConfig.text, config.textClass)}>
        {displayLabel}
      </span>
    </span>
  );
}
