import { AdminConsole } from "@/components/admin/admin-console";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import Link from "next/link";
import { getAdminConsoleData } from "@/server/admin/admin-service";
import { requireCurrentAdmin } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireCurrentAdmin();
  const data = await getAdminConsoleData().catch(() => null);

  if (!data) {
    return <DatabaseUnavailableState />;
  }

  const activePlans = data.plans.filter((plan) => plan.isActive).length;
  const adminUsers = data.users.filter((user) => user.role === "ADMIN").length;
  const subscribedUsers = data.users.filter((user) => user.subscription).length;
  const totalAnalyses = data.users.reduce((total, user) => total + user.analysesCount, 0);
  const monthlyRevenueLabel = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(data.billing.receivedCentsInMonth / 100);

  return (
    <div className="space-y-5">
      <section className="hero-panel px-7 py-7">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <div className="max-w-3xl">
            <p className="panel-label">Administracao</p>
            <h1 className="mt-2 text-3xl font-semibold md:text-[38px]">
              Console comercial e operacional
            </h1>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              Gerencie planos, usuarios, Radar e financeiro em um unico lugar.
            </p>
            <div className="mt-4">
              <Link
                href="/admin/privacy"
                className="inline-flex items-center rounded-full border border-[#D7DEEA] bg-white px-4 py-2 text-sm font-medium text-[#0B0F1A] transition hover:bg-[#F8FAFC]"
              >
                Abrir governanca LGPD
              </Link>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <SummaryCard label="Planos ativos" value={String(activePlans)} />
            <SummaryCard label="Usuarios com plano" value={String(subscribedUsers)} />
            <SummaryCard label="Administradores" value={String(adminUsers)} />
            <SummaryCard label="Analises acumuladas" value={String(totalAnalyses)} />
            <SummaryCard label="Receita no mes" value={monthlyRevenueLabel} />
            <SummaryCard
              label="Taxa de erro Radar"
              value={`${data.radarMetrics.errorRatePercent.toFixed(1)}%`}
            />
          </div>
        </div>
      </section>

      <AdminConsole
        plans={data.plans.map((plan) => ({
          id: plan.id,
          key: plan.key,
          name: plan.name,
          description: plan.description,
          priceMonthlyCents: plan.priceMonthlyCents,
          analysesPerMonth: plan.analysesPerMonth,
          aiEnabled: plan.aiEnabled,
          exportEnabled: plan.exportEnabled,
          prioritySupport: plan.prioritySupport,
          teamSeats: plan.teamSeats,
          displayOrder: plan.displayOrder,
          isActive: plan.isActive
        }))}
        siteSettings={{
          marketingHeroTitle:
            typeof data.siteSettings.marketingHeroTitle === "string"
              ? data.siteSettings.marketingHeroTitle
              : "",
          marketingHeroSubtitle:
            typeof data.siteSettings.marketingHeroSubtitle === "string"
              ? data.siteSettings.marketingHeroSubtitle
              : "",
          pricingFootnote:
            typeof data.siteSettings.pricingFootnote === "string"
              ? data.siteSettings.pricingFootnote
              : "",
          marketingHighlights: Array.isArray(data.siteSettings.marketingHighlights)
            ? data.siteSettings.marketingHighlights.filter(
                (item): item is string => typeof item === "string"
              )
            : [],
          aiProvider:
            data.siteSettings.aiProvider === "ollama" ||
            data.siteSettings.aiProvider === "gemini" ||
            data.siteSettings.aiProvider === "groq"
              ? data.siteSettings.aiProvider
              : serverEnv.AI_PROVIDER
        }}
        users={data.users.map((user) => ({
          ...user,
          createdAt: user.createdAt.toISOString(),
          subscription: user.subscription
            ? {
                ...user.subscription,
                currentPeriodEnd: user.subscription.currentPeriodEnd.toISOString()
              }
            : null
        }))}
        radarMetrics={{
          ...data.radarMetrics,
          recentLogs: data.radarMetrics.recentLogs.map((log) => ({
            ...log,
            createdAt: log.createdAt.toISOString()
          }))
        }}
        radarDigest={{
          ...data.radarDigest,
          eligibleRecipients: data.radarDigest.eligibleRecipients.map((recipient) => ({
            ...recipient,
            lastDigestSentAt: recipient.lastDigestSentAt
              ? recipient.lastDigestSentAt.toISOString()
              : null
          })),
          recentDispatches: data.radarDigest.recentDispatches.map((dispatch) => ({
            ...dispatch,
            sentAt: dispatch.sentAt.toISOString()
          }))
        }}
        billing={{
          ...data.billing,
          recentTransactions: data.billing.recentTransactions.map((transaction) => ({
            ...transaction,
            createdAt: transaction.createdAt.toISOString(),
            paidAt: transaction.paidAt ? transaction.paidAt.toISOString() : null
          }))
        }}
      />
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-stat-card-muted">
      <p className="panel-label">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  );
}
