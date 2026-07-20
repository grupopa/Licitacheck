import dynamicImport from "next/dynamic";

import { WorkspacePage } from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

const RadarOpportunitiesPanel = dynamicImport(
  () => import("@/components/radar/radar-opportunities-panel").then((mod) => mod.RadarOpportunitiesPanel),
  {
    ssr: false,
    loading: () => <RadarPanelSkeleton />
  }
);

export default async function RadarPage() {
  await requireCurrentUser();

  return (
    <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
      <RadarOpportunitiesPanel />
    </WorkspacePage>
  );
}

function RadarPanelSkeleton() {
  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-neutral-200/20 bg-white p-5">
        <div className="h-5 w-48 animate-pulse rounded bg-neutral-50" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-12 animate-pulse rounded-2xl bg-neutral-50" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 9 }).map((_, index) => (
          <div key={index} className="h-44 animate-pulse rounded-2xl border border-white/10 bg-white" />
        ))}
      </div>
    </div>
  );
}
