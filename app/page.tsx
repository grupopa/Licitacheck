import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileSearch,
  FileText,
  Kanban,
  LayoutGrid,
  ShieldAlert,
  Sparkles,
  Target,
  Timer,
} from "lucide-react";

import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { PricingGrid } from "@/components/public/pricing-grid";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { Button } from "@/components/ui/button";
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

export const revalidate = 120;

export const metadata: Metadata = {
  title: { absolute: "LicitaCheck" },
  alternates: { canonical: SITE_URL },
  openGraph: { url: SITE_URL },
};

const getLandingPlans = unstable_cache(
  async () => {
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
    icon: FileSearch,
    title: "Editais longos e confusos",
    description: "Horas de leitura antes de saber se o processo combina com a sua operação.",
    solution: "A análise extrai objeto, prazos, exigências e riscos em minutos.",
  },
  {
    icon: ShieldAlert,
    title: "Exigências escondidas",
    description: "Certidões, atestados e comprovações que aparecem tarde e derrubam a participação.",
    solution: "O sistema mapeia cada documento necessário e alerta sobre o que falta.",
  },
  {
    icon: Timer,
    title: "Prazos apertados",
    description: "Decidir rápido sobre um edital que chegou há dois dias e disputa amanhã.",
    solution: "Resumo imediato com prazos críticos organizados por ordem de urgência.",
  },
  {
    icon: Target,
    title: "Oportunidades fora do perfil",
    description: "Processos que parecem interessantes mas não combinam com o que sua empresa entrega.",
    solution: "Decisão clara: participar, analisar com cuidado ou descartar antes de gastar tempo.",
  },
  {
    icon: LayoutGrid,
    title: "Falta de controle dos processos",
    description: "Licitações espalhadas em planilha, e-mail e anotações sem uma visão centralizada.",
    solution: "Minhas Licitações organiza tudo em um pipeline com prazos e próximas ações.",
  },
];

const modules = [
  {
    icon: FileSearch,
    label: "Radar de Oportunidades",
    description: "Encontre editais aderentes ao perfil da sua empresa.",
  },
  {
    icon: FileText,
    label: "Detalhe da Licitação",
    description: "Objeto, prazos, valor, exigências e riscos em uma só tela.",
  },
  {
    icon: Bot,
    label: "AI LAB",
    description: "Respostas sobre o edital sem precisar ler o documento inteiro.",
  },
  {
    icon: Kanban,
    label: "Minhas Licitações",
    description: "Pipeline com etapas, decisões e próximas ações.",
  },
  {
    icon: Calendar,
    label: "Agenda",
    description: "Prazos e sessões organizados por data.",
  },
  {
    icon: ClipboardList,
    label: "Propostas",
    description: "Estruture e revise propostas com dados do edital.",
  },
  {
    icon: Activity,
    label: "Monitoramento",
    description: "Acompanhe mensagens, convocações e movimentações após participar.",
  },
];

