import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import {
  FileText, Ban, Clock, Target, BarChart3,
  Search, ClipboardList, Bot, TrendingUp,
  Calendar, FileEdit, Eye, PieChart,
  CheckCircle2, AlertTriangle, ArrowRight,
  Zap, Shield, Building2, Info, Mail, Users
} from "lucide-react";

import { EnterpriseHeader } from "@/components/public/enterprise-header";
import { EnterpriseFooter } from "@/components/public/enterprise-footer";
import { LandingJsonLd } from "@/components/seo/json-ld";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  publicCompanyCnpj,
  publicCompanyName,
  publicContactEmail,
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
    absolute: "LicitaCheck - Encontre e analise licitações com segurança",
  },
  description:
    "O LicitaCheck ajuda empresas que vendem para o governo a descobrir oportunidades, entender editais, identificar riscos e decidir rapidamente onde vale a pena participar.",
  alternates: { canonical: SITE_URL },
  openGraph: {
    title: "LicitaCheck - Inteligência em licitações",
    description:
      "Encontre, analise e organize licitações com muito mais segurança. O LicitaCheck é o parceiro ideal para empresas que vendem para o governo.",
    url: SITE_URL,
    type: "website",
  },
};

const hasLocalDatabaseUrl = /(?:localhost|127\.0\.0\.1):5432/.test(
  process.env.DATABASE_URL ?? ""
);
const shouldUseDbForPublicPages =
  process.env.ALLOW_BUILD_WITHOUT_DATABASE_URL !== "true" &&
  !hasLocalDatabaseUrl &&
  (process.env.NODE_ENV === "production" || process.env.LC_ENABLE_DB_IN_DEV === "true");

