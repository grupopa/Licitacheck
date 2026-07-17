import dynamicImport from "next/dynamic";

import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

const ManualEditalDebugConsole = dynamicImport(
  () => import("@/components/admin/manual-edital-debug-console").then((mod) => mod.ManualEditalDebugConsole),
  {
    loading: () => <div className="h-72 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
  }
);

export default async function ManualEditalDebugPage() {
  await requireAdminPortalPageAccess("/admin/manual-edital-debug", "DASHBOARD_VIEW");

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Diagnóstico interno</p>
        <h1 className="mt-2 text-2xl font-semibold text-neutral-900">
          Inspeção Manual de Edital
        </h1>
        <p className="mt-2 text-sm text-neutral-500">
          Fluxo técnico real com comparação entre extraído, estruturado, decidido, persistido e renderizado.
        </p>
      </div>
      <ManualEditalDebugConsole />
    </section>
  );
}
