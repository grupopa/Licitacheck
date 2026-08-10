import type { Route } from "next";
import Link from "next/link";
import {
  Bot,
  Calculator,
  ClipboardList,
  FileCheck2,
  PackageCheck,
  Search,
  ShieldCheck,
  type LucideIcon
} from "lucide-react";

import { WorkspacePage } from "@/components/workspace/ops-components";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import {
  getToolSuiteFeatureRequirement,
  normalizeAppPlanKey,
  type ToolSuiteFeatureKey
} from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

type ToolCategory = "essential" | "execution";

type ToolCard = {
  id: string;
  featureKey: ToolSuiteFeatureKey;
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
  category: ToolCategory;
  gradient: string;
  iconBg: string;
  iconColor: string;
  comingSoon?: boolean;
};

const toolCards: ToolCard[] = [
  {
    id: "habilitacao",
    featureKey: "QUALIFICATION_CENTER",
    icon: FileCheck2,
    title: "Centro de Certidões",
    description:
      "Controle validade documental, organize certidões e deixe a habilitação pronta para o edital.",
    href: "/ferramentas/habilitacao",
    category: "essential",
    gradient: "from-emerald-50 to-teal-50",
    iconBg: "bg-emerald-100",
    iconColor: "text-emerald-600"
  },
  {
    id: "homologados",
    featureKey: "HOMOLOGATED_SEARCH",
    icon: Search,
    title: "Busca de Preços",
    description:
      "Consulte base oficial para defender preço, entender mercado e comparar fornecedores.",
    href: "/ferramentas/homologados",
    category: "essential",
    gradient: "from-blue-50 to-indigo-50",
    iconBg: "bg-blue-100",
    iconColor: "text-blue-600"
  },
  {
    id: "precificacao",
    featureKey: "PRICING_AUTOMATION",
    icon: Calculator,
    title: "Precificação Automática",
    description:
      "Monte preço sugerido com custo, margem, impostos e leitura comercial mais segura.",
    href: "/ferramentas/precificacao",
    category: "essential",
    gradient: "from-violet-50 to-purple-50",
    iconBg: "bg-violet-100",
    iconColor: "text-violet-600"
  },
  {
    id: "propostas",
    featureKey: "PROPOSAL_AUTOMATION",
    icon: ClipboardList,
    title: "Editor de Propostas",
    description:
      "Edite campos, itens, condições comerciais e texto final da proposta por licitação.",
    href: "/ferramentas/propostas",
    category: "essential",
    gradient: "from-amber-50 to-orange-50",
    iconBg: "bg-amber-100",
    iconColor: "text-amber-600"
  },
  {
    id: "certidoes-tcu",
    featureKey: "QUALIFICATION_CENTER",
    icon: ShieldCheck,
    title: "Certidões TCU em Massa",
    description:
      "Consulte TCU, CEIS e CNEP para múltiplos CNPJs. Verifique concorrentes ou valide habilitação em lote.",
    href: "/ferramentas/certidoes-tcu",
    category: "essential",
    gradient: "from-rose-50 to-pink-50",
    iconBg: "bg-rose-100",
    iconColor: "text-rose-600"
  },
  {
    id: "recebimento",
    featureKey: "CONTRACT_RECEIPT",
    icon: PackageCheck,
    title: "Recebimento Contratual",
    description:
      "Acompanhe prazos de recebimento provisório e definitivo (Art. 140, Lei 14.133) com checklist e alertas.",
    href: "/ferramentas/recebimento",
    category: "essential",
    gradient: "from-cyan-50 to-sky-50",
    iconBg: "bg-cyan-100",
    iconColor: "text-cyan-600"
  },
  {
    id: "lances",
    featureKey: "BID_AUTOMATION",
    icon: Bot,
    title: "Automação de Disputa",
    description:
      "Gerencie licenças da extensão Sniper Comprasnet: gere, copie e revogue chaves de API que liberam o robô de lances.",
    href: "/ferramentas/lances",
    category: "execution",
    gradient: "from-slate-50 to-gray-50",
    iconBg: "bg-slate-100",
    iconColor: "text-slate-600"
  }
];

export default async function FerramentasPage() {
  const user = await requireCurrentUser();
  const userPlanKey = normalizeAppPlanKey(user.subscription.plan.key);

  const essentialCards = toolCards.filter((tool) => tool.category === "essential");
  const executionCards = toolCards.filter((tool) => tool.category === "execution");

  return (
    <WorkspacePage className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-50">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-2">
        <div className="space-y-1">
        <Breadcrumb
          items={[
            { label: "Ferramentas", href: "/ferramentas" }
          ]}
          className="mb-3"
        />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ferramentas
          </h1>
          <p className="text-sm text-slate-500">
            Tudo o que ajuda a decidir, montar proposta e proteger habilitação.
          </p>
        </div>

        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="h-1 w-1 rounded-full bg-emerald-500" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Essenciais
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {essentialCards.map((tool) => (
              <ToolIndexCard key={tool.id} planKey={userPlanKey} tool={tool} />
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="h-1 w-1 rounded-full bg-amber-500" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
              Execução
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {executionCards.map((tool) => (
              <ToolIndexCard key={tool.id} planKey={userPlanKey} tool={tool} />
            ))}
          </div>
        </section>
      </div>
    </WorkspacePage>
  );
}

function ToolIndexCard({
  planKey,
  tool
}: {
  planKey: string;
  tool: ToolCard;
}) {
  const requirement = getToolSuiteFeatureRequirement(planKey, tool.featureKey);
  const isLocked = !requirement.allowed;
  const isComingSoon = Boolean(tool.comingSoon);
  const Icon = tool.icon;

  return (
    <Link
      href={(isComingSoon ? "/ferramentas" : isLocked ? "/pricing" : tool.href) as Route}
      className={`group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br p-5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-200/50 ${
        tool.gradient
      } ${isLocked ? "border-dashed opacity-80" : "hover:border-slate-300"}`}
    >
      <div className="flex items-start gap-4">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tool.iconBg} transition-transform duration-300 group-hover:scale-110`}>
          <Icon className={`h-6 w-6 ${tool.iconColor}`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              {tool.title}
            </h3>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isComingSoon
                  ? "bg-amber-100 text-amber-700"
                  : isLocked
                  ? "bg-slate-100 text-slate-500"
                  : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {isComingSoon ? "Em breve" : isLocked ? requirement.requiredPlanLabel : "Liberado"}
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
            {tool.description}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
        <span className={`${
          isComingSoon ? "text-slate-400" : isLocked ? "text-slate-400" : "text-blue-600 group-hover:text-blue-700"
        } transition-colors`}>
          {isComingSoon ? "Disponível em breve" : isLocked ? "Ver planos" : "Abrir módulo"}
        </span>
        {!isComingSoon && !isLocked && (
          <svg className="h-3.5 w-3.5 text-blue-500 transition-transform group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
          </svg>
        )}
      </div>
    </Link>
  );
}
