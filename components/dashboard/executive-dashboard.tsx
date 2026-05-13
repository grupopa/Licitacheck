import type { Route } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileCheck2,
  Gauge,
  MonitorCheck,
  Radar,
  SearchCheck,
  ShieldAlert,
  Target,
  type LucideIcon
} from "lucide-react";

import { AddRecommendedOpportunityButton } from "@/components/dashboard/recommended-opportunity-actions";
import { Button } from "@/components/ui/button";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  ExecutiveDashboardAgendaEvent,
  ExecutiveDashboardAlert,
  ExecutiveDashboardMetric,
  ExecutiveDashboardPriority,
  ExecutiveDashboardRecommendedOpportunity,
  ExecutiveDashboardSnapshot
} from "@/server/services/executive-dashboard-service";

const metricIcons: Record<ExecutiveDashboardMetric["key"], LucideIcon> = {
  newOpportunities: Radar,
  criticalDeadlines: ShieldAlert,
  sessionsToday: CalendarClock,
  pendingProposals: ClipboardList,
  monitoring: MonitorCheck,
  documentsExpiring: FileCheck2
};

function getGreeting(): string {
  const hourBRT = (new Date().getUTCHours() - 3 + 24) % 24;
  if (hourBRT >= 5 && hourBRT < 12) return "Bom dia";
  if (hourBRT >= 12 && hourBRT < 18) return "Boa tarde";
  return "Boa noite";
}

function formatRelativeTime(dateStr: string): string {
  const diff = new Date(dateStr).getTime() - Date.now();
  const abs = Math.abs(diff);
  const past = diff < 0;
  if (abs < 60_000) return "agora";
  if (abs < 3_600_000) {
    const m = Math.round(abs / 60_000);
    return past ? `há ${m}min` : `em ${m}min`;
  }
  if (abs < 86_400_000) {
    const h = Math.floor(abs / 3_600_000);
    const m = Math.round((abs % 3_600_000) / 60_000);
    const s = m > 0 ? `${h}h${m}min` : `${h}h`;
    return past ? `há ${s}` : `em ${s}`;
  }
  const d = Math.floor(abs / 86_400_000);
  return past ? `há ${d}d` : `em ${d}d`;
}

const metricHrefs: Partial<Record<ExecutiveDashboardMetric["key"], string>> = {
  newOpportunities: "/radar",
  criticalDeadlines: "/agenda",
  sessionsToday: "/agenda",
  pendingProposals: "/ferramentas/propostas",
  monitoring: "/monitoring",
  documentsExpiring: "/ferramentas/habilitacao"
};

