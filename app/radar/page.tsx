import { RadarOpportunitiesPanel } from "@/components/radar/radar-opportunities-panel";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  await requireCurrentUser();

  return <RadarOpportunitiesPanel />;
}
