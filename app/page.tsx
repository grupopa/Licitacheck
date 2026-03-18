import Link from "next/link";
import { ArrowRight, BadgeCheck, Building2, FileCheck2, SearchCheck, ShieldAlert } from "lucide-react";

import { PricingGrid } from "@/components/public/pricing-grid";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth/session";
import { listPlans, getSiteSettings } from "@/server/billing/plan-service";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import { DEFAULT_SITE_SETTINGS } from "@/server/settings/default-site-settings";

export const dynamic = "force-dynamic";

function readHighlights(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [...DEFAULT_SITE_SETTINGS.marketingHighlights];
}

export default async function LandingPage() {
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

  const heroTitle =
    typeof siteSettings.marketingHeroTitle === "string"
      ? siteSettings.marketingHeroTitle
      : DEFAULT_SITE_SETTINGS.marketingHeroTitle;
  const heroSubtitle =
    typeof siteSettings.marketingHeroSubtitle === "string"
      ? siteSettings.marketingHeroSubtitle
      : DEFAULT_SITE_SETTINGS.marketingHeroSubtitle;
  const pricingFootnote =
    typeof siteSettings.pricingFootnote === "string"
      ? siteSettings.pricingFootnote
      : DEFAULT_SITE_SETTINGS.pricingFootnote;
  const marketingHighlights = readHighlights(siteSettings.marketingHighlights);

  return (
    <div className="min-h-screen">
      <SiteHeader isAuthenticated={Boolean(currentUser)} />

      <main className="pb-12">
        <section className="mx-auto grid max-w-[1240px] gap-8 px-4 pb-10 pt-6 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:pb-16 lg:pt-10">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-white/85 px-4 py-2 text-sm text-slate-700 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.42)]">
              <BadgeCheck className="h-4 w-4 text-success" />
              SaaS para diligência de competidores e auditoria documental
            </div>
            <div className="space-y-5">
              <h1 className="max-w-4xl font-display text-5xl font-semibold leading-[1.02] tracking-tight text-slate-950 sm:text-6xl">
                {heroTitle}
              </h1>
              <p className="max-w-3xl text-lg leading-8 text-slate-600">
                {heroSubtitle}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" className="gap-2">
                <Link href={currentUser ? "/dashboard" : "/register"}>
                  {currentUser ? "Abrir painel" : "Criar conta"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/pricing">Ver preços</Link>
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {marketingHighlights.map((highlight) => (
                <div
                  key={highlight}
                  className="rounded-[24px] border border-border/80 bg-white/85 px-4 py-4 text-sm leading-6 text-slate-700 shadow-[0_18px_50px_-40px_rgba(15,23,42,0.35)]"
                >
                  {highlight}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 self-start">
            <Card className="overflow-hidden bg-slate-950 text-white shadow-[0_32px_90px_-50px_rgba(15,23,42,0.85)]">
              <CardHeader>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
                  O que a plataforma entrega
                </p>
                <CardTitle className="mt-2 text-white">Leitura operacional em um único fluxo</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <FeatureTile
                  icon={SearchCheck}
                  title="Consulta por CNPJ"
                  description="PNCP, CEIS/CNEP, TCU e fluxo assistido para diligências complementares."
                />
                <FeatureTile
                  icon={FileCheck2}
                  title="Checklist do edital"
                  description="Extração heurística em português, revisão humana e matriz de conformidade."
                />
                <FeatureTile
                  icon={ShieldAlert}
                  title="Sinais de risco"
                  description="Possível inconsistência, documento ausente, validade suspeita e revisão manual."
                />
              </CardContent>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2">
              <MiniMetric value="CNPJ" label="Verificação de competidores" />
              <MiniMetric value="PDF" label="Uploads, OCR e relatório" />
              <MiniMetric value="Edital" label="Extração determinística" />
              <MiniMetric value="Recurso" label="Apoio à revisão administrativa" />
            </div>
          </div>
        </section>

        <section id="produto" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-3xl">
            <p className="panel-label">Produto</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Feito para empresas que disputam licitações e precisam reagir rápido
            </h2>
          </div>
          <div className="grid gap-5 xl:grid-cols-3">
            <ValueCard
              icon={Building2}
              title="Verificação de competidor"
              description="Consolide perfil cadastral, restrições públicas e sinais que merecem diligência complementar."
            />
            <ValueCard
              icon={FileCheck2}
              title="Auditoria de habilitação"
              description="Compare o que o edital exigiu com o que a empresa apresentou, usando regras claras e linguagem prudente."
            />
            <ValueCard
              icon={ShieldAlert}
              title="Relatório executivo"
              description="Organize achados críticos, pendências documentais e itens que podem sustentar revisão interna ou recurso."
            />
          </div>
        </section>

        <section id="fluxo" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-2xl">
            <p className="panel-label">Como funciona</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Do edital ao relatório em quatro etapas
            </h2>
          </div>
          <div className="grid gap-5 lg:grid-cols-4">
            <StepCard step="01" title="Abra o caso" description="Cadastre órgão, edital, sessão e CNPJ do competidor." />
            <StepCard step="02" title="Envie os arquivos" description="Suba edital, termo de referência, certidões, atestados e evidências." />
            <StepCard step="03" title="Revise a leitura" description="Ajuste o checklist extraído e confirme classificações documentais." />
            <StepCard step="04" title="Exporte o relatório" description="Compartilhe uma síntese limpa, com matriz de conformidade e pendências." />
          </div>
        </section>

        <section id="precos" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="panel-label">Preços</p>
              <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
                Planos preparados para operação enxuta ou escala comercial
              </h2>
            </div>
            <Button asChild variant="outline">
              <Link href="/pricing">Ver página completa de preços</Link>
            </Button>
          </div>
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
          <p className="mt-4 text-sm leading-6 text-muted-foreground">{pricingFootnote}</p>
        </section>

        <section id="faq" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid gap-5 lg:grid-cols-2">
            <FaqCard
              question="O sistema faz afirmação jurídica definitiva?"
              answer="Não. A linguagem foi desenhada para ser prudente: o foco é apontar possível inconsistência, aparente não conformidade e itens que requerem revisão manual."
            />
            <FaqCard
              question="Quais consultas já estão integradas?"
              answer="O MVP combina integrações oficiais e consultas assistidas, com arquitetura pronta para ampliar provedores e trilhas de evidência."
            />
            <FaqCard
              question="O relatório serve para PDF?"
              answer="Sim. A plataforma possui página de relatório estruturada para impressão e exportação em PDF com layout mais limpo."
            />
            <FaqCard
              question="A IA substitui a análise técnica?"
              answer="Não. A IA local atua como camada assistiva de síntese e priorização, sem decidir o status jurídico ou administrativo do caso."
            />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function FeatureTile({
  icon: Icon,
  title,
  description
}: {
  icon: typeof SearchCheck;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-[24px] border border-white/10 bg-white/5 px-4 py-4">
      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-[18px] border border-white/10 bg-white/10">
        <Icon className="h-4 w-4" />
      </div>
      <p className="font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-slate-300">{description}</p>
    </div>
  );
}

function MiniMetric({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[26px] border border-border/80 bg-white/88 px-5 py-5 shadow-[0_24px_70px_-48px_rgba(15,23,42,0.45)]">
      <p className="text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
      <p className="mt-2 text-sm leading-6 text-slate-600">{label}</p>
    </div>
  );
}

function ValueCard({
  icon: Icon,
  title,
  description
}: {
  icon: typeof Building2;
  title: string;
  description: string;
}) {
  return (
    <Card className="surface-strong">
      <CardContent className="space-y-4 p-6">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-[20px] bg-secondary/70 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xl font-semibold tracking-tight text-slate-950">{title}</p>
          <p className="mt-3 text-sm leading-7 text-slate-600">{description}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function StepCard({
  step,
  title,
  description
}: {
  step: string;
  title: string;
  description: string;
}) {
  return (
    <div className="surface-strong rounded-[28px] p-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
        {step}
      </p>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">{title}</p>
      <p className="mt-3 text-sm leading-7 text-slate-600">{description}</p>
    </div>
  );
}

function FaqCard({ question, answer }: { question: string; answer: string }) {
  return (
    <div className="surface-strong rounded-[28px] p-6">
      <p className="text-xl font-semibold text-slate-950">{question}</p>
      <p className="mt-3 text-sm leading-7 text-slate-600">{answer}</p>
    </div>
  );
}
