import { Suspense } from "react";

import { ExecutiveDashboard } from "@/components/dashboard/executive-dashboard";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";
import { requireCurrentUser } from "@/server/auth/session";
import { getExecutiveDashboardSnapshot } from "@/server/services/executive-dashboard-service";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireCurrentUser();

  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent userId={user.id} userName={user.name} />
    </Suspense>
  );
}

async function DashboardContent({ userId, userName }: { userId: string; userName: string }) {
  const snapshot = await getExecutiveDashboardSnapshot(userId).catch(() => null);

  if (!snapshot) {
    return <DatabaseUnavailableState />;
  }

  return <><Breadcrumb items={[{ label: "Dashboard executivo", href: "/dashboard" }]} className="mb-3" /><ExecutiveDashboard userName={userName} snapshot={snapshot} /></>;
}

function DashboardSkeleton() {
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <div className="rounded-2xl border border-border/80 bg-background p-6">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-4 h-9 w-full max-w-2xl" />
          <Skeleton className="mt-3 h-5 w-full max-w-xl" />
        </div>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-40 rounded-2xl" />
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
