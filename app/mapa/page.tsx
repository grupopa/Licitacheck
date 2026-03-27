import { RadarMapPanel } from "@/components/map/radar-map-panel";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function MapaPage() {
  await requireCurrentUser();

  return (
    <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
      <RadarMapPanel />
    </WorkspacePage>
  );
}
