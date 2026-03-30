import { MonitoringV2Dashboard } from "@/components/monitoring/monitoring-v2-dashboard";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  await requireCurrentUser();

  return <MonitoringV2Dashboard />;
}

