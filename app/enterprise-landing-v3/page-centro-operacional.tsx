import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";

import { EnterpriseHeader } from "@/components/public/enterprise-header";
import { EnterpriseFooter } from "@/components/public/enterprise-footer";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Brain,
  Search,
  Target,
  Shield,
  Zap,
  Lock,
  Globe,
  Headphones,
  ChevronRight,
  CheckCircle2,
  ArrowRight,
  Layers,
  MousePointerClick,
  Quote,
  TrendingUp,
  Radar,
  Briefcase,
  ShieldCheck,
} from "lucide-react";
import {
  publicCompanyName,
  publicWhatsappUrl,
} from "@/lib/public-contact";
import { getPublishedManagedPageHtml } from "@/server/admin/managed-page-service";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import { prisma } from "@/server/infra/database/db";
import {
  DEFAULT_SITE_SETTINGS,
  resolvePublicPricingFootnote,
} from "@/server/settings/default-site-settings";
import { SITE_URL } from "@/lib/site-metadata";
import { formatCurrencyBRL } from "@/lib/format";

export const revalidate = 120;

export const metadata: Metadata = {
  title: {
    absolute: "LicitaCheck — Centro Operacional de Licitações",
  },
  description:
    "Plataforma corporativa de inteligência em licitações públicas. Radar, análise IA, propostas, compliance e gestão em um único sistema.",
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: "LicitaCheck — Centro Operacional de Licitações",
    description:
      "Centralize sua operação de licitações: radar de oportunidades, análise com IA, gestão de propostas, compliance e API pública.",
    url: SITE_URL,
    type: "website",
  },
};

