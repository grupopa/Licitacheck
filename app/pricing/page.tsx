import { PricingGrid } from "@/components/public/pricing-grid";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { getPublishedManagedPageHtml } from "@/server/admin/managed-page-service";
import { getCurrentUser } from "@/server/auth/session";
import { listPlans, getSiteSettings } from "@/server/billing/plan-service";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import {
  DEFAULT_SITE_SETTINGS,
  resolvePublicPricingFootnote
} from "@/server/settings/default-site-settings";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const [plans, siteSettings, managedPageHtml] = await Promise.all([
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
    getSiteSettings().catch(() => DEFAULT_SITE_SETTINGS),
    getPublishedManagedPageHtml("pricing").catch(() => null)
  ]);

  const pricingFootnote = resolvePublicPricingFootnote(siteSettings.pricingFootnote);
  const hasMalformedManagedMarkup =
    typeof managedPageHtml === "string" && /<(html|head|body|script)\b/i.test(managedPageHtml);
  const safeManagedPageHtml = hasMalformedManagedMarkup ? null : managedPageHtml;

  if (safeManagedPageHtml) {
    return (
      <div className="min-h-screen">
        <SiteHeader isAuthenticated={Boolean(currentUser)} />
        <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={safeManagedPageHtml} />
        </main>
        <SiteFooter />
      </div>
    );
  }
  const planGuides = [
    {
      title: "Essencial",
      profile: "Quem está estruturando a operação",
      outcome: "1 CNPJ por conta, volume inicial e custo controlado."
    },
    {
      title: "Profissional",
      profile: "Quem já participa de mais editais por mês",
      outcome: "1 CNPJ por conta com maior volume e relatórios completos."
    },
    {
      title: "Empresa",
      profile: "Quem precisa de governança e escala comercial",
      outcome: "Até 2 CNPJs por conta e suporte prioritário."
    }
  ] as const;

  return (
    <div className="min-h-screen">
      <SiteHeader isAuthenticated={Boolean(currentUser)} />
      <main className="mx-auto max-w-[1240px] space-y-8 px-4 pb-12 pt-8 sm:px-6 lg:px-8">
        <section className="hero-panel px-5 py-7 sm:px-7 sm:py-8">
          <p className="panel-label">Preços</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Planos do LicitaCheck
          </h1>
          <p className="mt-4 max-w-3xl text-lg leading-8 text-muted-foreground">
            Comece no teste grátis de 7 dias, valide valor real na sua rotina e depois escolha o
            plano ideal para o seu momento operacional.
          </p>
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          {planGuides.map((guide) => (
            <article key={guide.title} className="surface-strong rounded-[24px] p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                {guide.title}
              </p>
              <p className="mt-3 text-base font-semibold text-card-foreground">{guide.profile}</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{guide.outcome}</p>
            </article>
          ))}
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

        <div className="surface-strong rounded-[28px] p-6 text-sm leading-7 text-muted-foreground">
          {pricingFootnote}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
