import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Compass,
  FileCheck2,
  LineChart,
  SearchCheck,
  Shield,
  Zap,
  Target,
  ChevronDown,
} from "lucide-react";

import { PricingGrid } from "@/components/public/pricing-grid";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { listPlans, getSiteSettings } from "@/server/billing/plan-service";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import { DEFAULT_SITE_SETTINGS } from "@/server/settings/default-site-settings";

export const dynamic = "force-dynamic";

const problems = [
  {
    title: "Oportunidades perdidas por falta de triagem",
    description:
      "Times comerciais entram em editais sem critério, desperdiçando energia em disputas sem potencial real.",
  },
  {
    title: "Risco documental identificado tarde demais",
    description:
      "Pendências de habilitação aparecem apenas na fase final, quando o custo de correção já é alto.",
  },
  {
    title: "Análise de concorrência manual e lenta",
    description:
      "Verificar histórico de competidores exige horas em múltiplas bases públicas sem consolidação.",
  },
  {
    title: "Decisão de entrada sem contexto de mercado",
    description:
      "Sem referência de preço e histórico PNCP, é difícil saber se o edital vale o esforço.",
  },
];

const steps = [
  {
    number: "01",
    icon: Compass,
    title: "Encontrar",
    description:
      "Use o Radar tático para filtrar licitações por UF, cidade e modalidade. Favorite e importe com um clique.",
  },
  {
    number: "02",
    icon: FileCheck2,
    title: "Avaliar",
    description:
      "Suba o edital e extraia objeto, itens, habilitação e sinais de risco em minutos, sem formulário longo.",
  },
  {
    number: "03",
    icon: Target,
    title: "Agir",
    description:
      "Decida entrar, recuar ou priorizar com contexto comercial claro, histórico PNCP e trilha de justificativas.",
  },
];

const benefits = [
  {
    icon: Zap,
    title: "Decisão mais rápida",
    description: "Reduza o ciclo de triagem de dias para minutos sem perder contexto comercial.",
  },
  {
    icon: Shield,
    title: "Menos risco documental",
    description: "Identifique inconsistências de habilitação e sinais de alerta antes da disputa.",
  },
  {
    icon: SearchCheck,
    title: "Inteligência competitiva",
    description: "Cruze CNPJ de concorrentes com PNCP, CEIS e TCU em um único fluxo.",
  },
  {
    icon: LineChart,
    title: "Ancoragem de preço real",
    description: "Compare atas e homologações para posicionar sua proposta com dados de mercado.",
  },
];

const modules = [
  {
    icon: Compass,
    title: "Radar tático",
    description: "Busca e recorte de licitações com importação imediata para revisão.",
  },
  {
    icon: FileCheck2,
    title: "Leitura comercial",
    description: "Estrutura objeto, lotes e habilitação para decisão de entrada objetiva.",
  },
  {
    icon: LineChart,
    title: "Mercado por PNCP",
    description: "Referências de ata e homologação para posicionamento de preço.",
  },
  {
    icon: SearchCheck,
    title: "Auditoria documental",
    description: "Verificação de concorrentes em bases públicas para reduzir risco.",
  },
];

const faqs = [
  {
    question: "O LicitaCheck substitui análise jurídica humana?",
    answer:
      "Não. A plataforma apoia a leitura operacional e comercial do edital. A validação jurídica final permanece com sua equipe especializada.",
  },
  {
    question: "A plataforma consulta dados públicos reais?",
    answer:
      "Sim. Integração direta com PNCP, CEIS, CNEP e TCU para consolidar informações em um único fluxo.",
  },
  {
    question: "Posso usar para análise de concorrentes?",
    answer:
      "Sim. O módulo de auditoria documental cruza CNPJ de competidores com bases públicas para avaliação de risco.",
  },
  {
    question: "É voltado apenas para grandes empresas?",
    answer:
      "Não. O LicitaCheck foi pensado para equipes de qualquer porte que participam de licitações e precisam de agilidade na triagem.",
  },
  {
    question: "Como funciona o período de teste?",
    answer:
      "Você tem 7 dias com acesso ao Radar e até 5 revisões de oportunidade sem informar cartão de crédito.",
  },
  {
    question: "O checkout é integrado à plataforma?",
    answer:
      "Sim. Upgrade via Mercado Pago com webhook para sincronização automática do plano sem intervenção manual.",
  },
];