const getLandingPlans = unstable_cache(
  async () => {
    if (process.env.ALLOW_BUILD_WITHOUT_DATABASE_URL === "true") {
      return PLAN_CATALOG.map((plan, index) => ({
        id: `fallback-${plan.key}`,
        displayOrder: index,
        isActive: true,
        ...plan,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
    }
    const plans = await prisma.plan
      .findMany({ where: { isActive: true }, orderBy: { displayOrder: "asc" } })
      .catch(() => []);
    if (plans.length > 0) {
      return plans.map((plan) => {
        const catalogPlan = PLAN_CATALOG.find((item) => item.key === plan.key);
        return catalogPlan ? { ...plan, ...catalogPlan } : plan;
      });
    }
    return PLAN_CATALOG.map((plan, index) => ({
      id: `fallback-${plan.key}`,
      displayOrder: index,
      isActive: true,
      ...plan,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
  },
  ["landing-plans"],
  { revalidate: 600 }
);

const getLandingSiteSettings = unstable_cache(
  async () => {
    if (process.env.ALLOW_BUILD_WITHOUT_DATABASE_URL === "true") {
      return { pricingFootnote: DEFAULT_SITE_SETTINGS.pricingFootnote };
    }
    const pricingFootnote = await prisma.siteSetting
      .findUnique({ where: { key: "pricingFootnote" }, select: { value: true } })
      .catch(() => null);
    return { pricingFootnote: pricingFootnote?.value ?? DEFAULT_SITE_SETTINGS.pricingFootnote };
  },
  ["landing-site-settings"],
  { revalidate: 600 }
);

const getLandingManagedPageHtml = unstable_cache(
  async () => getPublishedManagedPageHtml("landing").catch(() => null),
  ["landing-managed-page-html"],
  { revalidate: 120 }
);

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const metrics = [
  { value: "47.329+", label: "Licitações Analisadas" },
  { value: "R$ 4,2B", label: "Em Oportunidades Mapeadas" },
  { value: "92%", label: "Satisfação dos Clientes" },
  { value: "<3min", label: "Para Análise Completa" },
];

const capabilities = [
  {
    icon: Radar,
    title: "Radar Inteligente",
    description: "Varre +30 portais oficiais (PNCP, ComprasNet, DOU, estaduais) e filtra editais compatíveis com seu perfil usando matching por CNAE e capacidade técnica.",
    highlight: "Economia de 15h/semana em busca manual",
  },
  {
    icon: Brain,
    title: "Análise com IA Proprietária",
    description: "Modelos treinados especificamente para linguagem de editais. Extraem objeto, valor, prazos, riscos e geram recomendação de decisão em <3min.",
    highlight: "97% de precisão na extração de dados",
  },
  {
    icon: Briefcase,
    title: "Gestão de Propostas",
    description: "Pipeline completo com kanban, kit documental com checksum, validação de vencimento e geração de propostas comerciais em PDF.",
    highlight: "Checklist documental automatizado por edital",
  },
  {
    icon: ShieldCheck,
    title: "Compliance & API",
    description: "Scoring 0-10 com explicabilidade, regras de negócio automatizadas, webhooks HMAC e API REST pública para integração com seus sistemas.",
    highlight: "10 funcionalidades exclusivas no mercado",
  },
];

const workflow = [
  {
    step: "01",
    title: "Radar Descobre",
    description: "O sistema varre +30 portais oficiais diariamente e entrega apenas editais compatíveis com seu perfil de atuação.",
    icon: Search,
  },
  {
    step: "02",
    title: "IA Analisa",
    description: "Em segundos, a análise extrai objeto, valor, prazos, exigências, riscos e gera uma recomendação clara de decisão.",
    icon: Brain,
  },
  {
    step: "03",
    title: "Você Decide",
    description: "Com todas as informações organizadas, decida com confiança: participar, pedir esclarecimento ou declinar.",
    icon: MousePointerClick,
  },
  {
    step: "04",
    title: "Plataforma Acompanha",
    description: "Pipeline completo com prazos, documentos, propostas e monitoramento pós-disputa em um só lugar.",
    icon: Layers,
  },
];

const testimonials = [
  {
    name: "Carlos Mendes",
    role: "Diretor Comercial",
    company: "Tech Solutions",
    content: "Economizamos 60% do tempo em análise de editais. Hoje participamos de mais processos com a mesma equipe e ganhamos mais.",
    metric: "+45% em contratos fechados",
    avatar: "CM",
  },
  {
    name: "Ana Paula Silva",
    role: "Gerente de Licitações",
    company: "Construtora Brasil",
    content: "O radar encontrou 3 oportunidades que nunca teríamos visto manualmente. Fechamos 2 delas — uma de R$ 1,2M.",
    metric: "R$ 1,2M em novos contratos",
    avatar: "AS",
  },
  {
    name: "Roberto Oliveira",
    role: "CEO",
    company: "Consultoria Fiscal",
    content: "Nunca mais perdemos prazo. O monitoramento nos avisa de tudo e o checklist garante que nenhum documento fica pra trás.",
    metric: "Zero prazos perdidos em 8 meses",
    avatar: "RO",
  },
];

const faqs = [
  {
    q: "O LicitaCheck participa da licitação por mim?",
    a: "Não. Ele encontra, analisa, organiza e recomenda. A participação acontece nos portais oficiais pela sua empresa.",
  },
  {
    q: "Substitui a leitura do edital?",
    a: "Reduz drasticamente. O sistema extrai as informações críticas para que você decida rápido se vale a pena ler o documento completo.",
  },
  {
    q: "De onde vêm os editais?",
    a: "Integração direta com PNCP, ComprasNet, portais estaduais (MG, BA, RS, SC, MA, PE, AM e outros), diários oficiais e plataformas terceiras. +30 fontes ativas.",
  },
  {
    q: "Funciona para qualquer segmento?",
    a: "Sim. Você configura seu perfil (CNAE, capacidade técnica, região) e o radar filtra automaticamente editais compatíveis.",
  },
  {
    q: "O teste grátis tem compromisso?",
    a: "Nenhum. 7 dias sem cartão, sem cobrança automática. Ao final, escolha um plano ou encerre sem custo.",
  },
  {
    q: "Quanto tempo leva para começar?",
    a: "Menos de 5 minutos. Cadastro, configuração do perfil e o radar já começa a trabalhar imediatamente.",
  },
];

const primaryCtaHref = "/register";
const primaryCtaLabel = "Analisar Primeira Licitação";
const salesCtaHref = "https://wa.me/5538920007215?text=Olá%2C%20quero%20falar%20com%20o%20LicitaCheck%20sobre%20planos%20corporativos.";

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function EnterpriseLandingPageV3() {
  const [plans, siteSettings, managedPageHtml] = await Promise.all([
    getLandingPlans(),
    getLandingSiteSettings(),
    getLandingManagedPageHtml(),
  ]);

  const pricingFootnote = resolvePublicPricingFootnote(siteSettings.pricingFootnote);

  if (managedPageHtml) {
    return (
      <div className="min-h-screen bg-muted text-muted-foreground">
        <EnterpriseHeader />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={managedPageHtml} />
        </main>
        <EnterpriseFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      <EnterpriseHeader />

      <main>
        {/* ── HERO ── */}
        <section className="relative bg-brand-800 px-4 pt-32 pb-24 sm:px-6 lg:px-8 overflow-hidden">
          {/* Ambiente glow — soft radial from center */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsl(221_30%_30%/0.4)_0%,transparent_70%)]" aria-hidden="true"></div>
          {/* Subtle dot pattern */}
          <div className="pointer-events-none absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.8) 0.5px, transparent 0.5px)', backgroundSize: '24px 24px' }} aria-hidden="true"></div>
          {/* Edge vignette */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,transparent_40%,hsl(221_30%_10%/0.6)_100%)]" aria-hidden="true"></div>
          <div className="relative mx-auto max-w-7xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-700/50 bg-brand-800/80 px-4 py-1.5 text-xs text-brand-300 mb-8">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              +30 portais · 47.329 licitações analisadas
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.75rem] font-bold leading-[1.05] tracking-tight text-white max-w-4xl mx-auto">
              O Centro Operacional<br />de Licitações.
            </h1>

            <p className="mt-6 text-lg text-brand-200 max-w-2xl mx-auto leading-relaxed">
              Radar de oportunidades, análise com IA, gestão de propostas, compliance e API pública em uma única plataforma corporativa.
            </p>

            <div className="mt-10 flex flex-col sm:flex-row gap-3 justify-center">
              <Button
                asChild
                size="lg"
                className="h-12 px-8 text-sm font-semibold bg-background text-brand-800 hover:bg-neutral-100 rounded-lg"
              >
                <Link href={primaryCtaHref}>
                  {primaryCtaLabel}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <a
                href={salesCtaHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-12 items-center justify-center rounded-lg border border-brand-500/50 px-8 text-sm font-medium text-brand-200 bg-brand-800/50 hover:bg-brand-700/50 hover:text-white transition-colors"
              >
                Falar com Consultor
              </a>
            </div>

            <div className="mt-10 flex flex-wrap gap-x-8 gap-y-2 justify-center text-sm text-brand-300/80">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> 7 dias grátis
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> Sem cartão
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> Setup em 5 minutos
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> Cancele quando quiser
              </span>
            </div>

            <div className="mt-16 pt-8 border-t border-brand-700/30">
              <p className="text-xs font-medium uppercase tracking-[0.15em] text-brand-400/80 mb-5">Confiado por empresas que vendem ao governo</p>
              <div className="flex flex-wrap items-center justify-center gap-x-12 gap-y-3">
                {["Construtoras", "Tecnologia", "Serviços", "Saúde", "Consultorias"].map((seg, i) => (
                  <span key={seg} className="text-sm font-medium text-brand-400/60">{i > 0 && <span className="mx-4 text-brand-600/50">|</span>}{seg}</span>
                ))}
              </div>
            </div>

            <div className="mt-16 grid grid-cols-2 lg:grid-cols-4 gap-px bg-brand-700/30 rounded-xl overflow-hidden border border-brand-700/30 shadow-xl shadow-black/20">
              {metrics.map((m) => (
                <div key={m.label} className="bg-brand-800/80 px-6 py-8">
                  <p className="text-3xl font-bold text-white tabular-nums tracking-tight">{m.value}</p>
                  <p className="text-sm text-brand-300/80 mt-1.5">{m.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── PORTAIS RASTREADOS ── */}
        <section className="border-t border-neutral-100 bg-muted px-4 py-14 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl text-center">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground mb-8">Fontes de dados monitoradas em tempo real</p>
            <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-5 text-muted-foreground">
              {[["PNCP", "Portal Nacional"], ["ComprasNet", "Governo Federal"], ["DOU", "Diário Oficial"], ["BEC-SP", "São Paulo"], ["Compras MG", "Minas Gerais"], ["BLL/BNC", "Disputas"]].map(([name, desc], i) => (
                <div key={name} className="flex items-center gap-4">
                  {i > 0 && <span className="h-8 w-px bg-neutral-200 hidden sm:block"></span>}
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-sm font-semibold text-foreground">{name}</span>
                    <span className="text-[10px] text-muted-foreground tracking-wide">{desc}</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-6 text-xs text-muted-foreground">e +25 portais estaduais e municipais integrados via API</p>
          </div>
        </section>

        {/* ── CAPABILITIES ── */}
        <section id="demo" className="px-4 py-28 sm:px-6 lg:px-8 border-t border-neutral-100 bg-background">
          <div className="mx-auto max-w-7xl">
            <div className="mb-16 max-w-2xl">
              <p className="text-sm font-medium text-muted-foreground mb-3 tracking-wide">Módulos da Plataforma</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
                Tudo que sua operação precisa em um só lugar.
              </h2>
            </div>

            <div className="divide-y divide-neutral-100">
              {capabilities.map((cap) => (
                <div key={cap.title} className="grid sm:grid-cols-[280px_1fr] gap-6 sm:gap-16 py-10 first:pt-0 last:pb-0">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">{cap.title}</h3>
                  </div>
                  <div>
                    <p className="text-[15px] text-neutral-600 leading-relaxed">{cap.description}</p>
                    <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                      <span className="h-3 w-3 rounded-full bg-neutral-900"></span>
                      {cap.highlight}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>{/* ── O QUE A IA ENTREGA ── */}
        <section className="relative bg-brand-800 px-4 py-28 sm:px-6 lg:px-8 overflow-hidden">
          <div className="pointer-events-none absolute inset-0 opacity-[0.04]" style={{ backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.6) 0.5px, transparent 0.5px)', backgroundSize: '20px 20px' }} aria-hidden="true"></div>
          <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-[radial-gradient(ellipse_at_center,hsl(221_30%_40%/0.12)_0%,transparent_70%)]" aria-hidden="true"></div>
          <div className="relative mx-auto max-w-7xl">
            <div className="mb-16 max-w-2xl">
              <p className="text-sm font-medium text-brand-400 mb-3 tracking-wide">Diferenciais competitivos</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
                Dez funcionalidades que nenhum concorrente tem.
              </h2>
              <p className="mt-4 text-base text-brand-200/90 leading-relaxed">
                Enquanto Effecti, ConLicitação e Avraa oferecem apenas busca de editais, o LicitaCheck entrega uma plataforma completa.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {[
                { feat: 'Scoring IA 0-10 com explicabilidade', icon: 'brain' },
                { feat: 'Análise de editais em <3 minutos', icon: 'zap' },
                { feat: 'Kit documental com checksum e validação', icon: 'shield' },
                { feat: 'Regras de negócio automatizadas', icon: 'settings' },
                { feat: 'Preços históricos CATMAT/CATSER', icon: 'search' },
                { feat: 'Webhooks HMAC para integração Zapier', icon: 'globe' },
                { feat: 'API REST pública documentada', icon: 'code' },
                { feat: 'Monitoramento de disputas em tempo real', icon: 'activity' },
                { feat: 'Gestão de propostas com pipeline visual', icon: 'layers' },
                { feat: 'Dashboard executivo com BI integrado', icon: 'bar-chart' },
              ].map((item) => (
                <div key={item.feat} className="rounded-xl border border-brand-700/40 bg-brand-900/40 px-5 py-4 flex items-center gap-3 backdrop-blur-sm">
                  <div className="h-6 w-6 rounded-full border border-brand-600/50 flex items-center justify-center shrink-0">
                    <svg className="h-3 w-3 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
                  </div>
                  <span className="text-sm text-brand-100">{item.feat}</span>
                </div>
              ))}
            </div>

            <div className="mt-12 text-center">
              <a href={primaryCtaHref} className="inline-flex h-11 items-center justify-center rounded-lg bg-background text-brand-800 px-6 text-sm font-medium hover:bg-neutral-100 transition-colors">
                Analisar Primeira Licitação
                <ArrowRight className="ml-2 h-4 w-4" />
              </a>
            </div>
          </div>
        </section>{/* ── DEPOIMENTOS ── */}
        <section id="depoimentos" className="px-4 py-28 sm:px-6 lg:px-8 bg-muted">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-2xl mb-16">
              <p className="text-sm font-medium text-muted-foreground mb-3 tracking-wide">Resultados comprovados</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
                Quem usa, ganha mais.
              </h2>
              <p className="mt-4 text-base text-neutral-600 leading-relaxed">
                Empresas que adotaram o LicitaCheck como centro operacional de licitações viram resultados nos primeiros 30 dias.
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              {testimonials.map((t) => {
                const initials = t.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();
                const colors = ["bg-brand-100 text-brand-700", "bg-amber-50 text-amber-700", "bg-emerald-50 text-emerald-700"];
                const colorIdx = testimonials.indexOf(t) % colors.length;
                return (
                <blockquote
                  key={t.name}
                  className="bg-background rounded-xl border border-border p-6 flex flex-col"
                >
                  <div className="flex items-start justify-between mb-4">
                    <Quote className="h-5 w-5 text-brand-300 shrink-0" />
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${t.metric.includes("R$") ? "bg-emerald-50 text-emerald-700" : t.metric.includes("Zero") ? "bg-brand-50 text-brand-700" : "bg-amber-50 text-amber-700"}`}>
                      <TrendingUp className="h-3 w-3" />
                      {t.metric}
                    </span>
                  </div>
                  <p className="text-foreground leading-relaxed text-[15px] flex-1">
                    &ldquo;{t.content}&rdquo;
                  </p>
                  <footer className="mt-5 pt-4 border-t border-neutral-100 flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${colors[colorIdx]}`}>
                      {initials}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{t.name}</p>
                      <p className="text-xs text-muted-foreground">{t.role}, {t.company}</p>
                    </div>
                  </footer>
                </blockquote>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── PREÇOS ── */}
        <section id="precos" className="px-4 py-20 sm:px-6 lg:px-8 bg-background">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-2xl mb-12">
              <p className="text-sm font-medium text-muted-foreground mb-2">Planos e preços</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
        Invista menos do que custa perder uma licitação.
              </h2>
              <p className="mt-3 text-base text-neutral-600">
                Teste grátis por 7 dias. Depois, escolha o plano ideal para sua operação.
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-4">
              {plans.map((plan) => {
                const isPro = plan.key === "PRO";
                const isFree = plan.key === "FREE_TRIAL";
                const isEnterprise = plan.key === "ENTERPRISE";

                return (
                  <div
                    key={plan.id}
                    className={cn(
                      "relative rounded-xl border p-6",
                      isPro
                        ? "border-neutral-900 bg-muted ring-1 ring-neutral-200"
                        : "border-border bg-background"
                    )}
                  >
                    {isPro && (
                      <span className="absolute -top-3 left-4 bg-neutral-900 text-white px-3 py-0.5 rounded-md text-xs font-medium">
                        Mais escolhido
                      </span>
                    )}

                    <h3 className="text-lg font-semibold text-foreground mb-1">{plan.name}</h3>
                    <p className="text-sm text-muted-foreground mb-5 min-h-[40px]">{plan.description}</p>

                    <div className="mb-5">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold text-foreground">
                          {isEnterprise ? "Custom" : isFree ? "R$ 0" : formatCurrencyBRL(plan.priceMonthlyCents)}
                        </span>
                        {!isEnterprise && !isFree && (
                          <span className="text-sm text-muted-foreground">/mês</span>
                        )}
                      </div>
                      {isFree && <p className="text-sm text-muted-foreground mt-1">por 7 dias</p>}
                    </div>

                    <ul className="space-y-2.5 mb-6">
                      {plan.analysesPerMonth && plan.analysesPerMonth > 0 && (
                        <li className="flex items-center gap-2 text-sm text-foreground">
                          <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                          {plan.analysesPerMonth} análises/mês
                        </li>
                      )}
                      <li className="flex items-center gap-2 text-sm text-foreground">
                        <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                        Radar de oportunidades
                      </li>
                      {plan.aiEnabled && (
                        <li className="flex items-center gap-2 text-sm text-foreground">
                          <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                          Análise com IA
                        </li>
                      )}
                      {plan.teamSeats && plan.teamSeats > 1 && (
                        <li className="flex items-center gap-2 text-sm text-foreground">
                          <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                          {plan.teamSeats} usuários
                        </li>
                      )}
                    </ul>

                    <Button
                      asChild
                      className={cn(
                        "w-full h-10 rounded-lg text-sm font-medium",
                        isPro
                          ? "bg-neutral-900 hover:bg-neutral-700 text-white"
                          : isFree
                          ? "bg-neutral-900 hover:bg-neutral-800 text-white"
                          : "border border-neutral-300 bg-background hover:bg-muted text-foreground"
                      )}
                    >
                      <Link href={isFree ? "/register" : `/pricing#${plan.key}`}>
                        {isFree ? "Começar grátis" : isPro ? "Escolher Pro" : "Ver detalhes"}
                      </Link>
                    </Button>
                  </div>
                );
              })}
            </div>

            {pricingFootnote && (
              <p className="mt-6 text-center text-sm text-muted-foreground">{pricingFootnote}</p>
            )}
          </div>
        </section>

        {/* ── SEGURANÇA ── */}
        <section id="seguranca" className="px-4 py-28 sm:px-6 lg:px-8 bg-muted">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-2xl mb-16">
              <p className="text-sm font-medium text-muted-foreground mb-3 tracking-wide">Segurança e Compliance</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
                Seus dados protegidos com rigor.
              </h2>
            </div>

            <div className="grid sm:grid-cols-4 gap-px bg-neutral-200 rounded-xl overflow-hidden border border-border">
              {[
                { icon: Lock, title: "LGPD", desc: "Dados tratados conforme a legislação brasileira" },
                { icon: Shield, title: "Criptografia", desc: "Comunicação e dados criptografados" },
                { icon: Globe, title: "Servidores BR", desc: "Infraestrutura em São Paulo (GRU)" },
                { icon: Headphones, title: "Suporte Direto", desc: "Time dedicado via WhatsApp e email" },
              ].map((item) => (
                <div key={item.title} className="bg-background p-7">
                  <item.icon className="h-5 w-5 text-foreground mb-4" />
                  <h3 className="text-sm font-semibold text-foreground mb-1.5">{item.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── FAQ ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-background">
          <div className="mx-auto max-w-3xl">
            <div className="mb-12">
              <p className="text-sm font-medium text-muted-foreground mb-2">FAQ</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
                Perguntas frequentes
              </h2>
            </div>

            <div className="divide-y divide-neutral-200 border-t border-border">
              {faqs.map((faq) => (
                <details
                  key={faq.q}
                  className="group py-5"
                >
                  <summary className="flex items-center justify-between cursor-pointer list-none text-[15px] font-medium text-foreground select-none">
                    <span>{faq.q}</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90 shrink-0 ml-4" />
                  </summary>
                  <p className="mt-3 text-sm text-neutral-600 leading-relaxed pr-8">
                    {faq.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA FINAL ── */}
        <section className="relative px-4 py-28 sm:px-6 lg:px-8 bg-brand-800 overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsl(221_30%_40%/0.2)_0%,transparent_70%)]" aria-hidden="true"></div>
          <div className="relative mx-auto max-w-3xl text-center">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-tight tracking-tight">
              Sua próxima licitação pode ser a que muda tudo.
            </h2>

            <p className="mt-5 text-base sm:text-lg text-brand-200/90 max-w-xl mx-auto leading-relaxed">
              Enquanto sua equipe analisa editais manualmente, seus concorrentes já estão usando o LicitaCheck. O momento de centralizar sua operação é agora.
            </p>

            <div className="mt-10 flex flex-col sm:flex-row gap-3 justify-center">
              <Button
                asChild
                size="lg"
                className="h-12 px-8 text-sm font-semibold bg-background text-brand-800 hover:bg-neutral-100 rounded-lg"
              >
                <Link href={primaryCtaHref}>
                  {primaryCtaLabel}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 px-8 text-sm text-brand-200 border-brand-500/50 hover:bg-brand-700/50 hover:text-white rounded-lg"
              >
                <a href={salesCtaHref} target="_blank" rel="noreferrer">
                  Falar com Consultor
                </a>
              </Button>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 justify-center text-sm text-brand-300/80">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> 7 dias grátis
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> Sem cartão
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> Setup em 5 min
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-brand-400/80" /> Cancele quando quiser
              </span>
            </div>

            <p className="mt-14 text-xs text-brand-400/40">
              {publicCompanyName}
            </p>
          </div>
        </section>
      </main>

      <EnterpriseFooter />
    </div>
  );
}
