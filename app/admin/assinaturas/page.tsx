import { AdminSubscriptionsManager } from "@/components/admin/admin-subscriptions-manager";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { getAllPlansForAdmin } from "@/server/billing/plan-service";
import { listAdminSubscriptions } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminSubscriptionsPage() {
  await requireAdminPortalPageAccess("/admin/assinaturas", "BILLING_VIEW");
  const [subscriptions, plans] = await Promise.all([listAdminSubscriptions(), getAllPlansForAdmin()]);
  const initialSubscriptions = subscriptions.map((subscription) => ({
    id: subscription.id,
    user: {
      id: subscription.user.id,
      name: subscription.user.name,
      email: subscription.user.email
    },
    plan: {
      key: subscription.plan.key,
      name: subscription.plan.name,
      priceMonthlyCents: subscription.plan.priceMonthlyCents
    },
    status: subscription.status,
    currentPeriodStart: subscription.currentPeriodStart.toISOString(),
    currentPeriodEnd: subscription.currentPeriodEnd.toISOString()
  }));
  const planOptions = plans.map((plan) => ({
    key: plan.key,
    name: plan.name,
    priceMonthlyCents: plan.priceMonthlyCents
  }));

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Assinaturas" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Ciclo comercial</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Assinaturas</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Controle de status, vigência e plano contratado por conta.
        </p>
      </div>
      <AdminSubscriptionsManager
        initialSubscriptions={initialSubscriptions}
        planOptions={planOptions}
      />
    </section>
  );
}
