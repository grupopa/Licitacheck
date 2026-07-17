import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";

import { EnterpriseHeader } from "@/components/public/enterprise-header";
import { EnterpriseFooter } from "@/components/public/enterprise-footer";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  FileText,
  Ban,
  Clock,
  Target,
  BarChart3,
  Search,
  ClipboardList,
  Bot,
  TrendingUp,
  CalendarDays,
  FileEdit,
  Eye,
  PieChart,
  Shield,
  Zap,
  Users,
  BarChart,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Globe,
  Lock,
  Headphones,
  ChevronRight,
  Play,
  Star,
  ArrowUpRight,
  Rocket,
  Brain,
  Layers,
  MousePointerClick,
} from "lucide-react";
import {
  publicCompanyName,
  publicWhatsappDisplay,
  publicWhatsappUrl,
} from "@/lib/public-contact";
import { getPublishedManagedPageHtml } from "@/server/admin/managed-page-service";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import { prisma } from "@/server/db";
import {
  getLandingFeaturedOpportunity,
  type LandingFeaturedOpportunity,
} from "@/server/landing/featured-opportunity";
import {
  DEFAULT_SITE_SETTINGS,
  resolvePublicPricingFootnote,
} from "@/server/settings/default-site-settings";
import { SITE_URL } from "@/lib/site-metadata";
import { formatCurrencyBRL } from "@/lib/format";

export const revalidate = 120;

export const metadata: Metadata = {
  title: {
    absolute: "LicitaCheck — Inteligência Avançada em Licitações Públicas",
  },
  description:
    "Plataforma de inteligência para licitações públicas. Descubra oportunidades, analise editais com IA e tome decisões estratégicas em minutos.",
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: "LicitaCheck — Inteligência Avançada em Licitações",
    description:
      "Transforme sua estratégia de licitações com IA. Análise preditiva, insights automáticos e decisões aceleradas.",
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
  { value: "2.500+", label: "Editais Analisados/mês" },
  { value: "R$ 4,2B", label: "Em Oportunidades Mapeadas" },
  { value: "92%", label: "Satisfação dos Clientes" },
  { value: "<3min", label: "Para Análise Completa" },
];

const capabilities = [
  {
    icon: Brain,
    title: "IA que Entende Licitações",
    description: "Modelos treinados especificamente para interpretar linguagem de editais, identificar cláusulas críticas e extrair requisitos com precisão jurídica.",
    highlight: "Precisão de 97% na extração de dados",
    gradient: "from-violet-500 to-purple-600",
    bgGradient: "from-violet-50 to-purple-50",
  },
  {
    icon: Zap,
    title: "Velocidade Sobre-humana",
    description: "Análise completa de editais com 100+ páginas em menos de 3 minutos. Prazos, exigências, riscos e recomendação de decisão — tudo automático.",
    highlight: "De horas para minutos",
    gradient: "from-amber-500 to-orange-600",
    bgGradient: "from-amber-50 to-orange-50",
  },
  {
    icon: Target,
    title: "Matching Inteligente",
    description: "Algoritmo proprietário que cruza seu perfil (CNAE, capacidade técnica, histórico) com cada edital publicado e calcula aderência real.",
    highlight: "Score de 0-10 com explicabilidade",
    gradient: "from-emerald-500 to-green-600",
    bgGradient: "from-emerald-50 to-green-50",
  },
  {
    icon: Shield,
    title: "Blindagem Documental",
    description: "Checklist dinâmico de habilitação por edital. Sabe exatamente quais documentos são obrigatórios e alerta sobre vencimentos antes do prazo.",
    highlight: "Zero surpresas na habilitação",
    gradient: "from-blue-500 to-cyan-600",
    bgGradient: "from-blue-50 to-cyan-50",
  },
];

