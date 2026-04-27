import Link from "next/link";
import { unstable_cache } from "next/cache";
import {
  ArrowRight,
  ChevronRight,
} from "lucide-react";

import { PricingGrid } from "@/components/public/pricing-grid";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { ManagedHtmlContent } from "@/components/public/managed-html-content";
import { Button } from "@/components/ui/button";
import { getPublishedManagedPageHtml } from "@/server/admin/managed-page-service";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import { prisma } from "@/server/db";
import { DEFAULT_SITE_SETTINGS } from "@/server/settings/default-site-settings";

export const dynamic = "force-dynamic";

const getLandingPlans = unstable_cache(
  async () => {
    const plans = await prisma.plan.findMany({
      where: {
        isActive: true
      },
      orderBy: {
        displayOrder: "asc"
      }
    }).catch(() => []);

    if (plans.length > 0) {
      return plans;
    }

    return PLAN_CATALOG.map((plan, index) => ({
        id: `fallback-${plan.key}`,
        displayOrder: index,
        isActive: true,
        ...plan,
        createdAt: new Date(),
        updatedAt: new Date()
    }));
  },
  ["landing-plans"],
  { revalidate: 600 }
);

const getLandingSiteSettings = unstable_cache(
  async () => {
    const pricingFootnote = await prisma.siteSetting.findUnique({
      where: {
        key: "pricingFootnote"
      },
      select: {
        value: true
      }
    }).catch(() => null);

    return {
      pricingFootnote: pricingFootnote?.value ?? DEFAULT_SITE_SETTINGS.pricingFootnote
    };
  },
  ["landing-site-settings"],
  { revalidate: 600 }
);

const getLandingManagedPageHtml = unstable_cache(
  async () => getPublishedManagedPageHtml("landing").catch(() => null),
  ["landing-managed-page-html"],
  { revalidate: 120 }
);

const trustLogos = [
  "Grupo PA",
  "Construtora Atlas",
  "Vitta Suprimentos",
  "Norte Comercial"
];

const solutionPillars = [
  {
    title: "Busca estruturada",
    description: "Localize editais por perfil do negocio, regiao e prioridade comercial."
  },
  {
    title: "Analise objetiva",
    description: "Organize habilitacao, itens e exigencias em uma visao padronizada."
  },
  {
    title: "Validacao operacional",
    description: "Acompanhe riscos, pendencias e bloqueios antes de entrar na disputa."
  },
  {
    title: "Monitoramento continuo",
    description: "Centralize eventos de sessao, historico e status em um painel unico."
  }
];

const steps = [
  {
    number: "01",
    title: "Encontre o edital",
    description: "Use filtros por perfil da empresa, localidade e prioridade."
  },
  {
    number: "02",
    title: "Analise e valide",
    description: "Revise exigencias, riscos e pendencias em uma trilha unica."
  },
  {
    number: "03",
    title: "Participe com seguranca",
    description: "Acompanhe a sessao e execute sua estrategia com controle."
  }
];

const faqs = [
  {
    question: "O LicitaCheck substitui validacao juridica final?",
    answer:
      "Nao. A plataforma organiza contexto tecnico e operacional para decisao. A validacao juridica final segue com sua equipe."
  },
  {
    question: "Consigo usar com empresa pequena?",
    answer:
      "Sim. A estrutura atende desde operacoes enxutas ate times com maior volume de processos."
  },
  {
    question: "Existe periodo de teste?",
    answer:
      "Sim. O acesso inicial permite validar o fluxo e depois escolher o plano adequado."
  },
  {
    question: "O sistema concentra tudo em um so lugar?",
    answer:
      "Sim. Busca, analise, validacao e monitoramento ficam centralizados em uma unica operacao."
  }
];

