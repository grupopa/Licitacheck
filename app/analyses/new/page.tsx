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
