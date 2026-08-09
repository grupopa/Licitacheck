import { AdminFinanceOperationsManager } from "@/components/admin/admin-finance-operations-manager";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { AdminMetricCard } from "@/components/workspace/ops-components";
import { formatCurrencyBRL } from "@/lib/format";
import { getAdminBillingOverview } from "@/server/admin/admin-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminFinanceiroPage() {
  await requireAdminPortalPageAccess("/admin/financeiro", "BILLING_VIEW");
  const billing = await getAdminBillingOverview({
    transactionsLimit: 400
  });
  const initialRows = billing.recentTransactions.map((transaction) => ({
    id: transaction.id,
    userName: transaction.userName,
    userEmail: transaction.userEmail,
    provider: transaction.provider,
    planKey: transaction.planKey,
    amountCents: transaction.amountCents,
    status: transaction.status,
    externalReference: transaction.externalReference,
    providerCheckoutId: transaction.providerCheckoutId,
    billingCycle: transaction.billingCycle,
    paymentMethod: transaction.paymentMethod,
    providerCustomerId: transaction.providerCustomerId,
    providerPaymentId: transaction.providerPaymentId,
    providerSubscriptionId: transaction.providerSubscriptionId,
    providerInvoiceUrl: transaction.providerInvoiceUrl,
    createdAt: transaction.createdAt.toISOString(),
    paidAt: transaction.paidAt ? transaction.paidAt.toISOString() : null
  }));

  return (
    <section className="admin-page">
      <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Financeiro" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Receita e cobrança</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Financeiro</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Indicadores de cobrança, aprovação e transações recentes.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <AdminMetricCard label={`Receita ${billing.monthLabel}`} value={formatCurrencyBRL(billing.receivedCentsInMonth)} />
        <AdminMetricCard label="Aprovadas" value={String(billing.approvedTransactionsInMonth)} />
        <AdminMetricCard label="Pendentes" value={String(billing.pendingTransactionsInMonth)} />
        <AdminMetricCard label="Compradores" value={String(billing.buyersInMonth)} />
        <AdminMetricCard label="Taxa aprovação" value={`${billing.approvalRatePercent.toFixed(2)}%`} />
      </div>

      <AdminFinanceOperationsManager initialRows={initialRows} />
    </section>
  );
}
