import { RadarOpportunitiesPanel } from "@/components/radar/radar-opportunities-panel";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  await requireCurrentUser();

  return (
    <div className="space-y-4">
      <section className="surface-strong px-5 py-4">
        <p className="panel-label">Radar de oportunidades</p>
        <h2 className="mt-2 text-2xl font-semibold md:text-3xl">Busque no PNCP e importe em 1 clique</h2>
      </section>

      <RadarOpportunitiesPanel />
    </div>
  );
}

