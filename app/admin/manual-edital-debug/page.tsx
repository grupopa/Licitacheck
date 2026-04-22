import { ManualEditalDebugConsole } from "@/components/admin/manual-edital-debug-console";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function ManualEditalDebugPage() {
  await requireAdminPortalPageAccess("/admin/manual-edital-debug", "DASHBOARD_VIEW");

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Diagnóstico interno</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">
          Inspeção Manual de Edital
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Pipeline real com comparação entre extraído, estruturado, decidido, persistido e renderizado.
        </p>
      </div>
      <ManualEditalDebugConsole />
    </section>
  );
}
