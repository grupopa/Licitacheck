import { redirect } from "next/navigation";

import { NewAnalysisWizard } from "@/components/analyses/new-analysis-wizard";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { canAccessWorkspaceModule } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export default async function NewAnalysisPage() {
  const user = await requireCurrentUser();

  if (!canAccessWorkspaceModule(user.subscription.plan.key, "COMPETITOR_ANALYSIS")) {
    redirect("/analyses");
  }

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Análise avançada"
        title="Analisar concorrente"
        description="Informe os dados do processo e do concorrente para identificar riscos, inconsistências e viabilidade antes da disputa."
      />

      <SectionCard
        title="Dados do caso"
        subtitle="Preencha os dados essenciais para abrir a análise."
      >
        <NewAnalysisWizard />
      </SectionCard>
    </WorkspacePage>
  );
}
