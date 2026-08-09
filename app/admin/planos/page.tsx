import { AdminPlansManager } from "@/components/admin/admin-plans-manager";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { getAllPlansForAdmin } from "@/server/billing/plan-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminPlansPage() {
  await requireAdminPortalPageAccess("/admin/planos", "BILLING_VIEW");
  const plans = await getAllPlansForAdmin();

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Planos" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Catálogo comercial</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Planos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Limites e parâmetros ativos de cada plano de assinatura.
        </p>
      </div>
      <AdminPlansManager initialPlans={plans} />
    </section>
  );
}
