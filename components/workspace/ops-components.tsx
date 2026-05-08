import type { ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  MinusCircle,
  ShieldAlert
} from "lucide-react";

import { cn } from "@/lib/utils";

export function WorkspacePage({
  children,
  className
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("page-shell", className)}>
      {children}
    </div>
  );
}

export function WorkspaceHeader({
  eyebrow,
  title,
  description,
  actions
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <section className="page-header">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="panel-label">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-2 font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {description ? (
            <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </div>
    </section>
  );
}

export function MetricCard({
  label,
  value,
  hint,
  tone = "neutral"
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
}) {
  const toneClasses: Record<string, string> = {
    neutral: "text-foreground",
    success: "text-success",
    warning: "text-[#D97706] dark:text-[#FBBF24]",
    danger: "text-destructive",
    info: "text-primary"
  };

  return (
    <div className="surface px-5 py-4">
      <p className="panel-label">
        {label}
      </p>
      <p className={cn("mt-2 text-3xl font-semibold tracking-tight", toneClasses[tone])}>{value}</p>
      {hint ? <p className="mt-2 text-sm leading-6 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  actions,
  children,
  className
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("content-card", className)}>
      <header className="content-card-header">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </header>
      <div className="content-card-body">{children}</div>
    </section>
  );
}

export function RiskIndicator({
  level,
  label
}: {
  level: "LOW" | "MEDIUM" | "HIGH" | "NEUTRAL";
  label?: string;
}) {
  const config = {
    LOW: {
      text: label ?? "Boa oportunidade",
      className: "border-[#A7F3D0] bg-[#D1FAE5] text-[#166534]",
      icon: CheckCircle2
    },
    MEDIUM: {
      text: label ?? "Vale analisar",
      className: "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]",
      icon: AlertTriangle
    },
    HIGH: {
      text: label ?? "Risco alto",
      className: "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]",
      icon: ShieldAlert
    },
    NEUTRAL: {
      text: label ?? "Sem classificação",
      className: "border-border/80 bg-muted/60 text-muted-foreground dark:bg-[#111C31]",
      icon: MinusCircle
    }
  } as const;
  const item = config[level];
  const Icon = item.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
        item.className
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {item.text}
    </span>
  );
}

export function ScoreBadge({
  score,
  label = "Leitura rápida",
  semanticLabel
}: {
  score: number | null;
  label?: string;
  semanticLabel?: string;
}) {
  const normalizedScore =
    typeof score === "number" && Number.isFinite(score)
      ? Math.max(0, Math.min(100, Math.round(score)))
      : null;

  if (normalizedScore == null) {
    return (
      <div className="subtle-card px-3 py-2">
        <p className="panel-label">{label}</p>
        <p className="mt-2 text-sm font-semibold text-muted-foreground">
          Aguardando leitura
        </p>
      </div>
    );
  }

  const tone =
    normalizedScore >= 80 ? "success" : normalizedScore >= 60 ? "warning" : "danger";
  const toneClasses = {
    success: "text-[#16A34A]",
    warning: "text-[#D97706]",
    danger: "text-[#DC2626]"
  } as const;

  return (
    <div className="subtle-card bg-card px-3 py-2">
      <p className="panel-label">{label}</p>
      <div className="mt-2 flex items-baseline gap-2">
        <span className={cn("text-xl font-bold tabular-nums", toneClasses[tone])}>
          {normalizedScore}
        </span>
        <span className="text-xs text-muted-foreground">/100</span>
      </div>
      {semanticLabel ? (
        <p className={cn("mt-1 text-xs font-medium", toneClasses[tone])}>
          {semanticLabel}
        </p>
      ) : null}
    </div>
  );
}