const trustSignals = [
  "Integração com PNCP",
  "Consulta a bases públicas",
  "Checklist automático do edital",
  "Histórico de atas e homologações",
  "Camada assistida por IA",
];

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
        updatedAt: new Date(),
      }))
    ),
    getSiteSettings().catch(() => DEFAULT_SITE_SETTINGS),
  ]);

  const pricingFootnote =
    typeof siteSettings.pricingFootnote === "string"
      ? siteSettings.pricingFootnote
      : DEFAULT_SITE_SETTINGS.pricingFootnote;

  const heroCta = currentUser ? "/dashboard" : "/register";
  const heroCtaLabel = currentUser ? "Ir para operação" : "Teste grátis por 7 dias";

  return (
    <div className="min-h-screen bg-white text-[#0B0F1A]">
      <SiteHeader isAuthenticated={Boolean(currentUser)} />

      <main>
        {/* ── Hero ── */}
        <section className="w-full px-4 pb-20 pt-20 sm:px-6 lg:px-8 lg:pt-28">
          <div className="mx-auto max-w-6xl">
            <div className="grid gap-16 lg:grid-cols-[1fr_440px] lg:items-center">
              {/* Left */}
              <div className="space-y-8">
                <div className="space-y-5">
                  <h1 className="max-w-2xl text-5xl font-bold leading-[1.06] tracking-tight text-[#0B0F1A] sm:text-6xl">
                    Descubra se uma licitação vale a pena{" "}
                    <span className="text-[#2563EB]">antes de entrar</span>
                  </h1>
                  <p className="max-w-xl text-lg leading-8 text-[#475467]">
                    Verifique concorrentes por CNPJ, audite documentos de habilitação e reduza risco
                    documental em um único fluxo operacional.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button
                    asChild
                    size="lg"
                    className="gap-2 bg-[#2563EB] px-6 text-white hover:bg-[#1D4ED8]"
                  >
                    <Link href={heroCta}>
                      {heroCtaLabel}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="border-[#E5E7EB] px-6 text-[#0B0F1A] hover:bg-[#F5F7FA]"
                  >
                    <Link href="#fluxo">Ver como funciona</Link>
                  </Button>
                </div>

                <ul className="space-y-2.5">
                  {[
                    "Decisão de entrada mais rápida",
                    "Menos risco documental",
                    "Pipeline comercial organizado",
                  ].map((benefit) => (
                    <li key={benefit} className="flex items-center gap-2.5 text-sm text-[#475467]">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
                      {benefit}
                    </li>
                  ))}
                </ul>

                <p className="text-xs text-[#9CA3AF]">
                  Sem cartão no período de teste · 7 dias gratuitos
                </p>
              </div>

              {/* Right – product preview card */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-[#F5F7FA] p-6 shadow-sm">
                <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
                  Painel operacional
                </p>
                <div className="space-y-3">
                  <PreviewRow
                    status="ok"
                    label="Edital analisado"
                    meta="Pregão · São Paulo · SP"
                  />
                  <PreviewRow
                    status="warn"
                    label="Sinal de risco identificado"
                    meta="Habilitação · Verificar"
                  />
                  <PreviewRow
                    status="ok"
                    label="Concorrente auditado"
                    meta="CNPJ cruzado com PNCP"
                  />
                  <PreviewRow
                    status="ok"
                    label="Referência de preço"
                    meta="Ata homologada · 2024"
                  />
                </div>
                <div className="mt-5 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9CA3AF]">
                    Decisão
                  </p>
                  <p className="mt-1 text-base font-semibold text-[#0B0F1A]">
                    Entrar com cautela
                  </p>
                  <p className="mt-0.5 text-xs text-[#475467]">
                    Risco documental moderado · Verificar habilitação antes da disputa.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Trust strip ── */}
        <section className="border-y border-[#E5E7EB] bg-[#F5F7FA] px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
              {trustSignals.map((signal) => (
                <span
                  key={signal}
                  className="flex items-center gap-2 text-sm font-medium text-[#475467]"
                >
                  <BadgeCheck className="h-4 w-4 text-[#2563EB]" />
                  {signal}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ── Problem ── */}
        <section className="w-full px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                O problema
              </p>
              <h2 className="text-4xl font-bold tracking-tight text-[#0B0F1A]">
                Por que equipes comerciais perdem oportunidades
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {problems.map((problem) => (
                <div
                  key={problem.title}
                  className="rounded-2xl border border-[#E5E7EB] bg-[#F5F7FA] p-6"
                >
                  <p className="mb-2 font-semibold leading-snug text-[#0B0F1A]">{problem.title}</p>
                  <p className="text-sm leading-7 text-[#475467]">{problem.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── How it works ── */}
        <section
          id="fluxo"
          className="w-full border-y border-[#E5E7EB] bg-[#F5F7FA] px-4 py-20 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Como funciona
              </p>
              <h2 className="text-4xl font-bold tracking-tight text-[#0B0F1A]">
                Da identificação do edital à decisão em minutos
              </h2>
            </div>

            <div className="grid gap-8 lg:grid-cols-3">
              {steps.map((step) => (
                <div key={step.number} className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#9CA3AF]">
                      {step.number}
                    </span>
                    <div className="h-px flex-1 bg-[#E5E7EB]" />
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EFF6FF]">
                    <step.icon className="h-5 w-5 text-[#2563EB]" />
                  </div>
                  <p className="text-xl font-bold text-[#0B0F1A]">{step.title}</p>
                  <p className="text-sm leading-7 text-[#475467]">{step.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Benefits ── */}
        <section className="w-full px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Resultados
              </p>
              <h2 className="text-4xl font-bold tracking-tight text-[#0B0F1A]">
                O que muda quando o fluxo está no lugar certo
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {benefits.map((benefit) => (
                <div
                  key={benefit.title}
                  className="rounded-2xl border border-[#E5E7EB] p-6 transition-shadow hover:shadow-sm"
                >
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF]">
                    <benefit.icon className="h-5 w-5 text-[#2563EB]" />
                  </div>
                  <p className="mb-2 font-semibold text-[#0B0F1A]">{benefit.title}</p>
                  <p className="text-sm leading-7 text-[#475467]">{benefit.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Modules ── */}
        <section
          id="produto"
          className="w-full border-y border-[#E5E7EB] bg-[#F5F7FA] px-4 py-20 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Produto
              </p>
              <h2 className="text-4xl font-bold tracking-tight text-[#0B0F1A]">
                Quatro módulos, um fluxo único
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {modules.map((mod, i) => (
                <div
                  key={mod.title}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-6 transition-shadow hover:shadow-sm"
                >
                  <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
                    {String(i + 1).padStart(2, "0")}
                  </p>
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF]">
                    <mod.icon className="h-5 w-5 text-[#2563EB]" />
                  </div>
                  <p className="mb-1.5 font-semibold text-[#0B0F1A]">{mod.title}</p>
                  <p className="text-sm leading-6 text-[#475467]">{mod.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Pricing teaser / CTA block ── */}
        <section id="precos" className="w-full px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Planos
              </p>
              <h2 className="text-4xl font-bold tracking-tight text-[#0B0F1A]">
                Comece grátis e escale quando precisar
              </h2>
              <p className="mt-4 text-lg leading-8 text-[#475467]">
                Valide o fluxo sem cartão de crédito. Faça upgrade quando o resultado justificar.
              </p>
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
                teamSeats: plan.teamSeats,
              }))}
              currentPlanKey={currentUser?.subscription.plan.key ?? null}
            />

            {pricingFootnote && (
              <p className="mt-4 text-sm leading-6 text-[#9CA3AF]">{pricingFootnote}</p>
            )}

            <div className="mt-6 text-center">
              <Link
                href="/pricing"
                className="text-sm font-medium text-[#2563EB] underline-offset-4 hover:underline"
              >
                Ver página completa de planos →
              </Link>
            </div>
          </div>
        </section>

        {/* ── FAQ ── */}
        <section
          id="faq"
          className="w-full border-y border-[#E5E7EB] bg-[#F5F7FA] px-4 py-20 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                FAQ
              </p>
              <h2 className="text-4xl font-bold tracking-tight text-[#0B0F1A]">
                Dúvidas frequentes
              </h2>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {faqs.map((faq) => (
                <div
                  key={faq.question}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-6"
                >
                  <div className="flex items-start gap-3">
                    <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                    <div>
                      <p className="font-semibold text-[#0B0F1A]">{faq.question}</p>
                      <p className="mt-2 text-sm leading-7 text-[#475467]">{faq.answer}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Final CTA ── */}
        <section className="w-full px-4 py-24 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-4xl font-bold tracking-tight text-[#0B0F1A]">
              Comece hoje. Decida melhor amanhã.
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-lg leading-8 text-[#475467]">
              Veja como o LicitaCheck pode reduzir leitura manual, priorizar editais e apoiar sua
              decisão comercial em um único lugar.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="gap-2 bg-[#22C55E] px-8 text-white hover:bg-[#16A34A]"
              >
                <Link href={heroCta}>
                  {currentUser ? "Ir para operação" : "Começar teste grátis"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-[#E5E7EB] px-8 text-[#0B0F1A] hover:bg-[#F5F7FA]"
              >
                <Link href="/pricing">Ver planos</Link>
              </Button>
            </div>
            <p className="mt-4 text-xs text-[#9CA3AF]">
              Sem cartão no período de teste · Cancele quando quiser
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

/* ─── Sub-components ─── */

function PreviewRow({
  status,
  label,
  meta,
}: {
  status: "ok" | "warn";
  label: string;
  meta: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-4 py-3">
      <div className="flex items-center gap-3">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            status === "ok" ? "bg-[#22C55E]" : "bg-[#F59E0B]"
          }`}
        />
        <span className="text-sm font-medium text-[#0B0F1A]">{label}</span>
      </div>
      <span className="text-xs text-[#9CA3AF]">{meta}</span>
    </div>
  );
}
