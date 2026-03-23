import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  Compass,
  FileCheck2,
  LineChart,
  SearchCheck,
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

const tacticalStats = [
  {
    value: "14.204",
    label: "editais rastreados em janelas recentes"
  },
  {
    value: "95%",
    label: "aderencia media na leitura por perfil"
  },
  {
    value: "< 2 min",
    label: "tempo para abrir revisao apos achar edital"
  },
  {
    value: "7 dias",
    label: "entrada gratis com Radar e 5 revisoes"
  }
] as const;

const arsenalModules = [
  {
    icon: Compass,
    title: "Radar de alta frequencia",
    description:
      "Filtre por UF, cidade e modalidade, favorite licitacoes e importe para revisao com um clique."
  },
  {
    icon: FileCheck2,
    title: "Leitura de edital",
    description:
      "Upload-first para extrair objeto, itens, lotes, habilitacao e sinais de esclarecimento sem formulario longo."
  },
  {
    icon: SearchCheck,
    title: "Diligencia de competidor",
    description:
      "Cruze CNPJ com PNCP, CEIS/CNEP e TCU para reduzir risco documental antes de decidir acao."
  },
  {
    icon: LineChart,
    title: "Mercado real por PNCP",
    description:
      "Compare familias equivalentes, atas e homologacoes para ancorar preco e posicionamento comercial."
  }
] as const;

const commandEvents = [
  {
    time: "09:07",
    title: "Alerta de oportunidade",
    description: "Pregao identificado no seu recorte de cidade e modalidade."
  },
  {
    time: "09:10",
    title: "Importacao concluida",
    description: "Analise criada com dados basicos e pronto para upload de edital."
  },
  {
    time: "09:17",
    title: "Leitura automatica",
    description: "Objeto, lotes e riscos iniciais estruturados para decisao de entrada."
  },
  {
    time: "09:23",
    title: "Status executivo",
    description: "Priorizar, entrar com cautela ou nao priorizar com trilha de justificativas."
  }
] as const;

