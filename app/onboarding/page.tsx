import Link from "next/link";
import { ArrowRight, ShieldCheck, Zap, SearchCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  WorkspacePage,
  WorkspaceHeader,
  SectionCard
} from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";

export default async function OnboardingPage() {
  await requireCurrentUser();

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Bem-vindo"
        title="Você não precisa mais entrar no escuro em licitações"
        description="Em poucos passos, vamos te mostrar como decidir melhor antes de participar."
      />

      <SectionCard
        title="O que você vai conseguir fazer aqui"
        subtitle="Seu objetivo não é analisar — é decidir melhor."
      >
        <div className="grid gap-4 md:grid-cols-3">
          <Feature
            icon={ShieldCheck}
            title="Evitar desclassificação"
            text="Identifique riscos documentais antes da disputa."
          />
          <Feature
            icon={SearchCheck}
            title="Analisar concorrentes"
            text="Descubra inconsistências e histórico real."
          />
          <Feature
            icon={Zap}
            title="Decidir mais rápido"
            text="Entre apenas onde faz sentido comercial."
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Vamos começar"
        subtitle="Leva menos de 2 minutos"
      >
        <div className="flex flex-col items-center justify-center gap-4 py-6">
          <p className="text-sm text-[#475467] text-center max-w-md">
            Vamos rodar uma primeira análise para você ver como o sistema funciona na prática.
          </p>

          <Button
            asChild
            size="lg"
            className="bg-[#2563EB] text-white hover:bg-[#1D4ED8] gap-2"
          >
            <Link href="/analyses/new">
              Começar primeira análise
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>

          <p className="text-xs text-[#98A2B3]">
            Você pode testar sem risco
          </p>
        </div>
      </SectionCard>
    </WorkspacePage>
  );
}

function Feature({
  icon: Icon,
  title,
  text
}: {
  icon: any;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-5">
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 text-[#2563EB]" />
        <p className="font-semibold text-[#0B0F1A]">{title}</p>
      </div>
      <p className="mt-2 text-sm text-[#475467] leading-6">{text}</p>
    </div>
  );
}