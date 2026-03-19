import { NewOpportunityWizard } from "@/components/opportunities/new-opportunity-wizard";
import { requireCurrentUser } from "@/server/auth/session";

export default async function NewOpportunityPage() {
  await requireCurrentUser();

  return (
    <div className="space-y-6">
      <section className="hero-panel px-7 py-7">
        <p className="panel-label">Nova oportunidade</p>
        <h2 className="mt-3 text-3xl font-semibold md:text-[38px]">
          Abrir análise de participação na licitação
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground md:text-[15px]">
          Estruture a leitura do edital para decidir se vale entrar na disputa, revisar exigências
          de habilitação, estimar competitividade e organizar esclarecimentos ou impugnações.
        </p>
      </section>
      <NewOpportunityWizard />
    </div>
  );
}
