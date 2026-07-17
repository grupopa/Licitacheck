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
      <div className="admin-header-panel">
        <p className="panel-label">Segurança operacional</p>
        <h1 className="mt-2 text-2xl font-semibold text-neutral-900">Logs e auditoria</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Histórico rastreável de ações sensíveis no portal administrativo.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full border-collapse">
          <thead className="bg-slate-50/90">
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-neutral-500">
              <th className="px-4 py-3">Quando</th>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Ação</th>
              <th className="px-4 py-3">Recurso</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-sm text-neutral-500">
                  Nenhum log registrado.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="border-t border-neutral-200">
                  <td className="px-4 py-3 text-sm text-neutral-500">{formatDateTime(log.createdAt)}</td>
                  <td className="px-4 py-3">
                    <p className="text-sm font-semibold text-card-foreground">{log.adminUser?.name ?? "Sistema"}</p>
                    <p className="text-xs text-neutral-500">{log.adminUser?.email ?? "-"}</p>
                  </td>
                  <td className="px-4 py-3 text-sm text-neutral-500">{log.action}</td>
                  <td className="px-4 py-3 text-sm text-neutral-500">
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