const testimonials = [
  {
    quote:
      "Saimos do filtro manual no e-mail para um fluxo objetivo de triagem. O Radar reduziu ruído e melhorou a priorizacao da equipe.",
    author: "Coordenacao Comercial",
    company: "Distribuidora Setor Publico"
  },
  {
    quote:
      "A combinacao de leitura de edital com historico PNCP acelerou nossa decisao de entrar ou recuar antes de gastar energia juridica.",
    author: "Diretoria de Licitacoes",
    company: "Grupo Tecnico Regional"
  },
  {
    quote:
      "Com checkout integrado, o cliente testa rapido e ja migra para plano pago sem depender de ajuste manual no admin.",
    author: "Operacoes de Produto",
    company: "Equipe LicitaCheck"
  }
] as const;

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
        <section className="mx-auto max-w-[1240px] px-4 pt-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
            <div className="inline-flex items-center gap-2">
              <BadgeCheck className="h-4 w-4" />
              Monitor de mercado ativo com fluxo comercial de ponta a ponta
            </div>
            <span className="rounded-full border border-primary/20 bg-white/70 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em]">
              Free 7 dias disponivel
            </span>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1240px] gap-8 px-4 pb-10 pt-6 sm:px-6 lg:grid-cols-[1.06fr_0.94fr] lg:px-8 lg:pb-14 lg:pt-8">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-white/88 px-4 py-2 text-sm text-slate-700 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.42)]">
              <BadgeCheck className="h-4 w-4 text-success" />
              Decisao de entrada, risco documental e upgrade em um unico produto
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
                  {currentUser ? "Abrir painel" : "Comecar gratis agora"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/pricing">Ver planos e precos</Link>
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {marketingHighlights.slice(0, 4).map((highlight) => (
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
                  Centro de comando
                </p>
                <CardTitle className="mt-2 text-white">
                  Fluxo operacional para achar, avaliar e agir antes da concorrencia
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <CommandTile
                  icon={Compass}
                  title="Radar tatico"
                  description="Busca e recorte de licitacoes com importacao imediata para revisao."
                />
                <CommandTile
                  icon={BriefcaseBusiness}
                  title="Leitura comercial"
                  description="Objeto, lotes, habilitacao e sinais de risco para decisao de entrada."
                />
                <CommandTile
                  icon={LineChart}
                  title="Mercado por PNCP"
                  description="Ata, homologacao e familia equivalente para posicionamento de preco."
                />
                <CommandTile
                  icon={BadgeCheck}
                  title="Assinatura automatizada"
                  description="Checkout Mercado Pago com webhook para upgrade sem retrabalho operacional."
                />
              </CardContent>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2">
              {tacticalStats.map((item) => (
                <MetricCard key={item.label} value={item.value} label={item.label} />
              ))}
            </div>
          </div>
        </section>

        <section id="produto" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-3xl">
            <p className="panel-label">Produto</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Onde a operacao perde tempo e onde o LicitaCheck recupera margem
            </h2>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <ComparisonCard
              eyebrow="Modelo tradicional"
              title="Fluxo lento e sem contexto unico"
              tone="warning"
              icon={AlertTriangle}
              items={[
                "Triagem manual de edital sem prioridade comercial clara.",
                "Dependencia de conferencia espalhada em varias abas e planilhas.",
                "Decisao de entrada tardia, com custo alto para revisar risco."
              ]}
            />
            <ComparisonCard
              eyebrow="Modelo LicitaCheck"
              title="Radar + leitura + plano comercial integrado"
              tone="success"
              icon={BadgeCheck}
              items={[
                "Encontrar oportunidade, importar e revisar em um unico fluxo.",
                "Leitura de edital com estrutura comercial e documental desde a entrada.",
                "Caminho de monetizacao com checkout e upgrade automatico."
              ]}
            />
          </div>
        </section>

        <section id="novidades" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-3xl">
            <p className="panel-label">Arsenal operacional</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Modulos desenhados para conversao e produtividade diaria
            </h2>
          </div>

          <div className="grid gap-5 xl:grid-cols-4">
            {arsenalModules.map((module, index) => (
              <ArsenalCard
                key={module.title}
                step={String(index + 1).padStart(2, "0")}
                icon={module.icon}
                title={module.title}
                description={module.description}
              />
            ))}
          </div>
        </section>

        <section id="fluxo" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-3xl">
            <p className="panel-label">Como funciona</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Da identificacao do edital ate a decisao comercial em minutos
            </h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
            <Card className="overflow-hidden border-slate-900 bg-slate-950 text-white">
              <CardHeader>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
                  Simulacao operacional
                </p>
                <CardTitle className="mt-2 text-white">Trilha de eventos no command center</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {commandEvents.map((event) => (
                  <div
                    key={`${event.time}-${event.title}`}
                    className="rounded-[20px] border border-white/10 bg-white/5 px-4 py-4"
                  >
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
                      {event.time}
                    </p>
                    <p className="mt-2 text-base font-semibold text-white">{event.title}</p>
                    <p className="mt-2 text-sm leading-6 text-slate-300">{event.description}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <div className="grid gap-4">
              <StepCard
                step="01"
                title="Ative o Radar"
                description="Defina escopo de busca e priorize o que tem potencial real de captacao."
              />
              <StepCard
                step="02"
                title="Importe e leia"
                description="Suba edital e termo para estruturar itens, habilitacao e riscos de forma objetiva."
              />
              <StepCard
                step="03"
                title="Decida e formalize"
                description="Use status executivo, relatorio e historico PNCP para entrar com mais seguranca."
              />
              <StepCard
                step="04"
                title="Escalone o plano"
                description="Converta via checkout online e sincronize upgrade do cliente no mesmo dia."
              />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 max-w-3xl">
            <p className="panel-label">Resultados</p>
            <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
              Evidencias que o fluxo certo encurta ciclo e melhora decisao
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <MetricCard value="Radar" label="Entrada de oportunidade com menor friccao operacional" />
            <MetricCard value="Revisao" label="Leitura estruturada para decidir onde investir energia" />
            <MetricCard value="Upgrade" label="Free trial para assinatura com caminho comercial claro" />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            {testimonials.map((item) => (
              <TestimonialCard
                key={`${item.author}-${item.company}`}
                quote={item.quote}
                author={item.author}
                company={item.company}
              />
            ))}
          </div>
        </section>

        <section id="precos" className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="panel-label">Precos</p>
              <h2 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950">
                Entrada gratis para validar o fluxo e planos pagos para escalar operacao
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
              question="O sistema entrega parecer juridico definitivo?"
              answer="Nao. A linguagem foi desenhada para apoio operacional e leitura prudente. A validacao final continua com revisao humana."
            />
            <FaqCard
              question="O plano gratis ja libera tudo?"
              answer="Nao. O Free 7 dias libera Radar e ate 5 revisoes de oportunidade. Diligencia de concorrente fica para os planos pagos."
            />
            <FaqCard
              question="A leitura usa base real de mercado?"
              answer="Sim. Quando ha aderencia suficiente, consolidamos referencias recentes do PNCP com atas e homologacoes."
            />
            <FaqCard
              question="A cobranca online ja esta ativa?"
              answer="Sim. Checkout Mercado Pago com webhook para sincronizar upgrade de plano apos aprovacao."
            />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function CommandTile({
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

function MetricCard({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[26px] border border-border/80 bg-white/88 px-5 py-5 shadow-[0_24px_70px_-48px_rgba(15,23,42,0.45)]">
      <p className="text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
      <p className="mt-2 text-sm leading-6 text-slate-600">{label}</p>
    </div>
  );
}

function ComparisonCard({
  eyebrow,
  title,
  items,
  tone,
  icon: Icon
}: {
  eyebrow: string;
  title: string;
  items: string[];
  tone: "warning" | "success";
  icon: typeof AlertTriangle;
}) {
  const toneClass =
    tone === "warning"
      ? "border-amber-300/60 bg-amber-50/70"
      : "border-emerald-300/60 bg-emerald-50/60";

  const iconClass = tone === "warning" ? "text-amber-700" : "text-emerald-700";

  return (
    <Card className={`surface-strong ${toneClass}`}>
      <CardHeader>
        <p className="panel-label">{eyebrow}</p>
        <div className="mt-3 inline-flex h-12 w-12 items-center justify-center rounded-[20px] bg-white/80">
          <Icon className={`h-5 w-5 ${iconClass}`} />
        </div>
        <CardTitle className="mt-4">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {items.map((item) => (
          <div
            key={item}
            className="rounded-[18px] border border-border/70 bg-white/85 px-4 py-3 text-sm text-slate-700"
          >
            {item}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ArsenalCard({
  step,
  icon: Icon,
  title,
  description
}: {
  step: string;
  icon: typeof Building2;
  title: string;
  description: string;
}) {
  return (
    <Card className="surface-strong">
      <CardContent className="space-y-4 p-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
          Modulo {step}
        </p>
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

function TestimonialCard({
  quote,
  author,
  company
}: {
  quote: string;
  author: string;
  company: string;
}) {
  return (
    <Card className="surface-strong">
      <CardContent className="space-y-4 p-6">
        <p className="text-sm leading-7 text-slate-700">&quot;{quote}&quot;</p>
        <div>
          <p className="text-sm font-semibold text-slate-950">{author}</p>
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">{company}</p>
        </div>
      </CardContent>
    </Card>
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
