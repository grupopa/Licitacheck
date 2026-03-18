import { PricingGrid } from "@/components/public/pricing-grid";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { getCurrentUser } from "@/server/auth/session";
import { listPlans, getSiteSettings } from "@/server/billing/plan-service";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import { DEFAULT_SITE_SETTINGS } from "@/server/settings/default-site-settings";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const [plans, siteSettings] = await Promise.all([
    listPlans().catch(() =>
      PLAN_CATALOG.map((plan, index) => ({
        id: `fallback-${plan.key}`,
        displayOrder: index,
        isActive: true,
        ...plan,
        createdAt: new Date(),
        updatedAt: new Date()
      }))
    ),
    getSiteSettings().catch(() => DEFAULT_SITE_SETTINGS)
  ]);

  const pricingFootnote =
    typeof siteSettings.pricingFootnote === "string"
      ? siteSettings.pricingFootnote
      : DEFAULT_SITE_SETTINGS.pricingFootnote;

  return (
    <div className="min-h-screen">
      <SiteHeader isAuthenticated={Boolean(currentUser)} />
      <main className="mx-auto max-w-[1240px] space-y-8 px-4 pb-12 pt-8 sm:px-6 lg:px-8">
        <section className="hero-panel px-7 py-8">
          <p className="panel-label">Preços</p>
          <h1 className="mt-3 text-5xl font-semibold tracking-tight text-slate-950">
            Planos do LicitaCheck
          </h1>
          <p className="mt-4 max-w-3xl text-lg leading-8 text-slate-600">
            Escolha o volume operacional e o nível de suporte adequado para sua operação de
            licitações. Os dados desta página são administráveis no console interno.
          </p>
        </section>

        <PricingGrid
          plans={plans.map((plan) => ({
            key: plan.key,
            id: plan.id,
            name: plan.name,
            description: plan.description,
            priceMonthlyCents: plan.priceMonthlyCents,
            analysesPerMonth: plan.analysesPerMonth,
            aiEnabled: plan.aiEnabled,
            exportEnabled: plan.exportEnabled,
            prioritySupport: plan.prioritySupport,
            teamSeats: plan.teamSeats
          }))}
          currentPlanKey={currentUser?.subscription.plan.key ?? null}
        />

        <div className="surface-strong rounded-[28px] p-6 text-sm leading-7 text-slate-600">
          {pricingFootnote}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