const benefits = [
  "Encontre editais compatíveis com o perfil da sua empresa",
  "Entenda rapidamente o objeto da licitação",
  "Veja prazos e exigências críticas antes de comprometer o time",
  "Identifique riscos antes de decidir participar",
  "Organize oportunidades em andamento com etapas claras",
  "Gere propostas com dados estruturados do edital",
  "Acompanhe sessões, resultados e pendências em um só lugar",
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

export default async function LandingPage() {
  const [plans, siteSettings, managedPageHtml, featuredOpportunity] = await Promise.all([
    getLandingPlans(),
    getLandingSiteSettings(),
    getLandingManagedPageHtml(),
    getLandingFeaturedOpportunity(),
  ]);

  const pricingFootnote = resolvePublicPricingFootnote(siteSettings.pricingFootnote);

  if (managedPageHtml) {
    return (
      <div className="min-h-screen bg-[#050C1D] text-[#E2E8F0]">
        <SiteHeader />
        <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={managedPageHtml} />
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#111827]">
      <SiteHeader />

      <main>
        {/* ── 1. HERO ── */}
        <section className="relative overflow-hidden bg-[#07111F] px-4 pb-16 pt-14 text-white sm:px-6 lg:px-8 lg:pb-20 lg:pt-20">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent" />
          <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-2 md:items-center lg:grid-cols-[1fr_0.92fr]">
            <div>
              <p className="inline-flex items-center rounded-full border border-[#D97706]/35 bg-[#451A03]/45 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FDE68A]">
                Para empresas que vendem para o governo
              </p>
              <h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-[3.25rem]">
                Decida em minutos se uma licitação merece sua atenção.
              </h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-[#D6DEE8]">
                O LicitaCheck ajuda empresas que vendem para o governo a encontrar
                oportunidades, analisar editais, identificar riscos e organizar prazos
                em um só lugar.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button
                  asChild
                  size="lg"
                  className="h-12 gap-2 bg-[#F59E0B] px-7 text-[#111827] hover:bg-[#FBBF24]"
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
                  className="h-12 border-white/25 bg-white/5 px-7 text-white hover:bg-white/10 hover:text-white"
                >
                  <Link href="#fluxo">Ver como funciona</Link>
                </Button>
              </div>

              <p className="mt-4 text-sm leading-6 text-[#AEBBCC]">
                Teste grátis por 7 dias. Sem compromisso.
              </p>
            </div>

            <DemoPanel opportunity={featuredOpportunity} />
          </div>
        </section>

        {/* ── 2. DOR ── */}
        <section className="px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <SectionHeading
              eyebrow="O custo do edital errado"
              title="Participar sem análise rápida custa caro."
              description="Uma decisão ruim quase nunca aparece no início. Ela aparece quando sua equipe já gastou horas lendo edital, perdeu prazo ou descobriu tarde uma exigência que inviabiliza a disputa."
            />

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {painPoints.map((item) => (
                <PainSolutionCard key={item.title} {...item} />
              ))}
            </div>
          </div>
        </section>

        {/* ── 3. SOLUÇÃO — fluxo de módulos ── */}
        <section className="border-y border-[#E7DED0] bg-[#FFFDF8] px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <SectionHeading
              eyebrow="Do edital à decisão"
              title="Uma rotina mais simples para licitações."
              description="O LicitaCheck reúne as etapas do processo em módulos integrados. Sem planilhas paralelas, sem informação perdida."
            />

            <div className="mt-10 grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {modules.map((mod) => (
                <ModuleCard key={mod.label} {...mod} />
              ))}
            </div>
          </div>
        </section>

        {/* ── 4. DEMONSTRAÇÃO ── */}
        <section className="bg-[#15110B] px-4 py-16 text-white sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-2 md:items-center lg:grid-cols-[0.72fr_1fr]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FCD34D]">
                Exemplo de análise
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Veja o que o LicitaCheck entrega em cada oportunidade.
              </h2>
              <p className="mt-4 text-base leading-8 text-[#E8DCC8]">
                Objeto resumido, valor estimado, prazo, aderência, riscos, habilitação
                e próximos passos — tudo sem precisar ler o edital do zero.
              </p>
            </div>

            <AnalysisExample />
          </div>
        </section>

        {/* ── 5. COMO FUNCIONA ── */}
        <section id="fluxo" className="px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <SectionHeading
              eyebrow="Como funciona"
              title="Três passos para sair da dúvida e entrar no controle."
              description="O fluxo foi pensado para reduzir leitura manual, organizar riscos e transformar cada edital em uma decisão clara."
            />

            <div className="mt-10 grid gap-5 sm:grid-cols-3">
              {steps.map((step) => (
                <StepCard key={step.number} {...step} />
              ))}
            </div>
          </div>
        </section>

        {/* ── 6. BENEFÍCIOS ── */}
        <section className="border-y border-[#E7DED0] bg-white px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="grid gap-10 md:grid-cols-2 md:items-center">
              <SectionHeading
                eyebrow="Benefícios"
                title="Mais controle para vender ao governo."
                description="Do radar de oportunidades ao acompanhamento da sessão, o LicitaCheck organiza o processo para que sua empresa se concentre nas disputas que realmente valem."
              />

              <ul className="grid gap-3 sm:grid-cols-2">
                {benefits.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-start gap-2.5 rounded-[10px] border border-[#E7DED0] bg-[#FAFAF8] px-4 py-3 text-sm text-[#374151]"
                  >
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#047857]" />
                    {benefit}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ── 7. PLANOS ── */}
        <section id="precos" className="border-y border-[#D8E0D4] bg-[#ECF5EA] px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <SectionHeading
              eyebrow="Planos"
              title="Escolha o plano para o volume de editais da sua empresa."
              description="Comece no teste grátis, valide o fluxo com editais reais e evolua conforme sua demanda."
            />

            <div className="mt-10">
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
                  teamSeats: plan.teamSeats,
                }))}
                currentPlanKey={null}
              />
            </div>

            {pricingFootnote && (
              <p className="mt-4 text-sm leading-6 text-[#4B5563]">{pricingFootnote}</p>
            )}
          </div>
        </section>

        {/* ── 8. FAQ ── */}
        <section id="faq" className="px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <SectionHeading
              eyebrow="Perguntas frequentes"
              title="Antes de começar."
              description="Respostas diretas sobre o que o LicitaCheck faz e o que fica com a sua empresa."
            />

            <div className="mt-10 grid gap-4 lg:grid-cols-2">
              {faqs.map((faq) => (
                <div
                  key={faq.question}
                  className="rounded-[10px] border border-[#E7DED0] bg-white p-5 shadow-sm"
                >
                  <p className="flex items-start gap-2 text-base font-semibold text-[#111827]">
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#B45309]" />
                    {faq.question}
                  </p>
                  <p className="mt-3 text-sm leading-7 text-[#4B5563]">{faq.answer}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── 9. CTA FINAL ── */}
        <section className="px-4 pb-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-5xl rounded-[14px] border border-[#F59E0B]/35 bg-[#07111F] px-6 py-12 text-center text-white shadow-[0_28px_70px_-42px_rgba(17,24,39,0.9)] sm:px-10">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Comece a analisar editais com mais velocidade e menos risco.
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-[#D6DEE8]">
              Organize sua rotina de licitações e priorize as oportunidades que realmente
              merecem atenção.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className="h-12 gap-2 bg-[#F59E0B] px-8 text-[#111827] hover:bg-[#FBBF24]"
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
                className="h-12 border-white/25 bg-white/5 px-8 text-white hover:bg-white/10 hover:text-white"
              >
                <a href={publicWhatsappUrl} target="_blank" rel="noreferrer">
                  Falar no WhatsApp {publicWhatsappDisplay}
                </a>
              </Button>
            </div>
            <p className="mt-4 text-sm text-[#AEBBCC]">Teste grátis por 7 dias. Sem compromisso.</p>
            <p className="mt-3 text-xs text-[#64748B]">{publicCompanyName}</p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Componentes
// ---------------------------------------------------------------------------

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="max-w-3xl">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B45309]">
        {eyebrow}
      </p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#111827] sm:text-4xl">
        {title}
      </h2>
      <p className="mt-4 text-base leading-8 text-[#4B5563]">{description}</p>
    </div>
  );
}

