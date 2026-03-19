import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  FileCheck2,
  Gavel,
  Layers3,
  LineChart,
  SearchCheck,
  ShieldAlert
} from "lucide-react";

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

      <main className="pb-14">
        <section className="mx-auto grid max-w-[1240px] gap-8 px-4 pb-10 pt-6 sm:px-6 lg:grid-cols-[1.08fr_0.92fr] lg:px-8 lg:pb-16 lg:pt-10">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-white/88 px-4 py-2 text-sm text-slate-700 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.42)]">
              <BadgeCheck className="h-4 w-4 text-success" />
              Plataforma para diligencia de competidor e leitura de entrada em edital
            </div>

            <div className="space-y-5">
              <h1 className="max-w-4xl font-display text-5xl font-semibold leading-[1.02] tracking-tight text-slate-950 sm:text-6xl">
                {heroTitle}
              </h1>
              <p className="max-w-3xl text-lg leading-8 text-slate-600">{heroSubtitle}</p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" className="gap-2">
                <Link href={currentUser ? "/dashboard" : "/register"}>
                  {currentUser ? "Abrir painel" : "Criar conta"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/pricing">Ver precos</Link>
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {marketingHighlights.map((highlight) => (
                <div
                  key={highlight}
                  className="rounded-[24px] border border-border/80 bg-white/88 px-4 py-4 text-sm leading-6 text-slate-700 shadow-[0_18px_50px_-40px_rgba(15,23,42,0.35)]"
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
                  Dois motores em uma operacao
                </p>
                <CardTitle className="mt-2 text-white">
                  Decidir se vale entrar e revisar quem venceu
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <FeatureTile
                  icon={SearchCheck}
                  title="Diligencia do competidor"
                  description="PNCP, CEIS/CNEP, TCU, checklist documental e matriz de conformidade."
                />
                <FeatureTile
                  icon={BriefcaseBusiness}
                  title="Leitura de oportunidade"
                  description="Upload de edital e termo com leitura automatica de objeto, itens, lotes, habilitacao e sinais de esclarecimento."
                />
                <FeatureTile
                  icon={LineChart}
                  title="Mercado real por PNCP"
                  description="Comparacao por familia equivalente, atas, homologacoes e leitura de concorrencia."
                />
              </CardContent>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2">
              <MiniMetric value="PNCP" label="Historico oficial, atas e homologacoes" />
              <MiniMetric value="CNPJ" label="Diligencia do concorrente e fontes publicas" />
              <MiniMetric value="Edital" label="Checklist, habilitacao e impugnacao assistida" />
              <MiniMetric value="PDF" label="Relatorio executivo para decisao interna" />
            </div>
          </div>
        </section>

        <section id="produto" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-3xl">
            <p className="panel-label">Produto</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Uma plataforma para duas decisoes criticas da operacao de licitacoes
            </h2>
            <p className="mt-3 text-sm leading-7 text-slate-600">
              O LicitaCheck organiza o que a equipe comercial, documental e juridica precisa ver
              cedo: se vale entrar no certame e se ha fragilidade relevante no vencedor.
            </p>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <TrackCard
              eyebrow="Trilha 01"
              icon={Building2}
              title="Analise do competidor vencedor"
              description="Consulte o CNPJ, leia restricoes publicas, classifique documentos, compare habilitacao e gere um relatorio prudente para revisao interna ou recurso."
              bullets={[
                "Consulta por CNPJ com fontes oficiais e assistidas",
                "Checklist do edital e conformidade documental",
                "Red flags, vencimentos e pontos de revisao manual"
              ]}
            />
            <TrackCard
              eyebrow="Trilha 02"
              icon={Layers3}
              title="Analise da oportunidade para participar"
              description="Suba edital e termo de referencia para estruturar objeto, itens, historico de mercado, sinais de esclarecimento e status executivo de entrada."
              bullets={[
                "Itens e lotes com leitura comercial",
                "Comparacao por familias equivalentes no PNCP",
                "Status executivo: priorizar, entrar com cautela ou nao priorizar"
              ]}
            />
          </div>
        </section>

        <section id="modulos" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-3xl">
            <p className="panel-label">Modulo de oportunidade</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              O que a leitura de edital entrega para o time comercial
            </h2>
          </div>

          <div className="grid gap-5 xl:grid-cols-4">
            <ValueCard
              icon={FileCheck2}
              title="Objeto, itens e lotes"
              description="Upload-first para extrair escopo, quantitativos e unidades logo na entrada, sem formulario longo."
            />
            <ValueCard
              icon={LineChart}
              title="Preco e concorrencia"
              description="Historico real por familias equivalentes no PNCP, com atas e homologacoes para ancorar faixa comercial."
            />
            <ValueCard
              icon={Gavel}
              title="Esclarecimento e impugnacao"
              description="Sinais que merecem pergunta formal, revisao juridica ou questionamento antes de investir energia na disputa."
            />
            <ValueCard
              icon={ShieldAlert}
              title="Habilitacao e risco"
              description="Documentos exigidos, atestado tecnico, gargalos documentais e status executivo para decidir entrada no certame."
            />
          </div>
        </section>

        <section id="fluxo" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-2xl">
            <p className="panel-label">Como funciona</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Do edital ao relatorio em quatro etapas
            </h2>
          </div>
          <div className="grid gap-5 lg:grid-cols-4">
            <StepCard
              step="01"
              title="Envie o edital"
              description="Comece subindo edital e termo. O sistema tenta preencher caso, orgao, edital e sessao automaticamente."
            />
            <StepCard
              step="02"
              title="Revise a leitura"
              description="Confira itens, lotes, habilitacao, historico de mercado e pontos de esclarecimento sem preencher formulario longo."
            />
            <StepCard
              step="03"
              title="Ajuste se precisar"
              description="Se algum dado vier incompleto, refine manualmente campos, familias de item e evidencias documentais."
            />
            <StepCard
              step="04"
              title="Decida e compartilhe"
              description="Use o status executivo e o relatorio para decidir entrada, revisar vencedor ou orientar o proximo passo interno."
            />
          </div>
        </section>

        <section id="precos" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="panel-label">Precos</p>
              <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
                Planos para operacao enxuta, celula comercial ou time completo
              </h2>
            </div>
            <Button asChild variant="outline">
              <Link href="/pricing">Ver pagina completa de precos</Link>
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
              question="O sistema faz afirmacao juridica definitiva?"
              answer="Nao. A linguagem foi desenhada para ser prudente: o foco e apontar possivel inconsistencia, aparente nao conformidade e itens que requerem revisao manual."
            />
            <FaqCard
              question="A leitura de oportunidade usa dado real?"
              answer="Sim. Quando ha aderencia suficiente, a plataforma consolida referencias reais recentes do PNCP, incluindo atas e homologacoes, e cai para base local apenas como fallback."
            />
            <FaqCard
              question="O relatorio serve para PDF?"
              answer="Sim. A plataforma possui pagina de relatorio estruturada para impressao e exportacao em PDF com layout mais limpo."
            />
            <FaqCard
              question="A IA substitui a analise tecnica?"
              answer="Nao. A IA local atua como camada assistiva de sintese e priorizacao, sem decidir o status juridico ou administrativo do caso."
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

function TrackCard({
  eyebrow,
  icon: Icon,
  title,
  description,
  bullets
}: {
  eyebrow: string;
  icon: typeof Building2;
  title: string;
  description: string;
  bullets: string[];
}) {
  return (
    <Card className="surface-strong">
      <CardHeader>
        <p className="panel-label">{eyebrow}</p>
        <div className="mt-3 inline-flex h-12 w-12 items-center justify-center rounded-[20px] bg-secondary/70 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <CardTitle className="mt-4">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm leading-7 text-slate-600">{description}</p>
        <div className="space-y-2">
          {bullets.map((item) => (
            <div
              key={item}
              className="rounded-[18px] border border-border/70 bg-white/85 px-4 py-3 text-sm text-slate-700"
            >
              {item}
            </div>
          ))}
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
