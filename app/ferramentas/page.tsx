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
  Waves,
  type LucideIcon
} from "lucide-react";

import { SectionCard, WorkspacePage } from "@/components/workspace/ops-components";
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
  comingSoon?: boolean;
};

const toolCards: ToolCard[] = [
  {
    id: "habilitacao",
    featureKey: "QUALIFICATION_CENTER",
    icon: FileCheck2,
    title: "Centro de Certidões e Habilitação",
    description:
      "Controle validade documental, organize certidões e deixe a habilitação pronta para o edital.",
    href: "/ferramentas/habilitacao",
    category: "essential"
  },
  {
    id: "homologados",
    featureKey: "HOMOLOGATED_SEARCH",
    icon: Search,
    title: "Busca de Preços Praticados e Atas",
    description:
      "Consulte base oficial para defender preço, entender mercado e comparar fornecedores.",
    href: "/ferramentas/homologados",
    category: "essential"
  },
  {
    id: "precificacao",
    featureKey: "PRICING_AUTOMATION",
    icon: Calculator,
    title: "Precificação Automática",
    description:
      "Monte preço sugerido com custo, margem, impostos e leitura comercial mais segura.",
    href: "/ferramentas/precificacao",
    category: "essential"
  },
  {
    id: "propostas",
    featureKey: "PROPOSAL_AUTOMATION",
    icon: ClipboardList,
    title: "Editor de Propostas",
    description:
      "Edite campos, itens, condições comerciais e texto final da proposta por licitação.",
    href: "/ferramentas/propostas",
    category: "essential"
  },
  {
    id: "certidoes-tcu",
    featureKey: "QUALIFICATION_CENTER",
    icon: ShieldCheck,
    title: "Certidões TCU em Massa",
    description:
      "Consulte TCU, CEIS e CNEP para múltiplos CNPJs de uma vez. Verifique concorrentes ou valide habilitação em lote.",
    href: "/ferramentas/certidoes-tcu",
    category: "essential"
  },
  {
    id: "recebimento",
    featureKey: "CONTRACT_RECEIPT",
    icon: PackageCheck,
    title: "Monitor de Recebimento Contratual",
    description:
      "Acompanhe prazos de recebimento provisório e definitivo (Art. 140, Lei 14.133) com checklist e alertas de vencimento.",
    href: "/ferramentas/recebimento",
    category: "essential"
  },
  {
    id: "lances",
    featureKey: "BID_AUTOMATION",
    icon: Bot,
    title: "Automação de Disputa",
    description:
      "Módulo em estabilização. Recurso será liberado em breve.",
    href: "/ferramentas",
    category: "execution",
    comingSoon: true
  },
  {
    id: "pregoeiro",
    featureKey: "CHAT_MONITORING",
    icon: Waves,
    title: "Monitoramento de Sessão",
    description:
      "Módulo em estabilização. Recurso será liberado em breve.",
    href: "/ferramentas",
    category: "execution",
    comingSoon: true
  }
];

export default async function FerramentasPage() {
  const user = await requireCurrentUser();
  const userPlanKey = normalizeAppPlanKey(user.subscription.plan.key);

  const essentialCards = toolCards.filter((tool) => tool.category === "essential");
  const executionCards = toolCards.filter((tool) => tool.category === "execution");

  return (
    <WorkspacePage className="space-y-4 bg-[#070B14]">
      <SectionCard
        title="Ferramentas essenciais"
        subtitle="Tudo o que ajuda a decidir, montar proposta e proteger habilitação."
        className="overflow-hidden rounded-2xl border border-white/10 bg-[#0B1220]"
      >
        <div className="grid gap-3 xl:grid-cols-2">
          {essentialCards.map((tool) => (
            <ToolIndexCard key={tool.id} planKey={userPlanKey} tool={tool} />
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="Execução em disputa"
        subtitle="Módulos para a fase operacional da sessão, com foco em tempo real."
        className="overflow-hidden rounded-2xl border border-white/10 bg-[#0B1220]"
      >
        <div className="grid gap-3 xl:grid-cols-2">
          {executionCards.map((tool) => (
            <ToolIndexCard key={tool.id} planKey={userPlanKey} tool={tool} />
          ))}
        </div>
      </SectionCard>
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
      className={`group block rounded-xl border border-white/10 bg-[#111827]/85 p-4 shadow-[0_18px_45px_-36px_rgba(0,0,0,0.9)] transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#141F33] ${
        isLocked ? "border-dashed opacity-90" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-card/[0.04] text-slate-300 transition-colors group-hover:text-blue-200">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-semibold text-white">
              {tool.title}
            </p>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${
                isComingSoon
                  ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
                  : isLocked
                  ? "border-white/20 bg-card/[0.04] text-slate-300"
                  : "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
              }`}
            >
              {isComingSoon ? "Em breve" : isLocked ? requirement.requiredPlanLabel : "Liberado"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">{tool.description}</p>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-blue-300">
            {isComingSoon ? "Disponível em breve" : isLocked ? "Ver planos" : "Abrir módulo"}
          </p>
        </div>
      </div>
    </Link>
  );
}

function SummaryTile({
  label,
  value,
  hint
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="subtle-card bg-card">
      <p className="panel-label">
        {label}
      </p>
      <p className="mt-2 text-lg font-semibold text-foreground">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}
