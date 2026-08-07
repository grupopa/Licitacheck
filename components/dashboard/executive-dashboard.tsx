import type { Route } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Eye,
  Radar,
  SearchCheck,
  Target,
  TrendingUp,
  type LucideIcon
} from "lucide-react";

import { AddRecommendedOpportunityButton } from "@/components/dashboard/recommended-opportunity-actions";
import { DashboardKpiBar } from "@/components/dashboard/dashboard-kpi-bar";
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

function getGreeting(): string {
  const now = new Date();
  const hourBRT = parseInt(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(now),
    10
  );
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
    return past ? `há ${h}h${m > 0 ? `${m}min` : ""}` : `em ${h}h${m > 0 ? `${m}min` : ""}`;
  }
  const d = Math.floor(abs / 86_400_000);
  return past ? `há ${d}d` : `em ${d}d`;
}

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
      {/* ── HEADER ── */}
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">Início</p>
          <h1 className="mt-1 truncate text-2xl font-bold tracking-tight text-neutral-900 md:text-3xl">
            {greeting}, {firstName}.
          </h1>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <Button asChild className="gap-2 h-10 px-4 font-semibold">
            <Link href={"/radar" as Route}>
              <SearchCheck className="h-4 w-4" />
              Buscar oportunidades
            </Link>
          </Button>
          <Button asChild variant="outline" className="gap-2 h-10 px-4">
            <Link href={"/opportunities" as Route}>
              <Target className="h-4 w-4" />
              Minhas Licitações
            </Link>
          </Button>
        </div>
      </header>

      {/* ── RECOMMENDED ACTION (INLINE) ── */}
      {nextPriority ? (
        <div className="mb-6 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                  Ação recomendada
                </p>
              </div>
              <p className="mt-1 line-clamp-1 font-semibold text-neutral-900">
                {nextPriority.title}
              </p>
              <p className="mt-0.5 text-sm text-neutral-600">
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

      {/* ── KPI BAR ── */}
      <DashboardKpiBar snapshot={snapshot} />

      {/* ── MAIN CONTENT GRID ── */}
      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
        <div className="space-y-6">
          <DashboardSection
            eyebrow="Ações Prioritárias"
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
            eyebrow="Radar de Oportunidades"
            title="Novas oportunidades recomendadas"
            description="Licitações recentes para avaliar aderência e levar para análise quando fizer sentido."
            actionHref="/radar"
            actionLabel="Abrir Radar"
          >
            {snapshot.recommendedOpportunities.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2">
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

        <aside className="space-y-6">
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

          <DashboardSection eyebrow="Alertas Oficiais" title="Alertas importantes">
            {snapshot.alerts.length > 0 ? (
              <div className="space-y-3">
                {snapshot.alerts.map((alert) => (
                  <AlertCard key={alert.id} alert={alert} />
                ))}
              </div>
            ) : (
              <EmptyPanel
                icon={CheckCircle2}
                title="Rotina sob controle"
                description="Nenhum alerta no momento. Continue acompanhando suas licitações normalmente."
              />
            )}
          </DashboardSection>
        </aside>
      </section>
    </WorkspacePage>
  );
}

// ─── Section wrapper ─────────────────────────────────────────────────────────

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
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">{eyebrow}</p>
          <h2 className="mt-1 truncate text-lg font-bold text-neutral-900">{title}</h2>
          {description ? (
            <p className="mt-1 max-w-2xl text-sm leading-6 text-neutral-500">{description}</p>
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

// ─── Priority Items ──────────────────────────────────────────────────────────

function PriorityItem({ priority }: { priority: ExecutiveDashboardPriority }) {
  return (
    <article className="group rounded-2xl border border-neutral-200 bg-white px-5 py-5 shadow-sm transition-all duration-200 hover:shadow-md hover:border-neutral-300">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ToneBadge tone={priority.tone}>{priority.reason}</ToneBadge>
            <span className="text-xs text-neutral-500">
              {formatDateTime(priority.criticalAt)}
              {" · "}
              <span className={cn(
                "font-medium",
                new Date(priority.criticalAt).getTime() - Date.now() < 86_400_000
                  ? "text-rose-500"
                  : "text-neutral-500"
              )}>
                {formatRelativeTime(priority.criticalAt)}
              </span>
            </span>
          </div>
          <h3 className="mt-2.5 line-clamp-2 text-base font-semibold text-neutral-900">
            {priority.title}
          </h3>
          <p className="mt-1 truncate text-sm text-neutral-500">{priority.agency}</p>
          <p className="mt-2 text-sm leading-6 text-neutral-600">
            <span className="font-semibold text-neutral-800">Ação recomendada:</span>{" "}
            {priority.recommendedAction}
          </p>
        </div>
        <Button asChild size="sm" className="gap-2 lg:justify-self-end">
          <Link href={priority.href as Route}>
            {priority.actionLabel}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>
    </article>
  );
}

// ─── Recommended Opportunity Cards ───────────────────────────────────────────

function RecommendedOpportunityCard({
  opportunity
}: {
  opportunity: ExecutiveDashboardRecommendedOpportunity;
}) {
  return (
    <article className="group flex min-h-[240px] flex-col rounded-2xl border border-neutral-200 bg-white px-5 py-5 shadow-sm transition-all duration-200 hover:shadow-md hover:border-neutral-300">
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={opportunity.riskLabel === "Prazo crítico" ? "danger" : "info"}>
          {opportunity.riskLabel}
        </ToneBadge>
        <span className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
          <TrendingUp className="h-3 w-3" />
          {opportunity.fitScore}%
        </span>
      </div>
      <h3 className="mt-3 line-clamp-3 text-base font-semibold leading-6 text-neutral-900">
        {opportunity.title}
      </h3>
      <p className="mt-2 line-clamp-1 text-sm text-neutral-500">{opportunity.agency}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg bg-neutral-50 p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Valor</dt>
          <dd className="mt-1 truncate font-bold text-neutral-900 tabular-nums">
            {opportunity.estimatedValue == null
              ? "N/I"
              : formatCurrencyBRL(Math.round(opportunity.estimatedValue))}
          </dd>
        </div>
        <div className="rounded-lg bg-neutral-50 p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Abertura</dt>
          <dd className="mt-1 truncate font-bold text-neutral-900">
            {opportunity.openingAt ? formatDateTime(opportunity.openingAt) : "N/I"}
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

// ─── Agenda Cards ────────────────────────────────────────────────────────────

function AgendaEventCard({ event }: { event: ExecutiveDashboardAgendaEvent }) {
  return (
    <article className="group rounded-2xl border border-neutral-200 bg-white px-4 py-4 shadow-sm transition-all duration-200 hover:shadow-md hover:border-neutral-300">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <CalendarClock className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <ToneBadge tone="warning">{event.eventType}</ToneBadge>
            <span className="text-xs text-neutral-400">{event.status}</span>
          </div>
          <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-neutral-900">
            {event.title}
          </h3>
          <p className="mt-1 text-xs text-neutral-500">{event.agency}</p>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-sm font-semibold text-neutral-900">
            {formatDateTime(event.eventDate)}
            <span className={cn(
              "text-xs font-medium",
              new Date(event.eventDate).getTime() - Date.now() < 3_600_000
                ? "text-rose-500"
                : new Date(event.eventDate).getTime() - Date.now() < 86_400_000
                  ? "text-amber-500"
                  : "text-neutral-400"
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

// ─── Alert Cards ─────────────────────────────────────────────────────────────

function AlertCard({ alert }: { alert: ExecutiveDashboardAlert }) {
  const Icon = alert.tone === "success" ? CheckCircle2 : alert.tone === "info" ? BellRing : AlertTriangle;

  return (
    <Link
      href={alert.href as Route}
      className="group block rounded-2xl border border-neutral-200 bg-white px-4 py-4 shadow-sm transition-all duration-200 hover:shadow-md hover:border-neutral-300"
    >
      <div className="flex items-start gap-3">
        <span className={cn(
          "flex h-10 w-10 items-center justify-center rounded-xl",
          alert.tone === "danger" && "bg-rose-500",
          alert.tone === "warning" && "bg-amber-500",
          alert.tone === "success" && "bg-emerald-500",
          alert.tone === "info" && "bg-primary"
        )}>
          <Icon className="h-4 w-4 text-white" />
        </span>
        <div className="min-w-0">
          <p className="line-clamp-1 text-sm font-semibold text-neutral-900">{alert.title}</p>
          <p className="mt-1 line-clamp-2 text-sm leading-6 text-neutral-500">
            {alert.detail}
          </p>
        </div>
      </div>
    </Link>
  );
}

// ─── Empty Panel ─────────────────────────────────────────────────────────────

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
    <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/50 px-6 py-10 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </span>
      <p className="mt-4 text-sm font-semibold text-neutral-800">{title}</p>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-neutral-500">{description}</p>
    </div>
  );
}

// ─── Tone Badge ──────────────────────────────────────────────────────────────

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
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        tone === "danger" && "border-rose-200 bg-rose-50 text-rose-700",
        tone === "warning" && "border-amber-200 bg-amber-50 text-amber-700",
        tone === "info" && "border-blue-200 bg-blue-50 text-blue-700",
        tone === "success" && "border-emerald-200 bg-emerald-50 text-emerald-700"
      )}
    >
      {children}
    </span>
  );
}