const workflow = [
  {
    step: "01",
    title: "Radar Descobre",
    description: "O sistema varre +30 portais oficiais diariamente e entrega apenas editais compatíveis com seu perfil de atuação.",
    icon: Search,
    color: "blue",
  },
  {
    step: "02",
    title: "IA Analisa",
    description: "Em segundos, a análise extrai objeto, valor, prazos, exigências, riscos e gera uma recomendação clara de decisão.",
    icon: Brain,
    color: "purple",
  },
  {
    step: "03",
    title: "Você Decide",
    description: "Com todas as informações organizadas, decida com confiança: participar, pedir esclarecimento ou declinar.",
    icon: MousePointerClick,
    color: "green",
  },
  {
    step: "04",
    title: "Plataforma Acompanha",
    description: "Pipeline completo com prazos, documentos, propostas e monitoramento pós-disputa em um só lugar.",
    icon: Layers,
    color: "amber",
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
const primaryCtaLabel = "Começar Teste Grátis";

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
      <div className="min-h-screen bg-neutral-50 text-neutral-500">
        <EnterpriseHeader />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={managedPageHtml} />
        </main>
        <EnterpriseFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-neutral-900 overflow-x-hidden">
      <EnterpriseHeader />

      <main>
        {/* ═══════════════════════════════════════════════════════════════════
            HERO — Full-bleed gradient com floating elements e glassmorphism
        ═══════════════════════════════════════════════════════════════════ */}
        <section className="relative min-h-[90vh] flex items-center overflow-hidden bg-[radial-gradient(ellipse_at_top,_#1e3a8a_0%,_#0f172a_60%)] px-4 pt-20 pb-32 sm:px-6 lg:px-8">
          {/* Animated orbs */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            <div className="absolute top-20 left-[10%] w-72 h-72 bg-blue-500/20 rounded-full blur-[100px] animate-pulse"></div>
            <div className="absolute bottom-20 right-[10%] w-96 h-96 bg-purple-500/15 rounded-full blur-[120px] animate-pulse [animation-delay:1s]"></div>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[150px] animate-pulse [animation-delay:2s]"></div>
          </div>

          {/* Dot grid pattern */}
          <div className="absolute inset-0 opacity-[0.03]" aria-hidden="true">
            <div className="h-full w-full bg-[radial-gradient(circle,_white_1px,_transparent_1px)] bg-[size:32px_32px]"></div>
          </div>

          <div className="relative mx-auto max-w-7xl w-full">
            <div className="grid lg:grid-cols-2 gap-16 items-center">
              {/* Left — Copy */}
              <div className="text-center lg:text-left">

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.1] tracking-tight text-white">
                  Pare de perder licitações.{" "}
                  <span className="bg-gradient-to-r from-cyan-400 via-blue-400 to-purple-400 bg-clip-text text-transparent">
                    Comece a ganhar.
                  </span>
                </h1>

                <p className="mt-6 text-lg sm:text-xl text-blue-200/90 max-w-xl mx-auto lg:mx-0">
                  IA que descobre oportunidades, analisa editais em minutos e mostra exatamente onde sua empresa tem mais chance de vencer.
                </p>

                {/* CTA row */}
                <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center lg:justify-start">
                  <Button
                    asChild
                    size="lg"
                    className="h-14 px-8 text-base font-semibold bg-white text-blue-700 hover:bg-blue-50 shadow-[0_0_40px_rgba(59,130,246,0.3)] hover:shadow-[0_0_60px_rgba(59,130,246,0.4)] transition-all duration-300 rounded-full group"
                  >
                    <Link href={primaryCtaHref}>
                      {primaryCtaLabel}
                      <ArrowRight className="ml-2 h-5 w-5 transition-transform group-hover:translate-x-1" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="ghost"
                    className="h-14 px-8 text-base text-white border border-white/20 hover:bg-white/10 rounded-full group"
                  >
                    <Link href="#demo">
                      <Play className="mr-2 h-4 w-4 fill-current" />
                      Ver em ação
                    </Link>
                  </Button>
                </div>

                {/* Trust badges inline */}
                <div className="mt-8 flex flex-wrap gap-6 justify-center lg:justify-start text-sm text-blue-300/80">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" /> 7 dias grátis
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Sem cartão
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Cancele quando quiser
                  </span>
                </div>
              </div>

              {/* Right — Floating dashboard mockup */}
              <div className="hidden lg:block relative">
                <div className="relative">
                  {/* Glow behind card */}
                  <div className="absolute inset-0 bg-gradient-to-r from-blue-500/20 to-purple-500/20 rounded-3xl blur-2xl scale-105"></div>

                  {/* Main card */}
                  <div className="relative bg-white/[0.03] backdrop-blur-xl border border-white/10 rounded-3xl p-6 shadow-2xl">
                    {/* Top bar */}
                    <div className="flex items-center gap-2 mb-6">
                      <div className="w-3 h-3 rounded-full bg-red-400"></div>
                      <div className="w-3 h-3 rounded-full bg-amber-400"></div>
                      <div className="w-3 h-3 rounded-full bg-green-400"></div>
                      <span className="ml-3 text-xs text-white/50 font-mono">licitacheck.com.br/radar</span>
                    </div>

                    {/* Opportunity cards */}
                    <div className="space-y-3">
                      <div className="bg-white/[0.06] border border-white/10 rounded-xl p-4 hover:bg-white/[0.08] transition-colors">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded-full">PARTICIPAR</span>
                          <span className="text-xs text-white/50">Score 9.2</span>
                        </div>
                        <p className="text-sm font-medium text-white mb-1">Pregão Eletrônico — Equipamentos de TI</p>
                        <div className="flex items-center gap-4 text-xs text-white/60">
                          <span>R$ 148.000,00</span>
                          <span>Prazo: 5 dias</span>
                          <span className="text-amber-400">⚡ Alta aderência</span>
                        </div>
                      </div>

                      <div className="bg-white/[0.06] border border-white/10 rounded-xl p-4">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full">ANALISAR</span>
                          <span className="text-xs text-white/50">Score 7.5</span>
                        </div>
                        <p className="text-sm font-medium text-white mb-1">Concorrência — Serviços de Consultoria</p>
                        <div className="flex items-center gap-4 text-xs text-white/60">
                          <span>R$ 520.000,00</span>
                          <span>Prazo: 12 dias</span>
                          <span>Média aderência</span>
                        </div>
                      </div>

                      <div className="bg-white/[0.06] border border-white/10 rounded-xl p-4">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded-full">PARTICIPAR</span>
                          <span className="text-xs text-white/50">Score 8.8</span>
                        </div>
                        <p className="text-sm font-medium text-white mb-1">Pregão — Licenças de Software</p>
                        <div className="flex items-center gap-4 text-xs text-white/60">
                          <span>R$ 89.000,00</span>
                          <span>Prazo: 8 dias</span>
                          <span className="text-amber-400">⚡ Alta aderência</span>
                        </div>
                      </div>
                    </div>

                    {/* Bottom stats */}
                    <div className="mt-4 grid grid-cols-3 gap-3">
                      <div className="bg-white/[0.05] rounded-lg p-3 text-center">
                        <p className="text-lg font-bold text-white">12</p>
                        <p className="text-[10px] text-white/50">Novas hoje</p>
                      </div>
                      <div className="bg-white/[0.05] rounded-lg p-3 text-center">
                        <p className="text-lg font-bold text-emerald-400">92%</p>
                        <p className="text-[10px] text-white/50">Precisão IA</p>
                      </div>
                      <div className="bg-white/[0.05] rounded-lg p-3 text-center">
                        <p className="text-lg font-bold text-amber-400">3</p>
                        <p className="text-[10px] text-white/50">Prazos urgentes</p>
                      </div>
                    </div>
                  </div>

                  {/* Floating notification */}
                  <div className="absolute -top-4 -right-4 bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl p-4 shadow-xl animate-bounce [animation-duration:3s]">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-emerald-500/20 rounded-full flex items-center justify-center">
                        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-white">Nova oportunidade!</p>
                        <p className="text-[10px] text-white/60">Score 9.2 • R$ 148K</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Metrics bar */}
            <div className="mt-20 grid grid-cols-2 lg:grid-cols-4 gap-4">
              {metrics.map((m) => (
                <div key={m.label} className="bg-white/[0.04] backdrop-blur-sm border border-white/10 rounded-2xl p-6 text-center">
                  <p className="text-2xl sm:text-3xl font-extrabold text-white">{m.value}</p>
                  <p className="text-xs sm:text-sm text-blue-300/70 mt-1">{m.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            CAPABILITIES — Cards com gradients e highlights
        ═══════════════════════════════════════════════════════════════════ */}
        <section id="demo" className="px-4 py-24 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <Badge variant="outline" className="mb-4 text-blue-600 border-blue-200 bg-blue-50">
                Tecnologia de Ponta
              </Badge>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-neutral-900">
                Quatro motores. Uma plataforma.
              </h2>
              <p className="mt-4 text-lg text-neutral-600 max-w-2xl mx-auto">
                Cada módulo resolve um problema específico do ciclo de licitações. Juntos, transformam horas de trabalho em minutos.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {capabilities.map((cap) => (
                <div
                  key={cap.title}
                  className="group relative rounded-3xl border border-neutral-200 bg-white p-8 hover:shadow-2xl hover:-translate-y-1 transition-all duration-300"
                >
                  {/* Gradient top accent */}
                  <div className={`absolute top-0 left-6 right-6 h-1 rounded-b-full bg-gradient-to-r ${cap.gradient}`}></div>

                  <div className={`mt-4 mb-6 w-14 h-14 rounded-2xl bg-gradient-to-br ${cap.bgGradient} flex items-center justify-center`}>
                    <cap.icon className={`h-7 w-7 bg-gradient-to-br ${cap.gradient} bg-clip-text`} style={{ color: 'transparent', WebkitTextFillColor: 'transparent', WebkitBackgroundClip: 'text' } as any} />
                  </div>
                  <h3 className="text-xl font-bold text-neutral-900 mb-3">{cap.title}</h3>
                  <p className="text-sm text-neutral-600 leading-relaxed mb-4">{cap.description}</p>
                  <p className={`text-sm font-semibold bg-gradient-to-r ${cap.gradient} bg-clip-text text-transparent`}>
                    {cap.highlight}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            WORKFLOW — Timeline visual com steps
        ═══════════════════════════════════════════════════════════════════ */}
        <section id="funcionalidades" className="px-4 py-24 sm:px-6 lg:px-8 bg-neutral-50">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <Badge variant="outline" className="mb-4 text-blue-600 border-blue-200 bg-blue-50">
                Como Funciona
              </Badge>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-neutral-900">
                Da publicação à decisão em 4 passos.
              </h2>
              <p className="mt-4 text-lg text-neutral-600 max-w-2xl mx-auto">
                O LicitaCheck automatiza o trabalho pesado para que seu time foque apenas no que exige inteligência humana: decidir e executar.
              </p>
            </div>

            <div className="relative">
              {/* Connecting line */}
              <div className="hidden lg:block absolute top-1/2 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-200 via-purple-200 to-amber-200 -translate-y-1/2"></div>

              <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
                {workflow.map((item) => {
                  const colorMap: Record<string, string> = {
                    blue: "from-blue-500 to-blue-600",
                    purple: "from-purple-500 to-purple-600",
                    green: "from-emerald-500 to-emerald-600",
                    amber: "from-amber-500 to-amber-600",
                  };
                  const bgMap: Record<string, string> = {
                    blue: "bg-blue-50 border-blue-200",
                    purple: "bg-purple-50 border-purple-200",
                    green: "bg-emerald-50 border-emerald-200",
                    amber: "bg-amber-50 border-amber-200",
                  };

                  return (
                    <div key={item.step} className="relative group">
                      <div className={`rounded-3xl border p-8 bg-white hover:shadow-xl transition-all duration-300 hover:-translate-y-1`}>
                        {/* Step number */}
                        <div className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${colorMap[item.color]} flex items-center justify-center mb-6 shadow-lg`}>
                          <span className="text-white font-bold text-lg">{item.step}</span>
                        </div>

                        <h3 className="text-xl font-bold text-neutral-900 mb-3">{item.title}</h3>
                        <p className="text-sm text-neutral-600 leading-relaxed">{item.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            LIVE DEMO — Mockup interativo do dashboard
        ═══════════════════════════════════════════════════════════════════ */}
        <section className="px-4 py-24 sm:px-6 lg:px-8 bg-white">
          <div className="mx-auto max-w-7xl">
            <div className="grid lg:grid-cols-2 gap-16 items-center">
              {/* Left — Text */}
              <div>
                <Badge variant="outline" className="mb-4 text-blue-600 border-blue-200 bg-blue-50">
                  Análise Real
                </Badge>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-neutral-900 mb-6">
                  Veja o que a IA entrega em cada edital.
                </h2>
                <p className="text-lg text-neutral-600 mb-8">
                  Em vez de ler 80 páginas, você recebe um resumo executivo com decisão, riscos, prazos e próximos passos — tudo em uma tela.
                </p>

                <div className="space-y-4">
                  {[
                    { label: "Objeto e valor estimado", desc: "Extração automática do que está sendo licitado" },
                    { label: "Riscos e alertas", desc: "Cláusulas restritivas e pontos de atenção destacados" },
                    { label: "Checklist de habilitação", desc: "Documentos obrigatórios mapeados com prazo de validade" },
                    { label: "Recomendação de decisão", desc: "Participar, analisar com cuidado ou declinar" },
                  ].map((item) => (
                    <div key={item.label} className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
                      </div>
                      <div>
                        <p className="font-semibold text-neutral-900">{item.label}</p>
                        <p className="text-sm text-neutral-500">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-10">
                  <Button
                    asChild
                    className="h-12 px-6 rounded-full bg-blue-600 hover:bg-blue-700 text-white group"
                  >
                    <Link href={primaryCtaHref}>
                      Testar com editais reais
                      <ArrowRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform" />
                    </Link>
                  </Button>
                </div>
              </div>

              {/* Right — Analysis card mockup */}
              <div className="relative">
                <div className="absolute inset-0 bg-gradient-to-br from-blue-100 to-purple-100 rounded-3xl blur-2xl opacity-40 scale-105"></div>
                <div className="relative bg-white border border-neutral-200 rounded-3xl p-8 shadow-xl">
                  {/* Header */}
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-xl flex items-center justify-center">
                        <Bot className="h-5 w-5 text-white" />
                      </div>
                      <div>
                        <p className="font-semibold text-neutral-900">Análise Completa</p>
                        <p className="text-xs text-neutral-500">Processada em 2min 14s</p>
                      </div>
                    </div>
                    <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">PARTICIPAR</Badge>
                  </div>

                  {/* Content */}
                  <div className="space-y-4">
                    <div className="bg-neutral-50 rounded-xl p-4">
                      <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-1">Objeto</p>
                      <p className="text-sm text-neutral-900">Aquisição de equipamentos de TI para modernização do parque tecnológico</p>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="bg-blue-50 rounded-xl p-3 text-center">
                        <p className="text-xs text-blue-600 mb-1">Valor</p>
                        <p className="font-bold text-blue-900 text-sm">R$ 148K</p>
                      </div>
                      <div className="bg-amber-50 rounded-xl p-3 text-center">
                        <p className="text-xs text-amber-600 mb-1">Prazo</p>
                        <p className="font-bold text-amber-900 text-sm">5 dias</p>
                      </div>
                      <div className="bg-emerald-50 rounded-xl p-3 text-center">
                        <p className="text-xs text-emerald-600 mb-1">Score</p>
                        <p className="font-bold text-emerald-900 text-sm">9.2/10</p>
                      </div>
                    </div>

                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                      <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider mb-2">⚠️ Riscos Identificados</p>
                      <ul className="space-y-1.5">
                        <li className="text-xs text-amber-800 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-amber-500 rounded-full"></span>
                          Atestado técnico com quantitativo específico
                        </li>
                        <li className="text-xs text-amber-800 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-amber-500 rounded-full"></span>
                          Prazo de entrega curto: 15 dias corridos
                        </li>
                      </ul>
                    </div>

                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                      <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider mb-2">✓ Pontos Fortes</p>
                      <ul className="space-y-1.5">
                        <li className="text-xs text-emerald-800 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                          Objeto 100% compatível com CNAE
                        </li>
                        <li className="text-xs text-emerald-800 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                          Órgão com histórico de pagamento em dia
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            TESTIMONIALS — Cards com glassmorphism e métricas
        ═══════════════════════════════════════════════════════════════════ */}
        <section id="depoimentos" className="px-4 py-24 sm:px-6 lg:px-8 bg-gradient-to-b from-neutral-50 to-white">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <Badge variant="outline" className="mb-4 text-blue-600 border-blue-200 bg-blue-50">
                Resultados Reais
              </Badge>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-neutral-900">
                Quem usa, ganha mais.
              </h2>
              <p className="mt-4 text-lg text-neutral-600 max-w-2xl mx-auto">
                Empresas que adotaram o LicitaCheck viram resultados mensuráveis nos primeiros 30 dias.
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-3">
              {testimonials.map((t) => (
                <div
                  key={t.name}
                  className="group relative bg-white rounded-3xl border border-neutral-200 p-8 hover:shadow-2xl hover:-translate-y-1 transition-all duration-300"
                >
                  {/* Metric badge */}
                  <div className="mb-6">
                    <span className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-green-500 text-white px-4 py-1.5 rounded-full text-sm font-semibold shadow-lg shadow-emerald-500/20">
                      <TrendingUp className="h-3.5 w-3.5" />
                      {t.metric}
                    </span>
                  </div>

                  {/* Stars */}
                  <div className="flex items-center gap-0.5 mb-4">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="h-4 w-4 fill-amber-400 text-amber-400" />
                    ))}
                  </div>

                  {/* Quote */}
                  <p className="text-neutral-700 leading-relaxed mb-8 text-[15px]">
                    &ldquo;{t.content}&rdquo;
                  </p>

                  {/* Author */}
                  <div className="flex items-center gap-4 pt-6 border-t border-neutral-100">
                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center text-white font-bold text-sm">
                      {t.avatar}
                    </div>
                    <div>
                      <p className="font-bold text-neutral-900">{t.name}</p>
                      <p className="text-sm text-neutral-500">{t.role} • {t.company}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            PRICING — Cards com destaque pro plan
        ═══════════════════════════════════════════════════════════════════ */}
        <section id="precos" className="px-4 py-24 sm:px-6 lg:px-8 bg-white">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <Badge variant="outline" className="mb-4 text-blue-600 border-blue-200 bg-blue-50">
                Planos & Preços
              </Badge>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-neutral-900">
                Invista menos do que custa perder uma licitação.
              </h2>
              <p className="mt-4 text-lg text-neutral-600 max-w-2xl mx-auto">
                Comece grátis. Escale conforme sua demanda cresce.
              </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-4">
              {plans.map((plan) => {
                const isPro = plan.key === "PRO";
                const isFree = plan.key === "FREE_TRIAL";
                const isEnterprise = plan.key === "ENTERPRISE";

                return (
                  <div
                    key={plan.id}
                    className={cn(
                      "relative rounded-3xl border p-8 transition-all duration-300 hover:-translate-y-1",
                      isPro
                        ? "border-blue-500 bg-gradient-to-b from-blue-50 to-white shadow-xl shadow-blue-500/10 scale-[1.02]"
                        : "border-neutral-200 bg-white hover:shadow-lg"
                    )}
                  >
                    {isPro && (
                      <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                        <span className="bg-gradient-to-r from-blue-600 to-cyan-500 text-white px-5 py-1.5 rounded-full text-sm font-semibold shadow-lg">
                          Mais escolhido
                        </span>
                      </div>
                    )}

                    <h3 className="text-xl font-bold text-neutral-900 mb-2">{plan.name}</h3>
                    <p className="text-sm text-neutral-500 mb-6 min-h-[40px]">{plan.description}</p>

                    <div className="mb-6">
                      <div className="flex items-baseline gap-1">
                        <span className="text-4xl font-extrabold text-neutral-900">
                          {isEnterprise ? "Custom" : isFree ? "R$ 0" : formatCurrencyBRL(plan.priceMonthlyCents)}
                        </span>
                        {!isEnterprise && !isFree && (
                          <span className="text-sm text-neutral-500">/mês</span>
                        )}
                      </div>
                      {isFree && <p className="text-sm text-neutral-500 mt-1">por 7 dias</p>}
                    </div>

                    <ul className="space-y-3 mb-8">
                      {plan.analysesPerMonth && plan.analysesPerMonth > 0 && (
                        <li className="flex items-center gap-2 text-sm text-neutral-700">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                          {plan.analysesPerMonth} análises/mês
                        </li>
                      )}
                      <li className="flex items-center gap-2 text-sm text-neutral-700">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                        Radar de oportunidades
                      </li>
                      {plan.aiEnabled && (
                        <li className="flex items-center gap-2 text-sm text-neutral-700">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                          Análise com IA
                        </li>
                      )}
                      {plan.teamSeats && plan.teamSeats > 1 && (
                        <li className="flex items-center gap-2 text-sm text-neutral-700">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                          {plan.teamSeats} usuários
                        </li>
                      )}
                    </ul>

                    <Button
                      asChild
                      className={cn(
                        "w-full h-12 rounded-full font-semibold transition-all",
                        isPro
                          ? "bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-700 hover:to-cyan-600 text-white shadow-lg shadow-blue-500/20"
                          : isFree
                          ? "bg-neutral-900 hover:bg-neutral-800 text-white"
                          : "border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-900"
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
              <p className="mt-8 text-center text-sm text-neutral-500">{pricingFootnote}</p>
            )}
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            SECURITY — Trust badges
        ═══════════════════════════════════════════════════════════════════ */}
        <section id="seguranca" className="px-4 py-24 sm:px-6 lg:px-8 bg-neutral-50">
          <div className="mx-auto max-w-6xl">
            <div className="text-center mb-16">
              <Badge variant="outline" className="mb-4 text-blue-600 border-blue-200 bg-blue-50">
                Segurança & Conformidade
              </Badge>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-neutral-900">
                Seus dados protegidos com rigor.
              </h2>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { icon: Lock, title: "LGPD Compliant", desc: "Dados tratados conforme a legislação brasileira" },
                { icon: Shield, title: "Criptografia", desc: "Comunicação e armazenamento criptografados" },
                { icon: Globe, title: "Servidores no Brasil", desc: "Infraestrutura em São Paulo (GRU)" },
                { icon: Headphones, title: "Suporte Humano", desc: "Time dedicado via WhatsApp e email" },
              ].map((item) => (
                <div key={item.title} className="bg-white rounded-2xl border border-neutral-200 p-6 text-center hover:shadow-lg transition-shadow">
                  <div className="w-14 h-14 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <item.icon className="h-7 w-7 text-blue-600" />
                  </div>
                  <h3 className="font-bold text-neutral-900 mb-1">{item.title}</h3>
                  <p className="text-sm text-neutral-500">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            FAQ — Accordion style
        ═══════════════════════════════════════════════════════════════════ */}
        <section className="px-4 py-24 sm:px-6 lg:px-8 bg-white">
          <div className="mx-auto max-w-3xl">
            <div className="text-center mb-16">
              <Badge variant="outline" className="mb-4 text-blue-600 border-blue-200 bg-blue-50">
                Perguntas Frequentes
              </Badge>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-neutral-900">
                Tudo que você precisa saber.
              </h2>
            </div>

            <div className="space-y-4">
              {faqs.map((faq) => (
                <details
                  key={faq.q}
                  className="group bg-neutral-50 border border-neutral-200 rounded-2xl overflow-hidden hover:shadow-md transition-shadow"
                >
                  <summary className="flex items-center justify-between p-6 cursor-pointer list-none font-semibold text-neutral-900 select-none">
                    <span>{faq.q}</span>
                    <ChevronRight className="h-5 w-5 text-neutral-400 transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="px-6 pb-6 text-neutral-600 leading-relaxed">
                    {faq.a}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            FINAL CTA — Bold gradient section
        ═══════════════════════════════════════════════════════════════════ */}
        <section className="relative px-4 py-32 sm:px-6 lg:px-8 overflow-hidden bg-[radial-gradient(ellipse_at_bottom,_#1e3a8a_0%,_#0f172a_70%)]">
          {/* Background effects */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-blue-500/10 rounded-full blur-[120px]"></div>
            <div className="absolute top-0 right-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-[120px]"></div>
          </div>

          <div className="relative mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/10 rounded-full px-5 py-2 mb-8">
              <Rocket className="h-4 w-4 text-amber-400" />
              <span className="text-sm font-semibold text-blue-200">Comece em menos de 5 minutos</span>
            </div>

            <h2 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white leading-tight">
              Sua próxima licitação pode ser{" "}
              <span className="bg-gradient-to-r from-cyan-400 to-blue-400 bg-clip-text text-transparent">
                a que muda tudo.
              </span>
            </h2>

            <p className="mt-6 text-lg sm:text-xl text-blue-200/80 max-w-2xl mx-auto">
              Enquanto sua equipe lê editais manualmente, seus concorrentes já estão usando IA. O momento de agir é agora.
            </p>

            <div className="mt-12 flex flex-col sm:flex-row gap-4 justify-center">
              <Button
                asChild
                size="lg"
                className="h-14 px-10 text-base font-semibold bg-white text-blue-700 hover:bg-blue-50 shadow-[0_0_40px_rgba(59,130,246,0.3)] hover:shadow-[0_0_60px_rgba(59,130,246,0.4)] transition-all duration-300 rounded-full group"
              >
                <Link href={primaryCtaHref}>
                  {primaryCtaLabel}
                  <ArrowRight className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="h-14 px-10 text-base text-white border border-white/20 hover:bg-white/10 rounded-full"
              >
                <a href={publicWhatsappUrl} target="_blank" rel="noreferrer">
                  Falar com especialista
                </a>
              </Button>
            </div>

            <div className="mt-10 flex flex-wrap gap-8 justify-center text-sm text-blue-300/70">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> 7 dias grátis
              </span>
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Sem cartão de crédito
              </span>
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Setup em 5 min
              </span>
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Cancele quando quiser
              </span>
            </div>

            <p className="mt-12 text-sm text-blue-400/50">
              {publicCompanyName}
            </p>
          </div>
        </section>
      </main>

      <EnterpriseFooter />
    </div>
  );
}
