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
    <div className={cn("mx-auto w-full max-w-[1480px] space-y-6 p-4 lg:p-6", className)}>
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
    <section className="rounded-xl border border-[#E5E7EB] bg-white px-6 py-5 dark:border-[#1E2A44] dark:bg-[#0F172A]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF] dark:text-[#94A3B8]">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#0B0F1A] dark:text-[#E2E8F0] md:text-3xl">
            {title}
          </h1>
          {description ? (
            <p className="mt-2 max-w-3xl text-sm leading-7 text-[#475467] dark:text-[#94A3B8]">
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
    neutral: "text-[#0B0F1A] dark:text-[#E2E8F0]",
    success: "text-[#16A34A]",
    warning: "text-[#D97706]",
    danger: "text-[#DC2626]",
    info: "text-[#2563EB]"
  };

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white px-5 py-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF] dark:text-[#94A3B8]">
        {label}
      </p>
      <p className={cn("mt-2 text-3xl font-semibold tracking-tight", toneClasses[tone])}>{value}</p>
      {hint ? <p className="mt-2 text-sm leading-6 text-[#475467] dark:text-[#94A3B8]">{hint}</p> : null}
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
    <section className={cn("rounded-xl border border-[#E5E7EB] bg-white dark:border-[#1E2A44] dark:bg-[#0F172A]", className)}>
      <header className="flex flex-col gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-[#1E2A44] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm text-[#475467] dark:text-[#94A3B8]">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </header>
      <div className="px-5 py-5">{children}</div>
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
      text: label ?? "Risco baixo",
      className: "border-[#A7F3D0] bg-[#D1FAE5] text-[#166534]",
      icon: CheckCircle2
    },
    MEDIUM: {
      text: label ?? "Risco moderado",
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
      className: "border-[#E5E7EB] bg-[#F5F7FA] text-[#475467] dark:border-[#1E2A44] dark:bg-[#111C31] dark:text-[#94A3B8]",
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
  label = "Score de viabilidade",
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
      <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] px-3 py-2 dark:border-[#1E2A44] dark:bg-[#111C31]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF] dark:text-[#94A3B8]">
          {label}
        </p>
        <p className="mt-2 text-sm font-semibold text-[#475467] dark:text-[#94A3B8]">
          Aguardando consolidação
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
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-[#1E2A44] dark:bg-[#0F172A]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF] dark:text-[#94A3B8]">
        {label}
      </p>
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className={cn("text-2xl font-semibold tracking-tight", toneClasses[tone])}>
          {normalizedScore}/100
        </p>
        {semanticLabel ? (
          <span className={cn("text-xs font-semibold", toneClasses[tone])}>{semanticLabel}</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-[#475467] dark:text-[#94A3B8]">
            <Clock3 className="h-3.5 w-3.5" />
            Atualizado
          </span>
        )}
      </div>
    </div>
  );
}
