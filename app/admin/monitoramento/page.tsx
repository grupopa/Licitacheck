import { AdminMonitoringOperationsManager } from "@/components/admin/admin-monitoring-operations-manager";
import { AdminMetricCard } from "@/components/workspace/ops-components";
import {
  getAdminMonitoringSnapshot,
  listAdminMonitoringItems
} from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminMonitoringPage() {
  await requireAdminPortalPageAccess("/admin/monitoramento", "DASHBOARD_VIEW");
  const [monitoring, items] = await Promise.all([
    getAdminMonitoringSnapshot(),
    listAdminMonitoringItems()
  ]);
  const initialItems = items.map((item) => ({
    id: item.id,
    portal: item.portal,
    sourceUrl: item.sourceUrl,
    title: item.title,
    status: item.status,
    priority: item.priority,
    alertChannels: item.alertChannels,
    updatedAt: item.updatedAt.toISOString(),
    user: {
      id: item.user.id,
      name: item.user.name,
      email: item.user.email
    },
    portalConnection: {
      id: item.portalConnection.id,
      provider: item.portalConnection.provider,
      status: item.portalConnection.status,
      portal: item.portalConnection.portal
    }
  }));

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Engine operacional</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Monitoramento</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Controle de conexões, itens monitorados e falhas de entrega de alerta.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <AdminMetricCard label="Conexões" value={String(monitoring.connections)} />
        <AdminMetricCard label="Itens monitorados" value={String(monitoring.items)} />
        <AdminMetricCard label="Eventos (7d)" value={String(monitoring.events7d)} />
        <AdminMetricCard label="Falhas envio (7d)" value={String(monitoring.failedDeliveries7d)} />
      </div>

      <AdminMonitoringOperationsManager initialItems={initialItems} />
    </section>
  );
}
