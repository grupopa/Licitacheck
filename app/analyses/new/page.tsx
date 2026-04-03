import { redirect } from "next/navigation";
import { ShieldCheck, FileSearch, AlertTriangle } from "lucide-react";

import { NewAnalysisWizard } from "@/components/analyses/new-analysis-wizard";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";

export default async function NewAnalysisPage() {
  const user = await requireCurrentUser();

  if (user.subscription.plan.key === "FREE_TRIAL") {
    redirect("/opportunities/new");
  }

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Nova decisão"
        title="Avaliar se vale entrar nessa licitação"
        description="Informe os dados do processo e do concorrente para identificar riscos, inconsistências e viabilidade antes da disputa."
      />

      {/* BLOCO DE CONTEXTO (MUDA MUITO O VALOR PERCEBIDO) */}
      <SectionCard
        title="O que você vai descobrir"
        subtitle="Essa análise te ajuda a decidir antes de investir tempo e dinheiro."
      >
        <div className="grid gap-3 md:grid-cols-3">
          <InfoBlock
            icon={ShieldCheck}
            title="Risco documental"
            text="Identifique falhas que podem causar desclassificação."
          />
          <InfoBlock
            icon={FileSearch}
            title="Histórico do concorrente"
            text="Analise comportamento e consistência em licitações anteriores."
          />
          <InfoBlock
            icon={AlertTriangle}
            title="Sinais de alerta"
            text="Detecte inconsistências antes de entrar na disputa."
          />
        </div>
      </SectionCard>

      {/* FORMULÁRIO */}
      <SectionCard
        title="Iniciar análise"
        subtitle="Preencha os dados essenciais para abrir o caso."
      >
        <NewAnalysisWizard />
      </SectionCard>
    </WorkspacePage>
  );
}

/* COMPONENTE AUXILIAR */
function InfoBlock({
  icon: Icon,
  title,
  text
}: {
  icon: any;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-[#2563EB]" />
        <p className="font-semibold text-sm text-[#0B0F1A]">{title}</p>
      </div>
      <p className="mt-2 text-sm text-[#475467] leading-6">{text}</p>
    </div>
  );
}
