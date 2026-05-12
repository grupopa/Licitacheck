import { AdminAiLabPanel } from "@/components/admin/admin-ai-lab-panel";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminAiLabPage() {
  await requireAdminPortalPageAccess("/admin/ai-lab", "DASHBOARD_VIEW");

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Inteligência Artificial</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">AI Lab</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Status do serviço, histórico de análises e gerenciamento da base jurídica.
        </p>
      </div>
      <div className="mx-auto max-w-3xl">
        <div className="rounded-2xl border border-white/10 bg-[#111827] p-5">
          <AdminAiLabPanel />
        </div>
      </div>
    </section>
  );
}
