import { NewOpportunityWizard } from "@/components/opportunities/new-opportunity-wizard";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";

export default async function NewOpportunityPage() {
  await requireCurrentUser();

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Encontrar"
        title="Nova licitacao"
        description="Envie o edital e o termo de referencia para abrir a leitura automatica da licitacao, ou cadastre manualmente."
      />
      <SectionCard
        title="Entrada de documentos"
        subtitle="Upload com preenchimento automatico dos dados da licitacao."
      >
        <NewOpportunityWizard />
      </SectionCard>
    </WorkspacePage>
  );
}
