import { AdminIntegrationsOperationsManager } from "@/components/admin/admin-integrations-operations-manager";
import { getAdminIntegrationsSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminIntegrationsPage() {
  await requireAdminPortalPageAccess("/admin/integracoes", "DASHBOARD_VIEW");
  const integrations = await getAdminIntegrationsSnapshot();

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Conectividade</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Integrações</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Status tecnico das integracoes de pagamento, IA, monitoramento e ingestao ComprasGov.
        </p>
      </div>
      <AdminIntegrationsOperationsManager initialSnapshot={integrations} />
    </section>
  );
}
