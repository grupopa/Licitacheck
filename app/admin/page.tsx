import type { Route } from "next";
import Link from "next/link";

import { formatCurrencyBRL } from "@/lib/format";
import { getAdminOperationalAlerts } from "@/server/admin/admin-operational-alerts-service";
import { getAdminConsoleData } from "@/server/admin/admin-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdminPortalPageAccess("/admin", "DASHBOARD_VIEW");
  const [data, operationalAlerts] = await Promise.all([
    getAdminConsoleData(),
    getAdminOperationalAlerts().catch(() => ({
      generatedAt: new Date().toISOString(),
      alerts: []
    }))
  ]);

  const usersTotal = data.users.length;
  const subscriptionsActive = data.users.filter((user) => user.subscription?.status === "ACTIVE").length;
  const analysesTotal = data.users.reduce((acc, user) => acc + user.analysesCount, 0);
  const radarErrorRate = `${data.radarMetrics.errorRatePercent.toFixed(1)}%`;

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Executive overview</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Dashboard administrativo</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Visao central para receita, base ativa e operacao critica sem excesso de widgets.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <QuickLink href="/admin/usuarios" label="Usuários" />
          <QuickLink href="/admin/financeiro" label="Financeiro" />
          <QuickLink href="/admin/monitoramento" label="Monitoramento" />
          <QuickLink href="/admin/configuracoes" label="Configurações" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Usuários totais" value={String(usersTotal)} />
        <MetricCard label="Assinaturas ativas" value={String(subscriptionsActive)} />
        <MetricCard label="Receita mês" value={formatCurrencyBRL(data.billing.receivedCentsInMonth)} />
        <MetricCard label="Análises" value={String(analysesTotal)} />
        <MetricCard label="Erro Radar" value={radarErrorRate} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-950">Alertas operacionais</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Atualizado em {new Date(operationalAlerts.generatedAt).toLocaleString("pt-BR")}
          </p>
          <div className="mt-3 space-y-2">
            {operationalAlerts.alerts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-3 text-sm text-muted-foreground">
                Sem alertas críticos neste momento.
              </p>
            ) : (
              operationalAlerts.alerts.slice(0, 8).map((alert) => (
                <article
                  key={alert.id}
                  className={
                    alert.severity === "critical"
                      ? "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-3"
                      : alert.severity === "warning"
                        ? "rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-3"
                        : "rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-3"
                  }
                >
                  <p className="text-sm font-semibold text-slate-900">{alert.title}</p>
                  <p className="mt-1 text-xs text-[#475467]">{alert.description}</p>
                  <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                    {alert.metricLabel}
                  </p>
                  <p className="text-sm font-semibold text-slate-900">{alert.metricValue}</p>
                </article>
              ))
            )}
          </div>
        </div>

        <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-950">Indicadores de IA e monitoramento</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <MetricCard
              label="Cache report hit"
              value={String(data.aiOrchestrationMetrics.report.cacheHits)}
            />
            <MetricCard
              label="Cache report miss"
              value={String(data.aiOrchestrationMetrics.report.cacheMisses)}
            />
            <MetricCard
              label="Eventos monitor (14d)"
              value={String(data.monitoringMetrics.totalEvents)}
            />
            <MetricCard
              label="Falha entrega"
              value={`${data.monitoringMetrics.deliveryFailureRatePercent.toFixed(2)}%`}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] border border-[#D7DEEA] bg-white px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
    </div>
  );
}

function QuickLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href as Route}
      className="inline-flex rounded-full border border-[#D7DEEA] bg-white px-4 py-2 text-sm font-medium text-slate-900"
    >
      {label}
    </Link>
  );
}
