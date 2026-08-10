import Link from "next/link";

import { NewAnalysisWizard } from "@/components/analyses/new-analysis-wizard";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { canAccessWorkspaceModule, getWorkspaceModuleRequirement } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export default async function NewAnalysisPage() {
  const user = await requireCurrentUser();

  if (!canAccessWorkspaceModule(user.subscription.plan.key, "COMPETITOR_ANALYSIS")) {
    const competitorRequirement = getWorkspaceModuleRequirement(
      user.subscription.plan.key,
      "COMPETITOR_ANALYSIS"
    );

    return (
      <WorkspacePage>
        <Breadcrumb
          items={[
            { label: "Análises de concorrentes", href: "/analyses" },
            { label: "Nova análise" }
          ]}
          className="mb-3"
        />
        <WorkspaceHeader
          eyebrow="Concorrente"
          title="Analisar concorrente"
          description="Módulo avançado para auditoria por CNPJ com evidências documentais e leitura de risco."
          actions={
            <Button asChild>
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Módulo bloqueado no plano atual"
          subtitle={`Disponível a partir do plano ${competitorRequirement.requiredPlanLabel}.`}
        >
          <div className="subtle-card border-dashed px-5 py-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <p className="text-sm text-muted-foreground">
                Análise de concorrente indisponível no seu plano. Faça upgrade para liberar
                auditoria por CNPJ, trilha documental e sinais de risco.
              </p>
              <Button asChild size="sm">
                <Link href="/pricing">Ir para planos</Link>
              </Button>
            </div>
          </div>
        </SectionCard>
      </WorkspacePage>
    );
  }

  return (
    <WorkspacePage>
      <Breadcrumb
        items={[
          { label: "Análises de concorrentes", href: "/analyses" },
          { label: "Nova análise" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Concorrente"
        title="Analisar concorrente"
        description="Informe o processo e o CNPJ para entender pontos de atenção antes da disputa."
      />

      <SectionCard
        title="Dados do caso"
        subtitle="Preencha só o essencial para começar."
      >
        <NewAnalysisWizard />
      </SectionCard>
    </WorkspacePage>
  );
}
