import type { Route } from "next";
import Link from "next/link";

import { AdminMetricCard } from "@/components/workspace/ops-components";
import { Breadcrumb } from "@/components/navigation/breadcrumb";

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
    <section className="admin-page">
      <Breadcrumb items={[{ label: "Admin", href: "/admin" }]} className="mb-3" />
      <div className="admin-header-panel">
        <p className="panel-label">Executive overview</p>
        <h1 className="mt-2 font-semibold text-foreground">Dashboard administrativo</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">
          Visao central para receita, base ativa e operacao critica sem excesso de widgets.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <QuickLink href="/admin/usuarios" label="Usuários" />
          <QuickLink href="/admin/financeiro" label="Financeiro" />
          <QuickLink href="/admin/monitoramento" label="Monitoramento" />
          <QuickLink href="/admin/configuracoes" label="Configurações" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-7">
        <AdminMetricCard label="Usuários totais" value={String(usersTotal)} />
        <AdminMetricCard label="Assinaturas ativas" value={String(subscriptionsActive)} />
        <AdminMetricCard label="Receita mês" value={formatCurrencyBRL(data.billing.receivedCentsInMonth)} />
        <AdminMetricCard label="Análises" value={String(analysesTotal)} />
        <AdminMetricCard label="Erro Radar" value={radarErrorRate} />
        <AdminMetricCard label="Cache Radar" value={`${data.radarMetrics.cacheHitRatePercent.toFixed(1)}%`} />
        <AdminMetricCard label="P95 Radar" value={data.radarMetrics.p95LatencyMs != null ? `${data.radarMetrics.p95LatencyMs} ms` : "n/d"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="admin-panel">
          <h2 className="text-lg font-semibold text-foreground">Alertas operacionais</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Atualizado em {new Date(operationalAlerts.generatedAt).toLocaleString("pt-BR")}
          </p>
          <div className="mt-3 space-y-2">
            {operationalAlerts.alerts.length === 0 ? (
              <p className="subtle-card border-dashed px-3 py-3 text-sm text-muted-foreground">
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
                        : "rounded-xl border border-border bg-muted px-3 py-3"
                  }
                >
                  <p className="text-sm font-semibold text-foreground">{alert.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{alert.description}</p>
                  <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {alert.metricLabel}
                  </p>
                  <p className="text-sm font-semibold text-foreground">{alert.metricValue}</p>
                </article>
              ))
            )}
          </div>
        </div>

        <div className="admin-panel">
          <h2 className="text-lg font-semibold text-foreground">Indicadores de IA e monitoramento</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <AdminMetricCard label="Cache report hit" value={String(data.aiOrchestrationMetrics.report.cacheHits)} />
            <AdminMetricCard label="Cache report miss" value={String(data.aiOrchestrationMetrics.report.cacheMisses)} />
            <AdminMetricCard label="Eventos monitor (14d)" value={String(data.monitoringMetrics.totalEvents)} />
            <AdminMetricCard label="Falha entrega" value={`${data.monitoringMetrics.deliveryFailureRatePercent.toFixed(2)}%`} />
          </div>
        </div>
      </div>
    </section>
  );
}

function QuickLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href as Route}
      className="inline-flex rounded-xl border border-border/80 bg-background px-4 py-2 text-sm font-medium text-foreground shadow-sm transition hover:border-primary/35 hover:text-primary"
    >
      {label}
    </Link>
  );
}
