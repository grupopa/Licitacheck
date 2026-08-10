import { NewOpportunityWizard } from "@/components/opportunities/new-opportunity-wizard";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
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
      <Breadcrumb
        items={[
          { label: "Minhas Licitações", href: "/opportunities" },
          { label: "Nova análise" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Nova análise"
        title="Analisar novo edital"
        description="Envie o edital e veja rapidamente se vale entrar, olhar com calma ou descartar."
      />
      <SectionCard
        title="Upload do edital"
        subtitle="Comece pelo arquivo principal. Se tiver termo de referência, envie também."
      >
        <NewOpportunityWizard />
      </SectionCard>
    </WorkspacePage>
  );
}
