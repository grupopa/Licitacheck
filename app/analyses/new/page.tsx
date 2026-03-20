import { NewAnalysisWizard } from "@/components/analyses/new-analysis-wizard";
import { requireCurrentUser } from "@/server/auth/session";
import { redirect } from "next/navigation";

export default async function NewAnalysisPage() {
  const user = await requireCurrentUser();

  if (user.subscription.plan.key === "FREE_TRIAL") {
    redirect("/radar");
  }

  return (
    <div className="space-y-6">
      <section className="hero-panel px-7 py-7">
        <p className="panel-label">Novo caso</p>
        <h2 className="mt-3 text-3xl font-semibold md:text-[38px]">
          Abrir análise de licitação
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground md:text-[15px]">
          Estruture um novo caso para consultar o competidor por CNPJ, receber documentos e gerar uma leitura preliminar de conformidade.
        </p>
      </section>
      <NewAnalysisWizard />
    </div>
  );
}
