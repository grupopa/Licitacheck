import { AdminMetricCard } from "@/components/workspace/ops-components";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { formatCurrencyBRL } from "@/lib/format";
import { getAdminMonetizationSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPortalPageAccess } from "@/server/auth/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminMonetizationPage() {
  await requireAdminPortalPageAccess("/admin/monetizacao", "BILLING_VIEW");
  const monetization = await getAdminMonetizationSnapshot();

  return (
    <section className="admin-page">
            <Breadcrumb
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Monetização" }
        ]}
        className="mb-3"
      />
      <div className="admin-header-panel">
        <p className="panel-label">Revenue control</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Monetização SaaS</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          MRR, funil de pagamentos e desempenho de conversão no mês.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <AdminMetricCard label="MRR estimado" value={formatCurrencyBRL(monetization.mrrCents)} />
        <AdminMetricCard label="Receita no mês" value={formatCurrencyBRL(monetization.billing.receivedCentsInMonth)} />
        <AdminMetricCard label="Assinaturas ativas" value={String(monetization.active)} />
        <AdminMetricCard label="Trials ativos" value={String(monetization.trials)} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-background shadow-sm">
        <table className="w-full border-collapse">
          <thead className="bg-muted">
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-muted-foreground">
              <th className="px-4 py-3">Plano</th>
              <th className="px-4 py-3">Vendas no mês</th>
              <th className="px-4 py-3">Receita</th>
            </tr>
          </thead>
          <tbody>
            {monetization.billing.topPlansThisMonth.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Sem transações aprovadas neste mês.
                </td>
              </tr>
            ) : (
              monetization.billing.topPlansThisMonth.map((entry) => (
                <tr key={entry.planKey} className="border-t border-border">
                  <td className="px-4 py-3 text-sm font-semibold text-foreground">{entry.planKey}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{entry.count}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground tabular-nums">{formatCurrencyBRL(entry.amountCents)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
