import { redirect } from "next/navigation";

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
    redirect("/radar");
  }

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Avaliar"
        title="Novo caso de concorrente"
        description="Cadastre o processo, informe o CNPJ e inicie a auditoria com leitura guiada."
      />
      <SectionCard
        title="Fluxo de abertura"
        subtitle="Preencha os dados essenciais para abrir o caso e seguir para evidencias."
      >
        <NewAnalysisWizard />
      </SectionCard>
    </WorkspacePage>
  );
}