function PainSolutionCard({
  icon: Icon,
  title,
  description,
  solution,
}: {
  icon: typeof FileSearch;
  title: string;
  description: string;
  solution: string;
}) {
  return (
    <article className="rounded-[10px] border border-[#E7DED0] bg-white p-5 shadow-sm">
      <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[#FFF7ED] text-[#B45309]">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[#111827]">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-[#6B7280]">{description}</p>
      <div className="mt-4 flex items-start gap-2 rounded-[8px] bg-[#ECFDF5] px-3 py-2.5">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#047857]" />
        <p className="text-sm font-medium text-[#065F46]">{solution}</p>
      </div>
    </article>
  );
}

function ModuleCard({
  icon: Icon,
  label,
  description,
}: {
  icon: typeof FileSearch;
  label: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-[10px] border border-[#E7DED0] bg-white p-4 shadow-sm">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-[#EFF6FF] text-[#1D4ED8]">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <p className="text-sm font-semibold text-[#111827]">{label}</p>
        <p className="mt-1 text-xs leading-5 text-[#6B7280]">{description}</p>
      </div>
    </div>
  );
}

function DemoPanel({ opportunity }: { opportunity: LandingFeaturedOpportunity }) {
  const isReal = opportunity.mode === "real";

  return (
    <div className="rounded-[14px] border border-white/12 bg-white/[0.06] p-4 shadow-[0_28px_80px_-48px_rgba(0,0,0,0.95)] backdrop-blur sm:p-5">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#FDE68A]">
            {opportunity.badge}
          </p>
          <p className="mt-1 text-sm text-[#D6DEE8]">
            {isReal ? "Dados públicos capturados do radar" : "Exemplo visual, sem dados reais"}
          </p>
        </div>
        <span className="rounded-full bg-[#ECFDF5] px-3 py-1 text-[11px] font-semibold text-[#047857]">
          {opportunity.status}
        </span>
      </div>

      <div className="mt-4 rounded-[10px] bg-[#F8FAFC] p-4 text-[#111827]">
        <p className="text-sm font-semibold">{opportunity.title}</p>
        <p className="mt-1 line-clamp-3 text-xs leading-5 text-[#6B7280]">
          {opportunity.objectSummary}
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {isReal ? (
            <>
              <MiniMetric label="Órgão" value={opportunity.agency} />
              <MiniMetric label="Local" value={opportunity.location} />
              <MiniMetric label="Valor estimado" value={opportunity.estimatedValue} />
              <MiniMetric label="Prazo" value={opportunity.deadline} />
              <MiniMetric label="Modalidade" value={opportunity.modality} />
              <MiniMetric label="Origem" value={opportunity.origin} />
            </>
          ) : (
            <>
              <MiniMetric label="Decisão" value={opportunity.decision} tone="green" />
              <MiniMetric label="Valor estimado" value={opportunity.estimatedValue} />
              <MiniMetric label="Risco" value={opportunity.risk} tone="amber" />
              <MiniMetric label="Prazo" value={opportunity.deadline} />
            </>
          )}
        </div>

        {isReal ? (
          <div className="mt-4 rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] p-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
              Próxima etapa
            </p>
            <p className="mt-1 text-sm font-medium text-[#111827]">
              Analisar edital e conferir a origem oficial antes de participar.
            </p>
            {opportunity.officialUrl ? (
              <Button
                asChild
                size="sm"
                className="mt-3 h-9 bg-[#111827] text-white hover:bg-[#1F2937]"
              >
                <a href={opportunity.officialUrl} target="_blank" rel="noreferrer">
                  Ver origem oficial
                </a>
              </Button>
            ) : null}
            <p className="mt-3 text-xs leading-5 text-[#475569]">
              Dados públicos. Consulte sempre a origem oficial antes de participar.
            </p>
          </div>
        ) : (
          <div className="mt-4 rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED] p-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#B45309]">
              Habilitação
            </p>
            <p className="mt-1 text-sm font-medium text-[#111827]">
              {opportunity.qualification}
            </p>
            <p className="mt-3 text-xs leading-5 text-[#92400E]">
              Exemplo visual. Não representa uma oportunidade real.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function MiniMetric({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "neutral" | "green" | "amber";
}) {
  const valueClassName =
    tone === "green"
      ? "text-[#047857]"
      : tone === "amber"
        ? "text-[#B45309]"
        : "text-[#111827]";

  return (
    <div className="rounded-[8px] border border-[#E5E7EB] bg-white px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
        {label}
      </p>
      <p className={`mt-1 text-sm font-semibold ${valueClassName}`}>{value}</p>
    </div>
  );
}

function AnalysisExample() {
  return (
    <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
      <div className="rounded-[14px] border border-white/10 bg-[#F8FAFC] p-5 text-[#111827]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#B45309]">
              Exemplo de análise
            </p>
            <h3 className="mt-2 text-xl font-semibold">Pregão Eletrônico — Equipamentos de TI</h3>
          </div>
          <span className="rounded-full bg-[#DCFCE7] px-3 py-1 text-[11px] font-semibold text-[#166534]">
            ANÁLISE PRONTA
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <MiniMetric label="Decisão" value="PARTICIPAR" tone="green" />
          <MiniMetric label="Valor estimado" value="R$ 148.000,00" />
          <MiniMetric label="Aderência" value="Alta" tone="green" />
          <MiniMetric label="Risco" value="Médio" tone="amber" />
          <MiniMetric label="Habilitação" value="Atenção em atestado técnico" tone="amber" />
          <MiniMetric label="Prazo da disputa" value="08/05/2026 às 08:00" />
        </div>
      </div>

      <div className="grid gap-4">
        <div className="rounded-[14px] border border-white/10 bg-[#FFF7ED] p-5 text-[#111827]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#B45309]">
            Riscos encontrados
          </p>
          <ul className="mt-4 space-y-3 text-sm font-medium text-[#374151]">
            <li className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
              Atestado de capacidade técnica exigido
            </li>
            <li className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
              Prazo de entrega curto — 15 dias corridos
            </li>
            <li className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
              Conferir validade das certidões antes da sessão
            </li>
          </ul>
        </div>

        <div className="rounded-[14px] border border-white/10 bg-[#ECFDF5] p-5 text-[#111827]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#047857]">
            Próxima ação
          </p>
          <p className="mt-3 text-base font-semibold leading-7">
            Separar documentação e validar fornecedor antes da disputa.
          </p>
        </div>
      </div>
    </div>
  );
}

function StepCard({
  number,
  title,
  description,
}: {
  number: string;
  title: string;
  description: string;
}) {
  return (
    <article className="rounded-[12px] border border-[#E7DED0] bg-white p-6 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B45309]">
        Passo {number}
      </p>
      <h3 className="mt-4 text-xl font-semibold text-[#111827]">{title}</h3>
      <p className="mt-3 text-sm leading-7 text-[#4B5563]">{description}</p>
    </article>
  );
}
