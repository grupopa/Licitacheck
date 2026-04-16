import { AdminEditalOperationsManager } from "@/components/admin/admin-edital-operations-manager";
import { listAdminEditais } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminEditaisPage() {
  await requireAdminPortalPageAccess("/admin/editais", "DASHBOARD_VIEW");
  const editais = await listAdminEditais();
  const initialRows = editais.map((edital) => ({
    id: edital.id,
    kind: edital.kind,
    caseName: edital.caseName,
    agency: edital.agency,
    editalNumber: edital.editalNumber,
    sessionDate: edital.sessionDate.toISOString(),
    status: edital.status,
    overallRisk: edital.overallRisk,
    opportunityPipelineStage: edital.opportunityPipelineStage,
    user: {
      id: edital.user.id,
      name: edital.user.name,
      email: edital.user.email
    },
    updatedAt: edital.updatedAt.toISOString()
  }));

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Operação comercial</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Editais analisados</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Controle de licitacoes processadas e responsaveis por analise.
        </p>
      </div>
      <AdminEditalOperationsManager initialRows={initialRows} />
    </section>
  );
}
