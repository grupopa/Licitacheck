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

const metricGradients: Record<ExecutiveDashboardMetric["key"], string> = {
  newOpportunities: "from-blue-500 to-cyan-500",
  criticalDeadlines: "from-rose-500 to-pink-500",
  sessionsToday: "from-violet-500 to-purple-500",
  pendingProposals: "from-amber-500 to-orange-500",
  monitoring: "from-emerald-500 to-green-500",
  documentsExpiring: "from-sky-500 to-blue-500",
};

function metricToneAccent(tone: ExecutiveDashboardMetric["tone"]) {
  if (tone === "danger") return "hover:ring-rose-500/30 hover:shadow-rose-500/5";
  if (tone === "warning") return "hover:ring-amber-500/30 hover:shadow-amber-500/5";
  if (tone === "success") return "hover:ring-emerald-500/30 hover:shadow-emerald-500/5";
  return "hover:ring-blue-500/30 hover:shadow-blue-500/5";
}

function KpiCard({ metric }: { metric: ExecutiveDashboardMetric }) {
  const Icon = metricIcons[metric.key] ?? Gauge;
  const href = metricHrefs[metric.key];
  const gradient = metricGradients[metric.key] ?? "from-blue-500 to-cyan-500";
  const accent = metricToneAccent(metric.tone);

  const content = (
    <article
      className={cn(
        "group relative overflow-hidden rounded-2xl border border-neutral-200/80 bg-white px-5 py-5 transition-all duration-300",
        "hover:shadow-xl hover:-translate-y-0.5 hover:border-neutral-300/80",
        "ring-1 ring-transparent hover:ring-2",
        accent,
      )}
    >
      {/* Gradient accent bar */}
      <div className={cn("absolute top-0 left-0 right-0 h-1 bg-gradient-to-r opacity-80", gradient)} />

      <div className="flex items-start justify-between gap-3">
        <span className={cn(
          "flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br shadow-sm",
          gradient,
        )}>
          <Icon className="h-5 w-5 text-white" />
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

      {/* Hover arrow indicator */}
      {href && (
        <div className="absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <div className={cn("w-7 h-7 rounded-full bg-gradient-to-br flex items-center justify-center", gradient)}>
            <svg className="h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </div>
      )}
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
