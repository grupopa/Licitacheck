import { AdminConsole } from "@/components/admin/admin-console";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { requireCurrentAdmin } from "@/server/auth/session";
import { getAdminConsoleData } from "@/server/admin/admin-service";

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

  return (
    <div className="space-y-5">
      <section className="hero-panel px-7 py-7">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <div className="max-w-3xl">
            <p className="panel-label">Administração</p>
            <h1 className="mt-2 text-3xl font-semibold md:text-[38px]">
              Console comercial e de acesso
            </h1>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              Gerencie planos, conteúdo público e acesso de usuários sem poluir a operação do
              produto com excesso de informação na mesma tela.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <SummaryCard label="Planos ativos" value={String(activePlans)} />
            <SummaryCard label="Usuários com plano" value={String(subscribedUsers)} />
            <SummaryCard label="Administradores" value={String(adminUsers)} />
            <SummaryCard label="Análises acumuladas" value={String(totalAnalyses)} />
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
            : []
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
