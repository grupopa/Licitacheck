import { AdminFinanceOperationsManager } from "@/components/admin/admin-finance-operations-manager";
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
      <div className="admin-header-panel">
        <p className="panel-label">Receita e cobrança</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Financeiro</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Indicadores de cobrança, aprovação e transações recentes.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label={`Receita ${billing.monthLabel}`} value={formatCurrencyBRL(billing.receivedCentsInMonth)} />
        <MetricCard label="Aprovadas" value={String(billing.approvedTransactionsInMonth)} />
        <MetricCard label="Pendentes" value={String(billing.pendingTransactionsInMonth)} />
        <MetricCard label="Compradores" value={String(billing.buyersInMonth)} />
        <MetricCard label="Taxa aprovação" value={`${billing.approvalRatePercent.toFixed(2)}%`} />
      </div>

      <AdminFinanceOperationsManager initialRows={initialRows} />
    </section>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
    </div>
  );
}
