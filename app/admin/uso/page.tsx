import { AdminMetricCard } from "@/components/workspace/ops-components";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { getAdminUsageSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminUsagePage() {
  await requireAdminPortalPageAccess("/admin/uso", "DASHBOARD_VIEW");
  const usage = await getAdminUsageSnapshot();

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Uso" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Telemetria de produto</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Uso do sistema</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Visão consolidada de adoção, consumo operacional e atividade de login.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <AdminMetricCard label="Usuários totais" value={String(usage.usersTotal)} />
        <AdminMetricCard label="Ativos (7d)" value={String(usage.usersActive7d)} />
        <AdminMetricCard label="Novos (7d)" value={String(usage.usersNew7d)} />
        <AdminMetricCard label="Novos (30d)" value={String(usage.usersNew30d)} />
        <AdminMetricCard label="Logins (7d)" value={String(usage.logins7d)} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <AdminMetricCard label="Análises totais" value={String(usage.analysesTotal)} />
        <AdminMetricCard label="Análises (30d)" value={String(usage.analyses30d)} />
        <AdminMetricCard label="Robôs ativos" value={String(usage.botsEnabled)} />
      </div>
    </section>
  );
}
