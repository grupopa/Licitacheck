import { WorkspacePage } from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";
import { RadarTabsClient } from "./radar-tabs-client";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  await requireCurrentUser();

  return (
    <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
      <RadarTabsClient />
    </WorkspacePage>
  );
}
