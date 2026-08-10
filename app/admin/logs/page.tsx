import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { formatDateTime } from "@/lib/format";
import { listAdminAuditLogs } from "@/server/admin/admin-audit-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  await requireAdminPortalPageAccess("/admin/logs", "DASHBOARD_VIEW");
  const logs = await listAdminAuditLogs({
    limit: 300
  });

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Logs" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Segurança operacional</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Logs e auditoria</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Histórico rastreável de ações sensíveis no portal administrativo.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-background shadow-sm">
        <table className="w-full border-collapse">
          <thead className="bg-slate-50/90">
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-muted-foreground">
              <th className="px-4 py-3">Quando</th>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Ação</th>
              <th className="px-4 py-3">Recurso</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nenhum log registrado.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="border-t border-border">
                  <td className="px-4 py-3 text-sm text-muted-foreground">{formatDateTime(log.createdAt)}</td>
                  <td className="px-4 py-3">
                    <p className="text-sm font-semibold text-card-foreground">{log.adminUser?.name ?? "Sistema"}</p>
                    <p className="text-xs text-muted-foreground">{log.adminUser?.email ?? "-"}</p>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{log.action}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {log.resourceType}
                    {log.resourceId ? ` (${log.resourceId})` : ""}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
