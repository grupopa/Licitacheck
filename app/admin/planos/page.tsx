import { AdminPlansManager } from "@/components/admin/admin-plans-manager";
import { getAllPlansForAdmin } from "@/server/billing/plan-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminPlansPage() {
  await requireAdminPortalPageAccess("/admin/planos", "BILLING_VIEW");
  const plans = await getAllPlansForAdmin();

  return (
    <section className="space-y-5">
      <div className="rounded-[24px] border border-[#D7DEEA] bg-white px-6 py-6">
        <p className="panel-label">Catálogo comercial</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Planos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Limites e parâmetros ativos de cada plano de assinatura.
        </p>
      </div>
      <AdminPlansManager initialPlans={plans} />
    </section>
  );
}
