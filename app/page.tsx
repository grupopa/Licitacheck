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
    title: "Entrada em editais sem critério",
    description:
      "Muitas equipes gastam tempo em oportunidades que não fecham margem, têm risco alto ou pouca chance real de ganho.",
  },
  {
    title: "Risco documental descoberto tarde",
    description:
      "Pendências de habilitação aparecem no fim do processo, quando corrigir já custa tempo, energia e competitividade.",
  },
  {
    title: "Concorrência analisada no escuro",
    description:
      "Verificar histórico de competidores em várias bases públicas manualmente é lento e quase sempre incompleto.",
  },
  {
    title: "Decisão comercial sem referência",
    description:
      "Sem PNCP, atas e homologações organizadas, fica difícil saber se vale entrar, recuar ou ajustar preço.",
  },
];

const steps = [
  {
    number: "01",
    icon: Compass,
    title: "Encontrar",
    description:
      "Filtre licitações por região, modalidade e contexto comercial para trazer só o que realmente merece atenção.",
  },
  {
    number: "02",
    icon: FileCheck2,
    title: "Avaliar",
    description:
      "Suba o edital e estruture objeto, exigências, habilitação, riscos e sinais relevantes sem leitura desorganizada.",
  },
  {
    number: "03",
    icon: Target,
    title: "Decidir",
    description:
      "Entre, descarte ou priorize com base em risco documental, contexto competitivo e referência de mercado.",
  },
];

const benefits = [
  {
    icon: Zap,
    title: "Reduza decisões erradas",
    description:
      "Evite entrar em editais que não fecham margem, têm baixa aderência ou exigem esforço sem retorno.",
  },
  {
    icon: Shield,
    title: "Evite desclassificação",
    description:
      "Identifique falhas de habilitação e sinais de alerta antes da disputa, não depois.",
  },
  {
    icon: SearchCheck,
    title: "Leia o concorrente antes da disputa",
    description:
      "Cruze CNPJ com bases públicas e tenha mais contexto para decidir onde entrar com inteligência.",
  },
  {
    icon: LineChart,
    title: "Entre com referência de mercado",
    description:
      "Use histórico PNCP, atas e homologações para apoiar preço, posicionamento e estratégia comercial.",
  },
];

const modules = [
  {
    icon: Compass,
    title: "Radar tático",
    description:
      "Busca, recorte e priorização de licitações com visão mais comercial e menos ruído operacional.",
  },
  {
    icon: FileCheck2,
    title: "Leitura de edital",
    description:
      "Estrutura objeto, lotes, exigências e habilitação para apoiar a decisão de entrada.",
  },
  {
    icon: LineChart,
    title: "Mercado por PNCP",
    description:
      "Consulta referências de ata e homologação para comparar cenários e sustentar preço.",
  },
  {
    icon: SearchCheck,
    title: "Auditoria de concorrentes",
    description:
      "Verificação documental em bases públicas para reduzir risco e ampliar contexto competitivo.",
  },
];

const faqs = [
  {
    question: "O LicitaCheck substitui análise jurídica humana?",
    answer:
      "Não. A plataforma acelera a leitura operacional, comercial e documental do edital. A validação jurídica final continua com sua equipe especializada.",
  },
  {
    question: "A plataforma consulta dados públicos reais?",
    answer:
      "Sim. O fluxo usa bases públicas como PNCP e outras fontes oficiais para consolidar informação em uma visão operacional única.",
  },
  {
    question: "Posso usar para análise de concorrentes?",
    answer:
      "Sim. O módulo de auditoria cruza CNPJ de competidores com bases públicas para ajudar na leitura de risco e contexto.",
  },
  {
    question: "É só para grandes empresas?",
    answer:
      "Não. O LicitaCheck foi pensado para equipes de qualquer porte que precisam decidir melhor e mais rápido em licitações.",
  },
  {
    question: "Como funciona o teste grátis?",
    answer:
      "Você começa com acesso inicial ao fluxo da plataforma por 7 dias, sem cartão de crédito.",
  },
  {
    question: "O upgrade é integrado?",
    answer:
      "Sim. O checkout é integrado, com sincronização automática de plano para reduzir fricção de ativação.",
  },
];

