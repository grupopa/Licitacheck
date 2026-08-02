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
    <article className="group relative overflow-hidden rounded-2xl border border-neutral-200 bg-white px-5 py-5 transition-all duration-200 hover:shadow-md hover:border-neutral-300">
      <div className="flex items-start justify-between gap-3">
        <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100", toneColor)}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
          Hoje
        </span>
      </div>

      <p className="mt-4 text-3xl font-bold tracking-tight text-neutral-900 tabular-nums">
        {metric.value}
      </p>
      <p className="mt-1.5 truncate text-sm font-semibold text-neutral-800">{metric.label}</p>
      <p className="mt-1 truncate text-xs leading-5 text-neutral-500">{metric.hint}</p>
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