export function ExecutiveDashboard({
  userName,
  snapshot
}: {
  userName: string;
  snapshot: ExecutiveDashboardSnapshot;
}) {
  const firstName = userName.trim().split(/\s+/)[0] || "cliente";
  const nextPriority = snapshot.priorities[0] ?? null;
  const greeting = getGreeting();

  return (
    <WorkspacePage className="max-w-[1500px]">
      <section className="rounded-2xl border border-border/80 bg-card px-5 py-5 shadow-[0_24px_80px_-46px_rgba(15,23,42,0.7)] sm:px-6 sm:py-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="panel-label">Início</p>
            <h1 className="mt-2 max-w-4xl text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
              {greeting}, {firstName}. Aqui está o resumo das suas licitações hoje.
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
              Veja prioridades, prazos, propostas e alertas para decidir o próximo passo sem
              procurar informação tela por tela.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="gap-2">
              <Link href={"/radar" as Route}>
                <SearchCheck className="h-4 w-4" />
                Buscar oportunidades
              </Link>
            </Button>
            <Button asChild variant="outline" className="gap-2">
              <Link href={"/opportunities" as Route}>
                <Target className="h-4 w-4" />
                Abrir Minhas Licitações
              </Link>
            </Button>
          </div>
        </div>

        {nextPriority ? (
          <div className="mt-5 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                  Ação recomendada agora
                </p>
                <p className="mt-1 line-clamp-1 text-sm font-semibold text-foreground">
                  {nextPriority.title}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {nextPriority.recommendedAction}
                </p>
              </div>
              <Button asChild size="sm" className="shrink-0 gap-2">
                <Link href={nextPriority.href as Route}>
                  {nextPriority.actionLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {snapshot.metrics.map((metric) => (
          <DashboardMetricCard key={metric.key} metric={metric} />
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.65fr)]">
        <div className="space-y-5">
          <DashboardSection
            eyebrow="Rotina operacional"
            title="Prioridades de hoje"
            description="Itens que exigem decisão, revisão ou acompanhamento imediato."
            actionHref="/agenda"
            actionLabel="Ver agenda"
          >
            {snapshot.priorities.length > 0 ? (
              <div className="space-y-3">
                {snapshot.priorities.map((priority) => (
                  <PriorityItem key={priority.id} priority={priority} />
                ))}
              </div>
            ) : (
              <EmptyPanel
                icon={CheckCircle2}
                title="Nenhuma prioridade crítica agora"
                description="Quando surgir prazo, proposta pendente, documentação vencendo ou atualização de portal, ela aparece aqui."
              />
            )}
          </DashboardSection>

          <DashboardSection
            eyebrow="Radar"
            title="Novas oportunidades recomendadas"
            description="Licitações recentes para avaliar aderência e levar para análise quando fizer sentido."
            actionHref="/radar"
            actionLabel="Abrir Radar"
          >
            {snapshot.recommendedOpportunities.length > 0 ? (
              <div className="grid gap-3 lg:grid-cols-2">
                {snapshot.recommendedOpportunities.map((opportunity) => (
                  <RecommendedOpportunityCard key={opportunity.id} opportunity={opportunity} />
                ))}
              </div>
            ) : (
              <EmptyPanel
                icon={Radar}
                title="Nenhuma recomendação nova"
                description="O Radar continua disponível para buscar por palavra-chave, região, modalidade e prazo."
              />
            )}
          </DashboardSection>
        </div>

        <aside className="space-y-5">
          <DashboardSection
            eyebrow="Prazos"
            title="Agenda de hoje"
            actionHref="/agenda"
            actionLabel="Abrir agenda"
          >
            {snapshot.agendaToday.length > 0 ? (
              <div className="space-y-3">
                {snapshot.agendaToday.map((event) => (
                  <AgendaEventCard key={event.id} event={event} />
                ))}
              </div>
            ) : (
              <EmptyPanel
                icon={CalendarClock}
                title="Sem eventos hoje"
                description="Use a Agenda para registrar sessão pública, prazo de proposta, recurso, documentos e contrato."
              />
            )}
          </DashboardSection>

          <DashboardSection eyebrow="Sinais" title="Alertas importantes">
            <div className="space-y-3">
              {snapshot.alerts.map((alert) => (
                <AlertCard key={alert.id} alert={alert} />
              ))}
            </div>
          </DashboardSection>
        </aside>
      </section>
    </WorkspacePage>
  );
}

function DashboardMetricCard({ metric }: { metric: ExecutiveDashboardMetric }) {
  const Icon = metricIcons[metric.key] ?? Gauge;
  const href = metricHrefs[metric.key];

  const inner = (
    <article className={cn(
      "surface px-4 py-4",
      href && "transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-md"
    )}>
      <div className="flex items-start justify-between gap-3">
        <span className={cn(
          "icon-tile",
          metricToneClass(metric.tone),
          metric.tone === "danger" && "animate-pulse"
        )}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="rounded-full border border-border/80 bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          Hoje
        </span>
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
        {metric.value}
      </p>
      <p className="mt-1 text-sm font-semibold text-foreground">{metric.label}</p>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">{metric.hint}</p>
    </article>
  );

  if (href) {
    return <Link href={href as Route}>{inner}</Link>;
  }
  return inner;
}

function DashboardSection({
  eyebrow,
  title,
  description,
  actionHref,
  actionLabel,
  children
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actionHref?: string;
  actionLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="panel-label">{eyebrow}</p>
          <h2 className="mt-1 text-lg font-semibold text-foreground">{title}</h2>
          {description ? (
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actionHref && actionLabel ? (
          <Button asChild variant="outline" size="sm" className="shrink-0 gap-2">
            <Link href={actionHref as Route}>
              {actionLabel}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function PriorityItem({ priority }: { priority: ExecutiveDashboardPriority }) {
  return (
    <article className="surface grid gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <ToneBadge tone={priority.tone}>{priority.reason}</ToneBadge>
          <span className="text-xs text-muted-foreground">
            {formatDateTime(priority.criticalAt)}
            {" · "}
            <span className={cn(
              new Date(priority.criticalAt).getTime() - Date.now() < 86_400_000
                ? "font-semibold text-rose-400"
                : "text-muted-foreground"
            )}>
              {formatRelativeTime(priority.criticalAt)}
            </span>
          </span>
        </div>
        <h3 className="mt-2 line-clamp-2 text-base font-semibold text-foreground">
          {priority.title}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{priority.agency}</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          <span className="font-semibold text-foreground">Ação recomendada:</span>{" "}
          {priority.recommendedAction}
        </p>
      </div>
      <Button asChild size="sm" className="gap-2 lg:justify-self-end">
        <Link href={priority.href as Route}>
          {priority.actionLabel}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </Button>
    </article>
  );
}

function RecommendedOpportunityCard({
  opportunity
}: {
  opportunity: ExecutiveDashboardRecommendedOpportunity;
}) {
  return (
    <article className="surface flex min-h-[230px] flex-col px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={opportunity.riskLabel === "Prazo crítico" ? "danger" : "info"}>
          {opportunity.riskLabel}
        </ToneBadge>
        <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
          {opportunity.fitScore}% aderência
        </span>
      </div>
      <h3 className="mt-3 line-clamp-3 text-base font-semibold leading-6 text-foreground">
        {opportunity.title}
      </h3>
      <p className="mt-2 line-clamp-1 text-sm text-muted-foreground">{opportunity.agency}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="panel-label">Valor estimado</dt>
          <dd className="mt-1 font-semibold text-foreground">
            {opportunity.estimatedValue == null
              ? "Não informado"
              : formatCurrencyBRL(Math.round(opportunity.estimatedValue * 100))}
          </dd>
        </div>
        <div>
          <dt className="panel-label">Abertura</dt>
          <dd className="mt-1 font-semibold text-foreground">
            {opportunity.openingAt ? formatDateTime(opportunity.openingAt) : "Não informada"}
          </dd>
        </div>
      </dl>
      <div className="mt-auto grid gap-2 pt-4 sm:grid-cols-2">
        <Button asChild variant="outline" size="sm" className="gap-2">
          <Link href={opportunity.href as Route}>
            <Eye className="h-3.5 w-3.5" />
            Ver detalhes
          </Link>
        </Button>
        <AddRecommendedOpportunityButton editalId={opportunity.id} />
      </div>
    </article>
  );
}

function AgendaEventCard({ event }: { event: ExecutiveDashboardAgendaEvent }) {
  return (
    <article className="surface px-4 py-4">
      <div className="flex items-start gap-3">
        <span className="icon-tile">
          <CalendarClock className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <ToneBadge tone="warning">{event.eventType}</ToneBadge>
            <span className="text-xs text-muted-foreground">{event.status}</span>
          </div>
          <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-foreground">
            {event.title}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">{event.agency}</p>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-sm font-semibold text-foreground">
            {formatDateTime(event.eventDate)}
            <span className={cn(
              "text-xs font-medium",
              new Date(event.eventDate).getTime() - Date.now() < 3_600_000
                ? "text-rose-400"
                : new Date(event.eventDate).getTime() - Date.now() < 86_400_000
                  ? "text-amber-400"
                  : "text-muted-foreground"
            )}>
              · {formatRelativeTime(event.eventDate)}
            </span>
          </p>
          <Button asChild variant="outline" size="sm" className="mt-3 w-full gap-2">
            <Link href={event.href as Route}>Abrir licitação</Link>
          </Button>
        </div>
      </div>
    </article>
  );
}

function AlertCard({ alert }: { alert: ExecutiveDashboardAlert }) {
  const Icon = alert.tone === "success" ? CheckCircle2 : alert.tone === "info" ? BellRing : AlertTriangle;

  return (
    <Link href={alert.href as Route} className="surface block px-4 py-4 transition hover:border-primary/35">
      <div className="flex items-start gap-3">
        <span className={cn("icon-tile", metricToneClass(alert.tone))}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="line-clamp-1 text-sm font-semibold text-foreground">{alert.title}</p>
          <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">
            {alert.detail}
          </p>
        </div>
      </div>
    </Link>
  );
}

function EmptyPanel({
  icon: Icon,
  title,
  description
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-border/80 bg-muted/35 px-5 py-8 text-center">
      <span className="icon-tile mx-auto">
        <Icon className="h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-semibold text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted-foreground">{description}</p>
    </div>
  );
}

function ToneBadge({
  tone,
  children
}: {
  tone: "danger" | "warning" | "info" | "success";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
        tone === "danger" && "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-300",
        tone === "warning" && "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-300",
        tone === "info" && "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-300",
        tone === "success" && "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-300"
      )}
    >
      {children}
    </span>
  );
}

function metricToneClass(tone: ExecutiveDashboardMetric["tone"] | ExecutiveDashboardAlert["tone"]) {
  if (tone === "danger") {
    return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-300";
  }

  if (tone === "warning") {
    return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-300";
  }

  if (tone === "success") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-300";
  }

  if (tone === "info") {
    return "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-300";
  }

  return "";
}
