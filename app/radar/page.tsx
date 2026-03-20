import { RadarOpportunitiesPanel } from "@/components/radar/radar-opportunities-panel";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  await requireCurrentUser();

  return (
    <div className="space-y-3">
      <section className="surface-strong px-4 py-3">
        <h2 className="text-xl font-semibold md:text-2xl">Radar de oportunidades</h2>
      </section>

      <RadarOpportunitiesPanel />
    </div>
  );
}
