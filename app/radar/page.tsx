import { RadarOpportunitiesPanel } from "@/components/radar/radar-opportunities-panel";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  await requireCurrentUser();

  return (
    <div className="space-y-5">
      <section className="hero-panel px-7 py-7">
        <p className="panel-label">Radar de oportunidades</p>
        <h2 className="mt-2 text-3xl font-semibold md:text-[38px]">
          Capte licitações do PNCP e importe com 1 clique
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
          Filtre oportunidades públicas por objeto, UF e cidade. Quando houver
          aderência, importe o edital e anexos para análise automática no
          LicitaCheck.
        </p>
      </section>

      <RadarOpportunitiesPanel />
    </div>
  );
}
