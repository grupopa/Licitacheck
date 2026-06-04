import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";

import { EnterpriseHeader } from "@/components/public/enterprise-header";
import { EnterpriseFooter } from "@/components/public/enterprise-footer";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
    absolute: "LicitaCheck - Encontre, analise e organize licitações com muito mais segurança",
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
    icon: "📄",
    title: "Editais longos e confusos",
    description: "Horas de leitura antes de saber se o processo combina com a sua operação.",
    solution: "A análise extrai objeto, prazos, exigências e riscos em minutos.",
  },
  {
    icon: "🚫",
    title: "Exigências escondidas",
    description: "Certidões, atestados e comprovações que aparecem tarde e derrubam a participação.",
    solution: "O sistema mapeia cada documento necessário e alerta sobre o que falta.",
  },
  {
    icon: "⏰",
    title: "Prazos apertados",
    description: "Decidir rápido sobre um edital que chegou há dois dias e disputa amanhã.",
    solution: "Resumo imediato com prazos críticos organizados por ordem de urgência.",
  },
  {
    icon: "🎯",
    title: "Oportunidades fora do perfil",
    description: "Processos que parecem interessantes mas não combinam com o que sua empresa entrega.",
    solution: "Decisão clara: participar, analisar com cuidado ou não priorizar antes de gastar tempo.",
  },
  {
    icon: "📊",
    title: "Falta de controle dos processos",
    description: "Licitações espalhadas em planilha, e-mail e anotações sem uma visão centralizada.",
    solution: "Minhas Licitações organiza tudo em um pipeline com prazos e próximas ações.",
  },
];

