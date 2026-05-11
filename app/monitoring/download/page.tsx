import { requireCurrentUser } from "@/server/auth/session";
import { AgentDownloadPage } from "@/components/monitoring/agent-download-page";

export const dynamic = "force-dynamic";

export default async function MonitorDownloadPage() {
  await requireCurrentUser();

  return <AgentDownloadPage />;
}
