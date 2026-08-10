import { Breadcrumb } from "@/components/navigation/breadcrumb";
import dynamicImport from "next/dynamic";

import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

const ManualEditalDebugConsole = dynamicImport(
  () => import("@/components/admin/manual-edital-debug-console").then((mod) => mod.ManualEditalDebugConsole),
  {
    loading: () => <div className="h-72 animate-pulse rounded-2xl border border-border bg-background" />
  }
);

export default async function ManualEditalDebugPage() {
  await requireAdminPortalPageAccess("/admin/manual-edital-debug", "DASHBOARD_VIEW");

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Debug Edital" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Diagnóstico interno</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">
          Inspeção Manual de Edital
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Fluxo técnico real com comparação entre extraído, estruturado, decidido, persistido e renderizado.
        </p>
      </div>
      <ManualEditalDebugConsole />
    </section>
  );
}