export default async function LandingPage() {
  const [plans, siteSettings, managedPageHtml] = await Promise.all([
    getLandingPlans(),
    getLandingSiteSettings(),
    getLandingManagedPageHtml()
  ]);

  const pricingFootnote =
    typeof siteSettings.pricingFootnote === "string"
      ? siteSettings.pricingFootnote
      : DEFAULT_SITE_SETTINGS.pricingFootnote;

  const primaryCtaHref = "/register";
  const primaryCtaLabel = "Comecar agora";

  if (managedPageHtml) {
    return (
      <div className="min-h-screen bg-[#040A17] text-[#E2E8F0]">
        <SiteHeader />
        <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8">
          <ManagedHtmlContent html={managedPageHtml} />
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#040A17] text-[#E2E8F0]">
      <SiteHeader />

      <main>
        <section className="w-full px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pb-20 lg:pt-20">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div>
              <p className="inline-flex items-center rounded-full border border-[#1E3A8A] bg-[#0B1A36] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#93C5FD]">
                Plataforma de gestao licitatoria
              </p>
              <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl">
                Decida melhor quais licitacoes valem a sua operacao
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-8 text-[#CBD5E1]">
                O Licitacheck organiza busca, analise, validacao e monitoramento para sua equipe entrar com mais clareza e menos ruído.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild size="lg" className="gap-2 bg-[#1D4ED8] px-7 text-white hover:bg-[#1E40AF]">
                  <Link href={primaryCtaHref}>
                    {primaryCtaLabel}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-[#334155] bg-transparent px-7 text-[#E2E8F0] hover:bg-[#0F172A]"
                >
                  <Link href="#fluxo">Ver como funciona</Link>
                </Button>
              </div>
            </div>

            <div className="rounded-3xl border border-[#24324D] bg-[#081225] p-5 shadow-[0_24px_60px_-40px_rgba(2,6,23,0.95)] sm:p-6">
              <div className="flex items-center justify-between border-b border-[#1E293B] pb-4">
                <p className="text-sm font-semibold text-[#E2E8F0]">Painel operacional</p>
                <span className="rounded-full bg-[#ECFDF3] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
                  Atualizado agora
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Metric label="Editais ativos" value="38" />
                <Metric label="Analises no dia" value="12" />
                <Metric label="Risco alto" value="04" />
              </div>

              <div className="mt-4 rounded-2xl border border-[#1E293B] bg-[#0B162E] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
                  Processos priorizados
                </p>
                <div className="mt-3 space-y-2.5">
                  <MockRow title="Pregao 042/2026 - Material hospitalar" status="Pronto para disputa" statusTone="good" />
                  <MockRow title="Pregao 087/2026 - Equipamentos de TI" status="Revisar habilitacao" statusTone="warn" />
                  <MockRow title="Pregao 019/2026 - Servicos continuados" status="Aguardando sessao" statusTone="neutral" />
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-[#1E293B] bg-[#0B162E] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
                  Progresso semanal
                </p>
                <div className="mt-4 flex h-20 items-end gap-2">
                  {[36, 58, 44, 69, 52, 78, 66].map((height, index) => (
                    <div key={String(index)} className="flex-1 rounded-t-md bg-[#3B82F6]" style={{ height: `${height}%` }} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-[#1F2A44] bg-[#071226] px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-sm font-medium text-[#CBD5E1]">
              Desenvolvido para empresas que atuam com licitacoes publicas
            </p>
            <div className="flex flex-wrap gap-2.5">
              {trustLogos.map((logo) => (
                <span key={logo} className="rounded-full border border-[#334155] bg-[#0B162E] px-3 py-1 text-xs font-semibold text-[#CBD5E1]">
                  {logo}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="w-full border-y border-[#1F2A44] bg-[#071226] px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#93C5FD]">Plataforma</p>
            <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Uma operacao mais executiva do radar ate a disputa
            </h2>
            <p className="mt-4 max-w-3xl text-lg leading-8 text-[#CBD5E1]">
              Em vez de espalhar informacao, o Licitacheck organiza a jornada em blocos claros para decidir rapido e operar com disciplina.
            </p>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {solutionPillars.map((pillar) => (
                <div key={pillar.title} className="rounded-2xl border border-[#1F2A44] bg-[#0B162E] p-5">
                  <p className="font-semibold text-white">{pillar.title}</p>
                  <p className="mt-2 text-sm leading-7 text-[#CBD5E1]">{pillar.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="fluxo" className="w-full border-y border-[#1F2A44] bg-[#071226] px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#93C5FD]">Como funciona</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Fluxo simples em tres etapas
            </h2>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {steps.map((step) => (
                <div key={step.number} className="rounded-2xl border border-[#1F2A44] bg-[#0B162E] p-6">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
                    Etapa {step.number}
                  </p>
                  <p className="mt-3 text-xl font-semibold text-white">{step.title}</p>
                  <p className="mt-2 text-sm leading-7 text-[#CBD5E1]">{step.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="precos" className="w-full border-y border-[#1F2A44] bg-[#071226] px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#93C5FD]">Planos</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Estrutura de planos para cada momento da operacao
            </h2>
            <p className="mt-4 max-w-3xl text-lg leading-8 text-[#CBD5E1]">
              Comece com o nivel ideal para seu time e amplie conforme o volume de licitacoes.
            </p>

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
                  teamSeats: plan.teamSeats
                }))}
                currentPlanKey={null}
                theme="dark"
              />
            </div>

            {pricingFootnote && (
              <p className="mt-4 text-sm leading-6 text-[#94A3B8]">{pricingFootnote}</p>
            )}
          </div>
        </section>

        <section id="faq" className="w-full px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#93C5FD]">FAQ</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Perguntas frequentes
            </h2>

            <div className="mt-10 grid gap-4 lg:grid-cols-2">
              {faqs.map((faq) => (
                <div key={faq.question} className="rounded-2xl border border-[#1F2A44] bg-[#0B162E] p-6 shadow-sm">
                  <p className="flex items-center gap-2 text-base font-semibold text-white">
                    <ChevronRight className="h-4 w-4 text-[#60A5FA]" />
                    {faq.question}
                  </p>
                  <p className="mt-3 text-sm leading-7 text-[#CBD5E1]">{faq.answer}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="w-full px-4 pb-24 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-5xl rounded-3xl border border-[#1E3A8A] bg-gradient-to-br from-[#0A1328] via-[#0D1A37] to-[#112A57] px-6 py-12 text-center shadow-[0_24px_52px_-30px_rgba(2,6,23,0.95)] sm:px-10">
            <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Participe apenas das licitacoes que fazem sentido
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-[#CBD5E1]">
              Mais controle, mais seguranca e mais clareza para decidir melhor.
            </p>
            <div className="mt-8">
              <Button asChild size="lg" className="gap-2 bg-[#1D4ED8] px-8 text-white hover:bg-[#1E40AF]">
                <Link href={primaryCtaHref}>
                  {primaryCtaLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#1F2A44] bg-[#0B162E] px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#94A3B8]">{label}</p>
      <p className="mt-1 text-lg font-semibold text-[#E2E8F0]">{value}</p>
    </div>
  );
}

function MockRow({
  title,
  status,
  statusTone
}: {
  title: string;
  status: string;
  statusTone: "good" | "warn" | "neutral";
}) {
  const toneClass =
    statusTone === "good"
      ? "bg-[#ECFDF3] text-[#15803D]"
      : statusTone === "warn"
        ? "bg-[#FEF3C7] text-[#B45309]"
        : "bg-[#1E293B] text-[#CBD5E1]";

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1F2A44] bg-[#0A1428] px-3 py-2">
      <p className="line-clamp-1 text-xs font-medium text-[#CBD5E1]">{title}</p>
      <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ${toneClass}`}>
        {status}
      </span>
    </div>
  );
}
