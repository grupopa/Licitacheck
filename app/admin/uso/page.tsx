import { getAdminUsageSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminUsagePage() {
  await requireAdminPortalPageAccess("/admin/uso", "DASHBOARD_VIEW");
  const usage = await getAdminUsageSnapshot();

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Telemetria de produto</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Uso do sistema</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Visão consolidada de adoção, consumo operacional e atividade de login.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Usuários totais" value={String(usage.usersTotal)} />
        <MetricCard label="Ativos (7d)" value={String(usage.usersActive7d)} />
        <MetricCard label="Novos (7d)" value={String(usage.usersNew7d)} />
        <MetricCard label="Novos (30d)" value={String(usage.usersNew30d)} />
        <MetricCard label="Logins (7d)" value={String(usage.logins7d)} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Análises totais" value={String(usage.analysesTotal)} />
        <MetricCard label="Análises (30d)" value={String(usage.analyses30d)} />
        <MetricCard label="Itens monitorados" value={String(usage.monitoringItems)} />
        <MetricCard label="Robôs ativos" value={String(usage.botsEnabled)} />
        <MetricCard label="Alertas (30d)" value={String(usage.alerts30d)} />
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