const modules = [
  {
    icon: "🔍",
    label: "Radar de Oportunidades",
    description: "Encontre editais aderentes ao perfil da sua empresa e priorize o que realmente merece análise.",
  },
  {
    icon: "📋",
    label: "Análise de Edital",
    description: "Objeto, prazos, valor, exigências e riscos em uma só tela.",
  },
  {
    icon: "🤖",
    label: "AI LAB",
    description: "Respostas sobre o edital sem precisar ler o documento inteiro.",
  },
  {
    icon: "📈",
    label: "Minhas Licitações",
    description: "Pipeline com etapas, decisões e próximas ações.",
  },
  {
    icon: "📅",
    label: "Agenda de Prazos",
    description: "Prazos e sessões organizados por data.",
  },
  {
    icon: "📝",
    label: "Propostas",
    description: "Estruture e revise propostas com dados do edital.",
  },
  {
    icon: "👀",
    label: "Monitoramento",
    description: "Acompanhe mensagens, convocações e movimentações após participar.",
  },
  {
    icon: "📊",
    label: "Relatórios",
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
      "O radar busca principalmente no PNCP (Portal Nacional de Contratações Públicas) e em outros portais oficiais. Novos portais são integrados conforme disponibilidade.",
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
    <div className="min-h-screen bg-white text-neutral-900 enterprise-landing">
      <EnterpriseHeader />

      <main>
        {/* ── 1. HERO ── */}
        <section className="relative overflow-hidden bg-gradient-to-b from-white to-blue-50 px-4 pb-16 pt-20 text-neutral-900 sm:px-6 lg:px-8 lg:pb-20 lg:pt-24">
          <div className="mx-auto max-w-7xl">
            <div className="text-center">
              <p className="inline-block rounded-full bg-blue-100 px-4 py-2 text-sm font-semibold text-blue-700">
                Para empresas que vendem para o governo
              </p>
              <h1 className="mt-8 max-w-4xl mx-auto text-4xl font-bold leading-tight text-neutral-900 sm:text-5xl lg:text-6xl">
                Encontre, analise e organize licitações com muito mais segurança.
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
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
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
              <div className="relative rounded-2xl bg-white p-6 shadow-xl">
                <div className="flex flex-col lg:flex-row gap-8 items-center">
                  {/* Mockup do dashboard */}
                  <div className="flex-1">
                    <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-6 h-64 relative overflow-hidden">
                      <div className="absolute inset-0 opacity-20">
                        <div className="absolute top-4 left-4 w-8 h-8 bg-blue-200 rounded"></div>
                        <div className="absolute top-4 right-4 w-8 h-8 bg-blue-200 rounded"></div>
                        <div className="absolute bottom-4 left-4 w-8 h-8 bg-blue-200 rounded"></div>
                        <div className="absolute bottom-4 right-4 w-8 h-8 bg-blue-200 rounded"></div>
                      </div>
                      <div className="relative z-10">
                        <h3 className="text-xl font-semibold text-blue-900 mb-2">Dashboard de Licitações</h3>
                        <div className="space-y-2">
                          <div className="bg-white/80 backdrop-blur rounded-lg p-3">
                            <p className="text-sm font-medium text-blue-900">5 novas oportunidades</p>
                            <p className="text-xs text-blue-700">2 com alta aderência</p>
                          </div>
                          <div className="bg-white/80 backdrop-blur rounded-lg p-3">
                            <p className="text-sm font-medium text-blue-900">3 prazos críticos</p>
                            <p className="text-xs text-blue-700">Hoje e amanhã</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card de oportunidade */}
                  <div className="flex-1">
                    <div className="bg-white border border-blue-200 rounded-xl p-6 shadow-lg">
                      <div className="flex items-center justify-between mb-4">
                        <Badge className="bg-green-100 text-green-800 border-green-200">
                          ANÁLISE PRONTA
                        </Badge>
                        <Badge variant="outline" className="border-blue-200 text-blue-600">
                          Alta aderência
                        </Badge>
                      </div>
                      <h4 className="font-semibold text-neutral-900 mb-2">
                        Pregão Eletrônico — Equipamentos de TI
                      </h4>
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
                      <p className="text-xs text-neutral-500 italic">
                        Dados públicos do PNCP e portais oficiais. A decisão final continua com sua empresa.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 2. O PROBLEMA ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-white">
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
              {painPoints.map((item, index) => (
                <div
                  key={item.title}
                  className="group relative bg-white border border-neutral-200 rounded-xl p-6 hover:border-blue-300 hover:shadow-lg transition-all duration-200"
                >
                  <div className="text-3xl mb-4">{item.icon}</div>
                  <h3 className="text-lg font-semibold text-neutral-900 mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-neutral-600 mb-4">
                    {item.description}
                  </p>
                  <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-3">
                    <svg className="h-4 w-4 text-blue-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <p className="text-sm font-medium text-blue-700">{item.solution}</p>
                  </div>
                </div>
              ))}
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
              {modules.map((mod) => (
                <div
                  key={mod.label}
                  className="group bg-white border border-neutral-200 rounded-xl p-6 hover:border-blue-300 hover:shadow-lg transition-all duration-200 cursor-pointer"
                >
                  <div className="text-2xl mb-4">{mod.icon}</div>
                  <h3 className="text-lg font-semibold text-neutral-900 mb-2">
                    {mod.label}
                  </h3>
                  <p className="text-sm text-neutral-600">
                    {mod.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── 4. FLUXO ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-white">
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
              {steps.map((step) => (
                <div key={step.number} className="relative">
                  <div className="bg-white border border-neutral-200 rounded-xl p-8 hover:shadow-lg transition-all duration-200">
                    <div className="flex items-center justify-center w-16 h-16 bg-blue-600 text-white rounded-full text-xl font-bold mb-6 mx-auto">
                      {step.number}
                    </div>
                    <h3 className="text-xl font-semibold text-neutral-900 mb-4 text-center">
                      {step.title}
                    </h3>
                    <p className="text-sm text-neutral-600 text-center leading-relaxed">
                      {step.description}
                    </p>
                  </div>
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

            <div className="bg-white rounded-2xl shadow-xl p-8">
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
                      <svg className="h-5 w-5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      <p className="text-sm font-semibold text-amber-800 uppercase tracking-wider">
                        Riscos encontrados
                      </p>
                    </div>
                    <ul className="space-y-3">
                      <li className="flex items-start gap-2">
                        <svg className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-sm text-amber-700">Atestado de capacidade técnica exigido</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <svg className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-sm text-amber-700">Prazo de entrega curto — 15 dias corridos</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <svg className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-sm text-amber-700">Conferir validade das certidões antes da sessão</span>
                      </li>
                    </ul>
                  </div>

                  <div className="bg-green-50 border border-green-200 rounded-xl p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <svg className="h-5 w-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <p className="text-sm font-semibold text-green-800 uppercase tracking-wider">
                        Pontos fortes
                      </p>
                    </div>
                    <ul className="space-y-2">
                      <li className="flex items-start gap-2">
                        <svg className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        <span className="text-sm text-green-700">Objeto compatível com perfil da empresa</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <svg className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        <span className="text-sm text-green-700">Margem de lucro estimada adequada</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <svg className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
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
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-white">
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
              <div className="bg-red-50 border border-red-200 rounded-2xl p-8">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                    <svg className="h-5 w-5 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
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
              <div className="bg-green-50 border border-green-200 rounded-2xl p-8">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
                    <svg className="h-5 w-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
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

            <div className="mt-12 bg-white rounded-2xl shadow-lg p-8">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="flex items-start gap-3">
                  <svg className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Leitura jurídica final</h3>
                    <p className="text-sm text-neutral-600">O LicitaCheck não substitui a leitura do edital</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <svg className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Participação direta</h3>
                    <p className="text-sm text-neutral-600">Sua empresa participa nos portais oficiais</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <svg className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Origem oficial</h3>
                    <p className="text-sm text-neutral-600">Sempre consulte a fonte oficial antes de participar</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <svg className="h-6 w-6 text-blue-600 mt-1 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-1">Decisão sua</h3>
                    <p className="text-sm text-neutral-600">O sistema apoia, mas a decisão final é sua</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 8. PLANOS ── */}
        <section id="precos" className="px-4 py-20 sm:px-6 lg:px-8 bg-white">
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
                  className={`relative rounded-2xl border p-8 ${
                    plan.key === "PRO"
                      ? "border-blue-500 bg-blue-50 shadow-xl transform scale-105"
                      : "border-neutral-200"
                  }`}
                >
                  {plan.key === "PRO" && (
                    <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                      <span className="bg-blue-600 text-white px-4 py-1 rounded-full text-sm font-semibold">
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
                      <svg className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      <span className="text-sm text-neutral-700">
                        Acesso a todas as funcionalidades básicas
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <svg className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      <span className="text-sm text-neutral-700">
                        Radar de oportunidades ilimitado
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <svg className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      <span className="text-sm text-neutral-700">
                        Análise básica de editais
                      </span>
                    </li>
                    {plan.aiEnabled && (
                      <li className="flex items-start gap-2">
                        <svg className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        <span className="text-sm text-neutral-700">
                          Análise com IA
                        </span>
                      </li>
                    )}
                    {plan.teamSeats && plan.teamSeats > 1 && (
                      <li className="flex items-start gap-2">
                        <svg className="h-5 w-5 text-green-600 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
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
                        ? "border border-blue-600 bg-white text-blue-700 hover:bg-blue-50"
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
        <section id="faq" className="px-4 py-20 sm:px-6 lg:px-8 bg-blue-50">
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

            <div className="space-y-4">
              {faqs.map((faq, index) => (
                <div
                  key={faq.question}
                  className="bg-white rounded-xl border border-neutral-200 p-6 hover:shadow-md transition-shadow"
                >
                  <h3 className="text-lg font-semibold text-neutral-900 mb-3">
                    {faq.question}
                  </h3>
                  <p className="text-neutral-600 leading-relaxed">
                    {faq.answer}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── 10. CTA FINAL ── */}
        <section className="px-4 py-20 sm:px-6 lg:px-8 bg-white">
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
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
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