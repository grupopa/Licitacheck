import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { AdminConsole } from "@/components/admin/admin-console";
import { requireCurrentAdmin } from "@/server/auth/session";
import { getAdminConsoleData } from "@/server/admin/admin-service";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireCurrentAdmin();
  const data = await getAdminConsoleData().catch(() => null);

  if (!data) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="space-y-6">
      <section className="hero-panel px-7 py-7">
        <p className="panel-label">Administração</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-slate-950">
          Console comercial e de acesso
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
          Atualize preços, conteúdo da landing page e permissões de usuários sem alterar o
          código-fonte.
        </p>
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
