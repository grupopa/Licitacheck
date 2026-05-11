import { ExecutiveDashboard } from "@/components/dashboard/executive-dashboard";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { requireCurrentUser } from "@/server/auth/session";
import { getExecutiveDashboardSnapshot } from "@/server/services/executive-dashboard-service";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  const snapshot = await getExecutiveDashboardSnapshot(user.id).catch(() => null);

  if (!snapshot) {
    return <DatabaseUnavailableState />;
  }

  return <ExecutiveDashboard userName={user.name} snapshot={snapshot} />;
}
