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
        title="Nova oportunidade"
        description="Envie edital e termo de referencia para abrir a leitura automatica da oportunidade."
      />
      <SectionCard
        title="Entrada de documentos"
        subtitle="Upload inicial com preenchimento automatico de dados do caso."
      >
        <NewOpportunityWizard />
      </SectionCard>
    </WorkspacePage>
  );
}