const trustSignals = [
  "Integração com PNCP",
  "Consulta a bases públicas",
  "Checklist assistido do edital",
  "Histórico de atas e homologações",
  "Camada operacional com IA",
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
  const heroCtaLabel = currentUser ? "Ir para operação" : "Começar teste grátis";

  return (
    <div className="min-h-screen bg-white text-[#0B0F1A]">
      <SiteHeader isAuthenticated={Boolean(currentUser)} />

      <main>
        <section className="w-full px-4 pb-20 pt-16 sm:px-6 lg:px-8 lg:pb-24 lg:pt-24">
          <div className="mx-auto max-w-6xl">
            <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_460px] lg:items-center">
              <div className="space-y-8">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-[#2563EB]">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  Inteligência para decisão em licitações
                </div>

                <div className="space-y-5">
                  <h1 className="max-w-3xl text-4xl font-bold leading-[1.04] tracking-tight text-[#0B0F1A] sm:text-5xl lg:text-6xl">
                    Evite entrar em licitações erradas.{" "}
                    <span className="text-[#2563EB]">
                      Decida com dados antes da disputa.
                    </span>
                  </h1>

                  <p className="max-w-2xl text-lg leading-8 text-[#475467]">
                    Analise concorrentes por CNPJ, identifique riscos documentais e valide se o edital
                    realmente vale a pena — antes de investir tempo, equipe e dinheiro.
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

                <ul className="grid gap-3 sm:grid-cols-3 sm:gap-4">
                  {[
                    "Triagem mais rápida",
                    "Menos risco documental",
                    "Decisão comercial mais segura",
                  ].map((benefit) => (
                    <li
                      key={benefit}
                      className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 text-sm text-[#475467]"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>

                <p className="text-xs text-[#98A2B3]">
                  7 dias grátis · Sem cartão no período de teste
                </p>
              </div>

              <div className="rounded-3xl border border-[#E5E7EB] bg-[#F8FAFC] p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#98A2B3]">
                    Painel de decisão
                  </p>
                  <span className="rounded-full bg-[#ECFDF3] px-2.5 py-1 text-[11px] font-semibold text-[#16A34A]">
                    Operação ativa
                  </span>
                </div>

                <div className="mt-5 space-y-3">
                  <PreviewRow
                    status="ok"
                    label="Edital estruturado"
                    meta="Objeto, itens e exigências"
                  />
                  <PreviewRow
                    status="warn"
                    label="Risco documental moderado"
                    meta="Habilitação pede revisão"
                  />
                  <PreviewRow
                    status="ok"
                    label="Concorrente auditado"
                    meta="CNPJ cruzado em bases públicas"
                  />
                  <PreviewRow
                    status="ok"
                    label="Referência de mercado"
                    meta="Ata homologada localizada"
                  />
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <MiniStat
                    label="Compatibilidade"
                    value="Alta"
                    tone="good"
                  />
                  <MiniStat
                    label="Risco"
                    value="Moderado"
                    tone="warn"
                  />
                </div>

                <div className="mt-5 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#98A2B3]">
                    Decisão recomendada
                  </p>
                  <p className="mt-1 text-lg font-semibold text-[#0B0F1A]">
                    Decisão: ENTRAR
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#16A34A]">
                    Margem estimada viável · Concorrência controlada
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[#475467]">
                    Validar documentação final antes da disputa e seguir com prioridade média-alta.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-[#E5E7EB] bg-[#F8FAFC] px-4 py-5 sm:px-6 lg:px-8">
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

        <section className="w-full px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                O problema
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B0F1A] sm:text-4xl">
                O custo de decidir no escuro
              </h2>
              <p className="mt-4 text-lg leading-8 text-[#475467]">
                Em licitações, entrar errado custa leitura, energia comercial e margem. O LicitaCheck
                organiza o contexto antes da decisão.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {problems.map((problem) => (
                <div
                  key={problem.title}
                  className="rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-6"
                >
                  <p className="mb-2 font-semibold leading-snug text-[#0B0F1A]">
                    {problem.title}
                  </p>
                  <p className="text-sm leading-7 text-[#475467]">
                    {problem.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="fluxo"
          className="w-full border-y border-[#E5E7EB] bg-[#F8FAFC] px-4 py-20 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Como funciona
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B0F1A] sm:text-4xl">
                Um fluxo simples para decidir melhor
              </h2>
              <p className="mt-4 text-lg leading-8 text-[#475467]">
                O sistema foi desenhado para reduzir ruído e acelerar a triagem comercial.
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-3">
              {steps.map((step) => (
                <div key={step.number} className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#98A2B3]">
                      {step.number}
                    </span>
                    <div className="h-px flex-1 bg-[#E5E7EB]" />
                  </div>

                  <div className="mt-5 flex h-11 w-11 items-center justify-center rounded-xl bg-[#EFF6FF]">
                    <step.icon className="h-5 w-5 text-[#2563EB]" />
                  </div>

                  <p className="mt-5 text-xl font-bold text-[#0B0F1A]">{step.title}</p>
                  <p className="mt-2 text-sm leading-7 text-[#475467]">{step.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="w-full px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Resultados
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B0F1A] sm:text-4xl">
                O que muda quando a decisão vem com contexto
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {benefits.map((benefit) => (
                <div
                  key={benefit.title}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-6 transition-shadow hover:shadow-sm"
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

        <section
          id="produto"
          className="w-full border-y border-[#E5E7EB] bg-[#F8FAFC] px-4 py-20 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Produto
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B0F1A] sm:text-4xl">
                Quatro módulos em um fluxo operacional
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {modules.map((mod, i) => (
                <div
                  key={mod.title}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-6 transition-shadow hover:shadow-sm"
                >
                  <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#98A2B3]">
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

        <section id="precos" className="w-full px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                Planos
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B0F1A] sm:text-4xl">
                Comece validando o fluxo. Escale quando fizer sentido.
              </h2>
              <p className="mt-4 text-lg leading-8 text-[#475467]">
                Entre sem fricção, teste a operação e faça upgrade quando o resultado justificar.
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
              <p className="mt-4 text-sm leading-6 text-[#98A2B3]">{pricingFootnote}</p>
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

        <section
          id="faq"
          className="w-full border-y border-[#E5E7EB] bg-[#F8FAFC] px-4 py-20 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-6xl">
            <div className="mb-12 max-w-2xl">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                FAQ
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B0F1A] sm:text-4xl">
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

        <section className="w-full px-4 py-24 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl rounded-3xl border border-[#E5E7EB] bg-[#F8FAFC] px-6 py-12 text-center sm:px-10">
            <h2 className="text-3xl font-bold tracking-tight text-[#0B0F1A] sm:text-4xl">
              Decida melhor antes de disputar.
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-[#475467]">
              Organize a leitura do edital, analise concorrentes com mais contexto e entre só nas
              oportunidades que realmente fazem sentido para a sua operação.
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
                className="border-[#E5E7EB] px-8 text-[#0B0F1A] hover:bg-white"
              >
                <Link href="/pricing">Ver planos</Link>
              </Button>
            </div>

            <p className="mt-4 text-xs text-[#98A2B3]">
              Sem cartão no período de teste · Cancele quando quiser
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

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
      <span className="text-xs text-[#98A2B3]">{meta}</span>
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "good" | "warn";
}) {
  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#98A2B3]">
        {label}
      </p>
      <p
        className={`mt-1 text-sm font-semibold ${
          tone === "good" ? "text-[#16A34A]" : "text-[#D97706]"
        }`}
      >
        {value}
      </p>
    </div>
  );
}