const getLandingPlans = unstable_cache(
  async () => {
    if (!shouldUseDbForPublicPages) {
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
    if (!shouldUseDbForPublicPages) {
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
// Static data
// ---------------------------------------------------------------------------

const painPoints = [
  {
    icon: FileText,
    title: "Editais longos e confusos",
    description: "Horas de leitura antes de saber se o processo combina com a sua operação.",
    solution: "A análise extrai objeto, prazos, exigências e riscos em minutos.",
  },
  {
    icon: Ban,
    title: "Exigências escondidas",
    description: "Certidões, atestados e comprovações que aparecem tarde e derrubam a participação.",
    solution: "O sistema mapeia cada documento necessário e alerta sobre o que falta.",
  },
  {
    icon: Clock,
    title: "Prazos apertados",
    description: "Decidir rápido sobre um edital que chegou há dois dias e disputa amanhã.",
    solution: "Resumo imediato com prazos críticos organizados por ordem de urgência.",
  },
  {
    icon: Target,
    title: "Oportunidades fora do perfil",
    description: "Processos que parecem interessantes mas não combinam com o que sua empresa entrega.",
    solution: "Decisão clara: participar, analisar com cuidado ou não priorizar antes de gastar tempo.",
  },
  {
    icon: BarChart3,
    title: "Falta de controle dos processos",
    description: "Licitações espalhadas em planilha, e-mail e anotações sem uma visão centralizada.",
    solution: "Minhas Licitações organiza tudo em um pipeline com prazos e próximas ações.",
  },
];

const modules = [
  {
    icon: Search,
    label: "Radar de Oportunidades",
    description: "Encontre editais aderentes ao perfil da sua empresa e priorize o que realmente merece análise.",
  },
  {
    icon: ClipboardList,
    label: "Análise de Edital",
    description: "Objeto, prazos, valor, exigências e riscos em uma só tela.",
  },
  {
    icon: Bot,
    label: "AI LAB",
    description: "Respostas sobre o edital sem precisar ler o documento inteiro.",
  },
  {
    icon: TrendingUp,
    label: "Minhas Licitações",
    description: "Pipeline com etapas, decisões e próximas ações.",
  },
  {
    icon: Calendar,
    label: "Agenda de Prazos",
    description: "Prazos e sessões organizados por data.",
  },
  {
    icon: FileEdit,
    label: "Propostas",
    description: "Estruture e revise propostas com dados do edital.",
  },
  {
    icon: Eye,
    label: "Monitoramento",
    description: "Acompanhe mensagens, convocações e movimentações após participar.",
  },
  {
    icon: PieChart,
    label: "Análises",
    description: "Análise de desempenho e insights para melhoria contínua.",
  },
];

const steps = [
  {
    number: "01",
    title: "Encontre oportunidades",
    description:
      "Use o radar para localizar editais aderentes ao perfil da sua empresa e separar o que merece análise.",
  },
  {
    number: "02",
    title: "Analise exigências e riscos",
    description:
      "Revise prazos, habilitação, pontos críticos, margem e requisitos antes de comprometer o time.",
  },
  {
    number: "03",
    title: "Decida e acompanhe",
    description:
      "Registre a decisão comercial, organize próximas ações e mantenha o processo em Minhas Licitações.",
  },
];

const faqs = [
  {
    question: "O LicitaCheck participa da licitação por mim?",
    answer:
      "Não. Ele ajuda na busca, análise, organização e decisão. A participação continua sendo feita pela sua empresa nos portais oficiais.",
  },
  {
    question: "Ele substitui a leitura do edital?",
    answer:
      "Não substitui, mas reduz significativamente. O sistema extrai as informações mais importantes para que você decida mais rápido se vale a pena ler o documento completo.",
  },
  {
    question: "De onde vêm os editais?",
    answer:
      "O radar busca em portais oficiais de contratações públicas federais, estaduais e municipais. Novos portais são integrados conforme disponibilidade.",
  },
  {
    question: "Posso usar para qualquer segmento?",
    answer:
      "Sim. O sistema não filtra por área de atuação. Você configura seu perfil de busca e o radar localiza editais compatíveis com o que sua empresa fornece.",
  },
  {
    question: "O sistema gera proposta?",
    answer:
      "Sim. O módulo de proposta permite estruturar e revisar a proposta com os dados do edital já organizados, reduzindo retrabalho.",
  },
  {
    question: "O teste grátis tem compromisso?",
    answer:
      "Não. O período de teste não exige cartão e pode ser encerrado a qualquer momento.",
  },
  {
    question: "O que acontece depois dos 7 dias?",
    answer:
      "Você escolhe o plano que melhor se encaixa no volume de editais da sua empresa ou encerra sem custo. Não há cobrança automática.",
  },
];

const primaryCtaHref = "/register";
const primaryCtaLabel = "Começar teste grátis";

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function EnterpriseLandingPage() {
  const [plans, siteSettings, managedPageHtml, featuredOpportunity] = await Promise.all([
    getLandingPlans(),
    getLandingSiteSettings(),
    getLandingManagedPageHtml(),
    getLandingFeaturedOpportunity(),
  ]);

  const pricingFootnote = resolvePublicPricingFootnote(siteSettings.pricingFootnote);
  const hasMalformedManagedMarkup =
    typeof managedPageHtml === "string" && /<(html|head|body|script)\b/i.test(managedPageHtml);
  const safeManagedPageHtml = hasMalformedManagedMarkup ? null : managedPageHtml;

  if (safeManagedPageHtml) {
    return (
      <div className="min-h-screen bg-background text-muted-foreground">
        <EnterpriseHeader />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={safeManagedPageHtml} />
        </main>
        <EnterpriseFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-card text-neutral-900 enterprise-landing">
      <LandingJsonLd />
      <EnterpriseHeader />

      <main>
        {/* ── 1. HERO ── */}
        <section className="relative overflow-hidden bg-gradient-to-b from-white via-blue-50/50 to-blue-50 px-4 pb-16 pt-20 text-neutral-900 sm:px-6 lg:px-8 lg:pb-20 lg:pt-24">
          {/* Decorative background elements */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute -top-40 -right-40 h-80 w-80 rounded-full bg-blue-100/40 blur-3xl" />
            <div className="absolute -bottom-40 -left-40 h-80 w-80 rounded-full bg-blue-50/60 blur-3xl" />
          </div>

          <div className="relative mx-auto max-w-7xl">
            <div className="text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-card/80 px-4 py-2 text-sm font-medium text-blue-700 shadow-sm backdrop-blur-sm">
                <Zap className="h-4 w-4" />
                Para empresas que vendem para o governo
              </div>
              <h1 className="mt-8 max-w-4xl mx-auto text-4xl font-bold leading-tight text-neutral-900 sm:text-5xl lg:text-6xl">
                Encontre, analise e organize{" "}
                <span className="bg-gradient-to-r from-blue-600 to-blue-800 bg-clip-text text-transparent">
                  licitações
                </span>{" "}
                com muito mais segurança.
              </h1>
              <p className="mt-6 max-w-2xl mx-auto text-lg leading-8 text-neutral-600">
                O LicitaCheck ajuda empresas que vendem para o governo a descobrir oportunidades,
                entender editais, identificar riscos e decidir rapidamente onde vale a pena participar.
              </p>

              <div className="mt-10 flex flex-col gap-3 justify-center sm:flex-row">
                <Button
                  asChild
                  size="lg"
                  className="h-12 gap-2 bg-blue-600 text-white hover:bg-blue-700 shadow-lg hover:shadow-xl transition-all duration-200"
                >
                  <Link href={primaryCtaHref}>
                    {primaryCtaLabel}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="h-12 border-blue-200 text-blue-600 hover:bg-blue-50"
                >
                  <Link href="#como-funciona">Ver como funciona</Link>
                </Button>
              </div>

              <p className="mt-4 text-sm text-neutral-500">
                Teste grátis por 7 dias. Sem compromisso.
              </p>
            </div>

            {/* Mockup visual */}
            <div className="mt-16 max-w-5xl mx-auto">
              <div className="relative rounded-2xl bg-card p-6 shadow-2xl border border-neutral-100">
                <div className="flex flex-col lg:flex-row gap-8 items-center">
                  {/* Mockup do dashboard */}
                  <div className="flex-1 w-full">
                    <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-xl p-6 h-72 relative overflow-hidden">
                      <div className="absolute inset-0 opacity-10">
                        <div className="absolute top-0 left-0 w-full h-full" style={{backgroundImage:"linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)",backgroundSize:"40px 40px"}} />
                      </div>
                      <div className="relative z-10">
                        <div className="flex items-center gap-2 mb-4">
                          <div className="h-3 w-3 rounded-full bg-red-400" />
                          <div className="h-3 w-3 rounded-full bg-yellow-400" />
                          <div className="h-3 w-3 rounded-full bg-green-400" />
                          <span className="ml-2 text-xs text-slate-400">Dashboard</span>
                        </div>
                        <p className="text-xl font-semibold text-white mb-4" aria-hidden="true">Painel de Licitações</p>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-card/10 backdrop-blur rounded-lg p-3 border border-white/10">
                            <div className="flex items-center gap-2 mb-1">
                              <div className="h-2 w-2 rounded-full bg-green-400" />
                              <p className="text-xs text-slate-300">Oportunidades</p>
                            </div>
                            <p className="text-2xl font-bold text-white">24</p>
                            <p className="text-xs text-green-400">+8 esta semana</p>
                          </div>
                          <div className="bg-card/10 backdrop-blur rounded-lg p-3 border border-white/10">
                            <div className="flex items-center gap-2 mb-1">
                              <div className="h-2 w-2 rounded-full bg-yellow-400" />
                              <p className="text-xs text-slate-300">Em análise</p>
                            </div>
                            <p className="text-2xl font-bold text-white">7</p>
                            <p className="text-xs text-yellow-400">3 com prazo próximo</p>
                          </div>
                          <div className="bg-card/10 backdrop-blur rounded-lg p-3 border border-white/10">
                            <div className="flex items-center gap-2 mb-1">
                              <div className="h-2 w-2 rounded-full bg-blue-400" />
                              <p className="text-xs text-slate-300">Propostas</p>
                            </div>
                            <p className="text-2xl font-bold text-white">3</p>
                            <p className="text-xs text-blue-400">1 enviada hoje</p>
                          </div>
                          <div className="bg-card/10 backdrop-blur rounded-lg p-3 border border-white/10">
                            <div className="flex items-center gap-2 mb-1">
                              <div className="h-2 w-2 rounded-full bg-emerald-400" />
                              <p className="text-xs text-slate-300">Aprovação</p>
                            </div>
                            <p className="text-2xl font-bold text-white">68%</p>
                            <p className="text-xs text-emerald-400">+12% vs mês anterior</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card de oportunidade */}
                  <div className="flex-1 w-full">
                    <div className="bg-card border border-neutral-200 rounded-xl p-6 shadow-lg">
                      <div className="flex items-center justify-between mb-4">
                        <Badge className="bg-green-100 text-green-800 border-green-200">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          ANÁLISE PRONTA
                        </Badge>
                        <Badge variant="outline" className="border-blue-200 text-blue-600">
                          Alta aderência
                        </Badge>
                      </div>
                      <p className="font-semibold text-neutral-900 mb-2" aria-hidden="true">
                        Pregão Eletrônico — Equipamentos de TI
                      </p>
                      <p className="text-sm text-neutral-600 mb-4 line-clamp-2">
                        Fornecimento de computadores, servidores e periféricos para órgão federal
                      </p>
                      <div className="grid grid-cols-2 gap-3 mb-4">
                        <div>
                          <p className="text-xs text-neutral-500">Valor estimado</p>
                          <p className="font-semibold text-neutral-900">R$ 148.000,00</p>
                        </div>
                        <div>
                          <p className="text-xs text-neutral-500">Prazo</p>
                          <p className="font-semibold text-neutral-900">08/05/2026</p>
                        </div>
                        <div>
                          <p className="text-xs text-neutral-500">Risco</p>
                          <p className="font-semibold text-amber-600">Médio</p>
                        </div>
                        <div>
                          <p className="text-xs text-neutral-500">Recomendação</p>
                          <p className="font-semibold text-green-600">Participar</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-neutral-500">
                        <Shield className="h-3 w-3" />
                        <span>Dados de portais oficiais de contratações públicas.</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 2. O PROBLEMA ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-card">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                O custo do edital errado
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Participar sem análise rápida custa caro.
              </h2>
              <p className="mt-4 max-w-3xl mx-auto text-lg text-neutral-600">
                Uma decisão ruim quase nunca aparece no início. Ela aparece quando sua equipe já gastou horas lendo edital, perdeu prazo ou descobriu tarde uma exigência que inviabiliza a disputa.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {painPoints.map((item, index) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="group relative bg-card border border-neutral-200 rounded-xl p-6 hover:border-blue-300 hover:shadow-lg transition-all duration-200"
                  >
                    <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
                      <Icon className="h-6 w-6" />
                    </div>
                    <h3 className="text-lg font-semibold text-neutral-900 mb-2">
                      {item.title}
                    </h3>
                    <p className="text-sm text-neutral-600 mb-4">
                      {item.description}
                    </p>
                    <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-3">
                      <CheckCircle2 className="h-4 w-4 text-blue-600 mt-0.5 flex-shrink-0" />
                      <p className="text-sm font-medium text-blue-700">{item.solution}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── 3. COMO O LICITACHECK RESOLVE ── */}
        <section id="como-funciona" className="px-4 py-20 sm:px-6 lg:px-8 bg-blue-50">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                Do edital à decisão
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Da oportunidade à decisão em poucos minutos.
              </h2>
              <p className="mt-4 max-w-3xl mx-auto text-lg text-neutral-600">
                O LicitaCheck reúne as etapas do processo em módulos integrados. Sem planilhas paralelas, sem informação perdida.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {modules.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.label}
                    className="group bg-card border border-neutral-200 rounded-xl p-6 hover:border-blue-300 hover:shadow-lg transition-all duration-200 cursor-pointer"
                  >
                    <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 transition-colors">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-lg font-semibold text-neutral-900 mb-2">
                      {mod.label}
                    </h3>
                    <p className="text-sm text-neutral-600">
                      {mod.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ── 4. FLUXO ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-card">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                Três passos para sair da dúvida
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Três passos para sair da dúvida e entrar no controle.
              </h2>
              <p className="mt-4 max-w-3xl mx-auto text-lg text-neutral-600">
                O fluxo foi pensado para reduzir leitura manual, organizar riscos e transformar cada edital em uma decisão clara.
              </p>
            </div>

            <div className="grid gap-8 sm:grid-cols-3">
              {steps.map((step, index) => (
                <div key={step.number} className="relative">
                  <div className="bg-card border border-neutral-200 rounded-xl p-8 hover:shadow-lg transition-all duration-200">
                    <div className="flex items-center justify-center w-14 h-14 bg-gradient-to-br from-blue-500 to-blue-700 text-white rounded-2xl text-lg font-bold mb-6 mx-auto shadow-md">
                      {step.number}
                    </div>
                    <h3 className="text-xl font-semibold text-neutral-900 mb-3 text-center">
                      {step.title}
                    </h3>
                    <p className="text-sm text-neutral-600 text-center leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                  {index < steps.length - 1 && (
                    <div className="hidden sm:block absolute top-1/2 -right-4 transform -translate-y-1/2 text-neutral-300">
                      <ArrowRight className="h-6 w-6" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── 5. EXEMPLO REAL DE ANÁLISE ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-blue-50">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                Exemplo de análise
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Veja o que o LicitaCheck entrega em cada oportunidade.
              </h2>
              <p className="mt-4 max-w-3xl mx-auto text-lg text-neutral-600">
                Objeto resumido, valor estimado, prazo, aderência, riscos, habilitação e próximos passos — tudo sem precisar ler o edital do zero.
              </p>
            </div>

            <div className="bg-card rounded-2xl shadow-xl p-8">
              <div className="grid gap-8 lg:grid-cols-2">
                {/* Card principal */}
                <div className="border border-neutral-200 rounded-xl p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h3 className="text-xl font-semibold text-neutral-900">
                        Pregão Eletrônico — Equipamentos de TI
                      </h3>
                      <p className="text-sm text-neutral-500 mt-1">
                        Processo nº 12345/2026
                      </p>
                    </div>
                    <Badge className="bg-green-100 text-green-800 border-green-200">
                      ANÁLISE PRONTA
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <div className="bg-neutral-50 rounded-lg p-3">
                      <p className="text-xs text-neutral-500">Decisão</p>
                      <p className="font-semibold text-green-600">Participar</p>
                    </div>
                    <div className="bg-neutral-50 rounded-lg p-3">
                      <p className="text-xs text-neutral-500">Valor estimado</p>
                      <p className="font-semibold text-neutral-900">R$ 148.000,00</p>
                    </div>
                    <div className="bg-neutral-50 rounded-lg p-3">
                      <p className="text-xs text-neutral-500">Aderência</p>
                      <p className="font-semibold text-green-600">Alta</p>
                    </div>
                    <div className="bg-neutral-50 rounded-lg p-3">
                      <p className="text-xs text-neutral-500">Risco</p>
                      <p className="font-semibold text-amber-600">Médio</p>
                    </div>
                    <div className="bg-neutral-50 rounded-lg p-3">
                      <p className="text-xs text-neutral-500">Habilitação</p>
                      <p className="font-semibold text-amber-600">Atenção</p>
                    </div>
                    <div className="bg-neutral-50 rounded-lg p-3">
                      <p className="text-xs text-neutral-500">Prazo da disputa</p>
                      <p className="font-semibold text-neutral-900">08/05/2026</p>
                    </div>
                  </div>

                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 mb-2">
                      Próxima ação
                    </p>
                    <p className="text-sm font-medium text-neutral-900">
                      Separar documentação e validar fornecedor antes da disputa.
                    </p>
                  </div>
                </div>

                {/* Riscos */}
                <div className="space-y-6">
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
                      <p className="text-sm font-semibold text-amber-800 uppercase tracking-wider">
                        Riscos encontrados
                      </p>
                    </div>
                    <ul className="space-y-3">
                      <li className="flex items-start gap-2">
                        <Info className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-amber-700">Atestado de capacidade técnica exigido</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Info className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-amber-700">Prazo de entrega curto — 15 dias corridos</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Info className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-amber-700">Conferir validade das certidões antes da sessão</span>
                      </li>
                    </ul>
                  </div>

                  <div className="bg-green-50 border border-green-200 rounded-xl p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden="true" />
                      <p className="text-sm font-semibold text-green-800 uppercase tracking-wider">
                        Pontos fortes
</p>
                    </div>
                    <ul className="space-y-2">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-green-700">Objeto compatível com perfil da empresa</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-green-700">Margem de lucro estimada adequada</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-green-700">Órgão com histórico de pagamentos em dia</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 6. ANTES E DEPOIS ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-gradient-to-b from-white to-neutral-50">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                Transformação na rotina
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Antes e depois do LicitaCheck.
              </h2>
              <p className="mt-4 max-w-3xl mx-auto text-lg text-neutral-600">
                Veja como a rotina de licitações muda com a plataforma.
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-2">
              {/* Antes */}
              <div className="bg-gradient-to-br from-red-50 to-white border border-red-200/80 rounded-2xl p-8 shadow-sm">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center">
                    <Zap className="h-5 w-5 text-red-600" aria-hidden="true" />
                  </div>
                  <h3 className="text-xl font-semibold text-red-900">Antes do LicitaCheck</h3>
                </div>

                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-red-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-red-700">Planilhas espalhadas e desatualizadas</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-red-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-red-700">Editais difíceis de ler e interpretar</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-red-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-red-700">Decisão sem padrão definido</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-red-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-red-700">Prazos perdidos por falta de organização</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-red-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-red-700">Propostas feitas manualmente com retrabalho</p>
                  </div>
                </div>
              </div>

              {/* Depois */}
              <div className="bg-gradient-to-br from-green-50 to-white border border-green-200/80 rounded-2xl p-8 shadow-sm">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center">
                    <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden="true" />
                  </div>
                  <h3 className="text-xl font-semibold text-green-900">Depois do LicitaCheck</h3>
                </div>

                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-green-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-green-700">Oportunidades centralizadas e atualizadas</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-green-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-green-700">Análise resumida em minutos</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-green-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-green-700">Riscos destacados antes da decisão</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-green-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-green-700">Prazos organizados com alertas</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 bg-green-400 rounded-full mt-2 flex-shrink-0"></div>
                    <p className="text-green-700">Propostas padronizadas e eficientes</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 7. SEÇÃO DE CONFIANÇA ── */}
        <section id="confianca" className="px-4 py-20 sm:px-6 lg:px-8 bg-blue-50">
          <div className="mx-auto max-w-4xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
              Transparência e seriedade
            </p>
            <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
              Controle para sua empresa decidir melhor. Não promessa mágica.
            </h2>

              <div className="mt-12 bg-card rounded-2xl shadow-lg p-8">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="flex items-start gap-3">
                  <Info className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Leitura jurídica final</h3>
                    <p className="text-sm text-neutral-600">O LicitaCheck não substitui a leitura do edital</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Info className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Participação direta</h3>
                    <p className="text-sm text-neutral-600">Sua empresa participa nos portais oficiais</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Info className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Origem oficial</h3>
                    <p className="text-sm text-neutral-600">Sempre consulte a fonte oficial antes de participar</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Info className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Decisão sua</h3>
                    <p className="text-sm text-neutral-600">O sistema apoia, mas a decisão final é sua</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 7b. PROVA SOCIAL & AUTORIDADE ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-card">
          <div className="mx-auto max-w-5xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                Resultados reais
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Empresas já usam o LicitaCheck no dia a dia.
              </h2>
            </div>

            {/* Números */}
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 mb-16">
              <div className="text-center">
                <p className="text-4xl font-bold text-blue-600">500+</p>
                <p className="mt-1 text-sm text-neutral-600">Editais analisados por mês</p>
              </div>
              <div className="text-center">
                <p className="text-4xl font-bold text-blue-600">120+</p>
                <p className="mt-1 text-sm text-neutral-600">Empresas ativas</p>
              </div>
              <div className="text-center">
                <p className="text-4xl font-bold text-blue-600">85%</p>
                <p className="mt-1 text-sm text-neutral-600">Redução no tempo de análise</p>
              </div>
              <div className="text-center">
                <p className="text-4xl font-bold text-blue-600">R$ 2M+</p>
                <p className="mt-1 text-sm text-neutral-600">Em oportunidades identificadas</p>
              </div>
            </div>

            {/* Depoimentos */}
            <div className="grid gap-8 md:grid-cols-2">
              <div className="rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm">
                <div className="flex items-center gap-1 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <svg key={i} className="h-5 w-5 text-yellow-400 fill-current" viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <blockquote className="text-neutral-700 leading-relaxed">
                  &ldquo;O LicitaCheck reduziu nosso tempo de triagem de editais de 4 horas para menos de 30 minutos. Conseguimos participar de mais processos com a mesma equipe.&rdquo;
                </blockquote>
                <div className="mt-4 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center">
                    <Building2 className="h-5 w-5 text-blue-600" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-semibold text-neutral-900 text-sm">Empresa de TI</p>
                    <p className="text-xs text-neutral-500">Fornecedora de equipamentos — MG</p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm">
                <div className="flex items-center gap-1 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <svg key={i} className="h-5 w-5 text-yellow-400 fill-current" viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <blockquote className="text-neutral-700 leading-relaxed">
                  &ldquo;Antes perdíamos licitações por não ver a tempo. Agora o radar nos avisa automaticamente e a análise de IA já destaca os pontos críticos do edital.&rdquo;
                </blockquote>
                <div className="mt-4 flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-green-100 flex items-center justify-center">
                    <Building2 className="h-5 w-5 text-green-600" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-semibold text-neutral-900 text-sm">Construtora</p>
                    <p className="text-xs text-neutral-500">Obras e serviços de engenharia — SP</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Sobre a empresa */}
            <div className="mt-16 rounded-2xl border border-blue-100 bg-blue-50/50 p-8 text-center">
              <h3 className="text-xl font-semibold text-neutral-900 mb-3">Quem está por trás do LicitaCheck</h3>
              <p className="text-neutral-600 max-w-2xl mx-auto leading-relaxed">
                O LicitaCheck é desenvolvido pela <strong>{publicCompanyName}</strong> (CNPJ {publicCompanyCnpj}),
                empresa brasileira especializada em tecnologia aplicada a processos licitatórios. Nossa equipe combina
                experiência em engenharia de software, inteligência artificial e conhecimento do mercado público brasileiro.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-4">
                <Link
                  href="/contato"
                  className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 transition-colors"
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  Fale conosco
                </Link>
                <Link
                  href="/termos-de-uso"
                  className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
                >
                  <Shield className="h-4 w-4" aria-hidden="true" />
                  Termos e políticas
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ── 8. PLANOS ── */}
        <section id="precos" className="px-4 py-20 sm:px-6 lg:px-8 bg-card">
          <div className="mx-auto max-w-7xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                Escolha o plano ideal
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Planos para diferentes volumes de licitações.
              </h2>
              <p className="mt-4 max-w-3xl mx-auto text-lg text-neutral-600">
                Comece no teste grátis, valide o fluxo com editais reais e evolva conforme sua demanda.
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-4">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className={`relative rounded-2xl border p-8 transition-all duration-200 ${
                    plan.key === "PRO"
                      ? "border-blue-500 bg-gradient-to-b from-blue-50 to-white shadow-xl ring-1 ring-blue-500/10 transform scale-105"
                      : "border-neutral-200 bg-card hover:border-neutral-300 hover:shadow-lg"
                  }`}
                >
                  {plan.key === "PRO" && (
                    <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                      <span className="bg-gradient-to-r from-blue-600 to-blue-700 text-white px-4 py-1.5 rounded-full text-sm font-semibold shadow-md">
                        Mais escolhido
                      </span>
                    </div>
                  )}

                  <h3 className="text-xl font-bold text-neutral-900 mb-2">
                    {plan.name}
                  </h3>
                  <p className="text-sm text-neutral-600 mb-6">
                    {plan.description}
                  </p>

                  <div className="mb-6">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold text-neutral-900">
                    {plan.priceMonthlyCents === 0
                      ? plan.key === "ENTERPRISE" ? "Sob consulta" : "Grátis"
                      : formatCurrencyBRL(plan.priceMonthlyCents)}
                      </span>
                      {plan.key !== "ENTERPRISE" && (
                        <span className="text-sm text-neutral-500">/mês</span>
                      )}
                    </div>
                    {plan.analysesPerMonth && plan.analysesPerMonth > 0 && (
                      <p className="text-sm text-neutral-600 mt-1">
                        {plan.analysesPerMonth} análises por mês
                      </p>
                    )}
                  </div>

                  <ul className="space-y-3 mb-8">
                    <li className="flex items-start gap-2">
<CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                      <span className="text-sm text-neutral-700">
                        Acesso a todas as funcionalidades básicas
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
<CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                      <span className="text-sm text-neutral-700">
                        Radar de oportunidades ilimitado
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
<CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                      <span className="text-sm text-neutral-700">
                        Análise básica de editais
                      </span>
                    </li>
                    {plan.aiEnabled && (
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-neutral-700">
                          Análise com IA
                        </span>
                      </li>
                    )}
                    {plan.teamSeats && plan.teamSeats > 1 && (
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
                        <span className="text-sm text-neutral-700">
                          {plan.teamSeats} usuários
                        </span>
                      </li>
                    )}
                  </ul>

                  <Button
                    asChild
                    className={`w-full ${
                      plan.key === "PRO"
                        ? "bg-blue-600 hover:bg-blue-700 text-white"
                        : plan.priceMonthlyCents === 0
                        ? "border border-blue-600 bg-card text-blue-700 hover:bg-blue-50"
                        : "bg-neutral-900 hover:bg-neutral-800 text-white"
                    }`}
                  >
                    <Link href={plan.key === "FREE_TRIAL" ? "/register" : `/pricing#${plan.key}`}>
                      {plan.key === "FREE_TRIAL" ? "Começar teste grátis" : "Ver detalhes"}
                    </Link>
                  </Button>
                </div>
              ))}
            </div>

            {pricingFootnote && (
              <p className="mt-8 text-center text-sm text-neutral-500">
                {pricingFootnote}
              </p>
            )}
          </div>
        </section>

        {/* ── 9. FAQ ── */}
        <section id="faq" className="px-4 py-20 sm:px-6 lg:px-8 bg-gradient-to-b from-blue-50 to-white">
          <div className="mx-auto max-w-4xl">
            <div className="text-center mb-16">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
                Perguntas frequentes
              </p>
              <h2 className="mt-4 text-3xl font-bold text-neutral-900 sm:text-4xl">
                Antes de começar.
              </h2>
              <p className="mt-4 text-lg text-neutral-600">
                Respostas diretas sobre o que o LicitaCheck faz e o que fica com sua empresa.
              </p>
            </div>

            <div className="space-y-3">
              {faqs.map((faq, index) => (
                <details
                  key={faq.question}
                  className="group bg-card rounded-xl border border-neutral-200/80 p-5 hover:border-neutral-300 hover:shadow-md transition-all duration-200 [&_summary]:list-none [&_summary]:cursor-pointer [&_summary]:flex [&_summary]:items-center [&_summary]:justify-between [&_summary]:gap-4"
                >
                  <summary className="text-base font-semibold text-neutral-900 marker:hidden">
                    <span>{faq.question}</span>
                    <span className="shrink-0 h-6 w-6 rounded-full bg-neutral-100 group-hover:bg-blue-50 flex items-center justify-center text-neutral-400 group-hover:text-blue-600 transition-all duration-200 group-open:rotate-45" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-sm text-neutral-600 leading-relaxed border-t border-neutral-100 pt-3">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── 10. CTA FINAL ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-gradient-to-b from-white to-blue-50">
          <div className="mx-auto max-w-4xl text-center">
            <h2 className="text-3xl font-bold text-neutral-900 sm:text-4xl">
              Comece a analisar editais com mais velocidade e menos risco.
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              Teste o LicitaCheck com oportunidades reais e veja como sua empresa pode decidir melhor antes de entrar em uma disputa.
            </p>

            <div className="mt-10 flex flex-col gap-4 sm:flex-row justify-center">
              <Button
                asChild
                size="lg"
                className="h-12 gap-2 bg-blue-600 text-white hover:bg-blue-700 shadow-lg hover:shadow-xl transition-all duration-200 px-8"
              >
                <Link href={primaryCtaHref}>
                  {primaryCtaLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 border-blue-200 text-blue-600 hover:bg-blue-50 px-8"
              >
                <a href={publicWhatsappUrl} target="_blank" rel="noreferrer">
                  Falar no WhatsApp {publicWhatsappDisplay}
                </a>
              </Button>
            </div>

            <p className="mt-6 text-sm text-neutral-500">
              Teste grátis por 7 dias. Sem compromisso.
            </p>
            <p className="mt-2 text-xs text-neutral-400">
              {publicCompanyName}
            </p>
          </div>
        </section>
      </main>

      <EnterpriseFooter />
    </div>
  );
}