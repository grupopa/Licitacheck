import { Suspense } from "react";

import { ExecutiveDashboard } from "@/components/dashboard/executive-dashboard";
import { StatusSummarySection } from "@/components/dashboard/status-summary-section";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { Skeleton } from "@/components/ui/skeleton";
import { requireCurrentUser } from "@/server/auth/session";
import { getExecutiveDashboardSnapshot } from "@/server/services/executive-dashboard-service";
import { prisma } from "@/server/infra/database/db";

export const dynamic = "force-dynamic";

async function getPipelineStatusDistribution(userId: string) {
  const results = await prisma.analysis.groupBy({
    by: ["opportunityPipelineStage"],
    where: {
      userId,
      opportunityPipelineStage: { not: null },
    },
    _count: { id: true },
  });

  return results.map((r) => ({
    stage: r.opportunityPipelineStage!,
    count: r._count.id,
  }));
}

export default async function InicioPage() {
  const user = await requireCurrentUser();

  return (
    <Suspense fallback={<InicioSkeleton />}>
      <InicioContent userId={user.id} userName={user.name} />
    </Suspense>
  );
}

async function InicioContent({ userId, userName }: { userId: string; userName: string }) {
  const [snapshot, statusData] = await Promise.all([
    getExecutiveDashboardSnapshot(userId).catch(() => null),
    getPipelineStatusDistribution(userId).catch(() => []),
  ]);

  if (!snapshot) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="space-y-6">
      <ExecutiveDashboard userName={userName} snapshot={snapshot} />
      <StatusSummarySection data={statusData} totalAnalyses={statusData.reduce((s, d) => s + d.count, 0)} />
    </div>
  );
}

function InicioSkeleton() {
  return (
    <div>
      <div className="space-y-6">
        <div className="rounded-2xl border border-border bg-background p-6">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-4 h-9 w-full max-w-2xl" />
          <Skeleton className="mt-3 h-5 w-full max-w-xl" />
        </div>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
          <div className="space-y-3">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-40 rounded-2xl" />
            <Skeleton className="h-40 rounded-2xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
