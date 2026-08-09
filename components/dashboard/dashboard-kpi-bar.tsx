import type { Route } from "next";
import Link from "next/link";
import {
  CalendarClock,
  ClipboardList,
  FileCheck2,
  Gauge,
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
  documentsExpiring: FileCheck2,
};

const metricHrefs: Partial<Record<ExecutiveDashboardMetric["key"], string>> = {
  newOpportunities: "/radar",
  criticalDeadlines: "/agenda",
  sessionsToday: "/agenda",
  pendingProposals: "/ferramentas/propostas",
  documentsExpiring: "/ferramentas/habilitacao",
};

function metricToneClasses(tone: ExecutiveDashboardMetric["tone"]) {
  if (tone === "danger") return "text-rose-500";
  if (tone === "warning") return "text-amber-500";
  if (tone === "success") return "text-emerald-500";
  return "text-primary";
}

function KpiCard({ metric }: { metric: ExecutiveDashboardMetric }) {
  const Icon = metricIcons[metric.key] ?? Gauge;
  const href = metricHrefs[metric.key];
  const toneColor = metricToneClasses(metric.tone);

  const content = (
    <article className="group relative overflow-hidden rounded-2xl border border-border bg-background px-5 py-5 transition-all duration-200 hover:border-muted-foreground/30">
      <div className="flex items-start justify-between gap-3">
        <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl bg-muted", toneColor)}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Hoje
        </span>
      </div>

      <p className="mt-4 text-3xl font-bold tracking-tight text-foreground tabular-nums">
        {metric.value}
      </p>
      <p className="mt-1.5 truncate text-sm font-semibold text-foreground">{metric.label}</p>
      <p className="mt-1 truncate text-xs leading-5 text-muted-foreground">{metric.hint}</p>
    </article>
  );

  if (href) {
    return <Link href={href as Route}>{content}</Link>;
  }
  return content;
}

export function DashboardKpiBar({ snapshot }: { snapshot: ExecutiveDashboardSnapshot }) {
  return (
    <section className="grid gap-4 grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {snapshot.metrics.map((metric) => (
        <KpiCard key={metric.key} metric={metric} />
      ))}
    </section>
  );
}
