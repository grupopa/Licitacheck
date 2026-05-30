import type { Route } from "next";
import Link from "next/link";
import {
  CalendarClock,
  ClipboardList,
  FileCheck2,
  Gauge,
  MonitorCheck,
  Radar,
  ShieldAlert,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { ExecutiveDashboardMetric, ExecutiveDashboardSnapshot } from "@/server/services/executive-dashboard-service";

const metricIcons: Record<ExecutiveDashboardMetric["key"], React.ComponentType<{ className?: string }>> = {
  newOpportunities: Radar,
  criticalDeadlines: ShieldAlert,
  sessionsToday: CalendarClock,
  pendingProposals: ClipboardList,
  monitoring: MonitorCheck,
  documentsExpiring: FileCheck2,
};

const metricHrefs: Partial<Record<ExecutiveDashboardMetric["key"], string>> = {
  newOpportunities: "/radar",
  criticalDeadlines: "/agenda",
  sessionsToday: "/agenda",
  pendingProposals: "/ferramentas/propostas",
  monitoring: "/monitoring",
  documentsExpiring: "/ferramentas/habilitacao",
};

function metricToneClass(tone: ExecutiveDashboardMetric["tone"]) {
  if (tone === "danger") {
    return {
      border: "border-destructive/20",
      bg: "bg-destructive/10",
      text: "text-destructive",
    };
  }

  if (tone === "warning") {
    return {
      border: "border-warning/20",
      bg: "bg-warning/10",
      text: "text-warning-foreground",
    };
  }

  if (tone === "success") {
    return {
      border: "border-success/20",
      bg: "bg-success/10",
      text: "text-success",
    };
  }

  return {
    border: "border-primary/20",
    bg: "bg-primary/10",
    text: "text-primary",
  };
}

function KpiCard({ metric }: { metric: ExecutiveDashboardMetric }) {
  const Icon = metricIcons[metric.key] ?? Gauge;
  const href = metricHrefs[metric.key];
  const tones = metricToneClass(metric.tone);

  const content = (
    <article
      className={cn(
        "group relative overflow-hidden rounded-xl border border-border bg-card px-4 py-4 shadow-sm transition hover:border-primary/30 hover:shadow-md",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            "icon-tile",
            tones.border,
            tones.bg,
            tones.text,
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          Hoje
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
        {metric.value}
      </p>
      <p className="mt-1 truncate text-sm font-semibold text-foreground">{metric.label}</p>
      <p className="mt-2 truncate text-xs leading-5 text-muted-foreground">{metric.hint}</p>
    </article>
  );

  if (href) {
    return <Link href={href as Route}>{content}</Link>;
  }
  return content;
}

export function DashboardKpiBar({ snapshot }: { snapshot: ExecutiveDashboardSnapshot }) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      {snapshot.metrics.map((metric) => (
        <KpiCard key={metric.key} metric={metric} />
      ))}
    </section>
  );
}
