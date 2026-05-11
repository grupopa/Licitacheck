import { requireCurrentUser } from "@/server/auth/session";
import { AgentMessagesPage } from "@/components/monitoring/agent-messages-page";

export const dynamic = "force-dynamic";

export default async function MonitorMessagesPage() {
  await requireCurrentUser();
  return <AgentMessagesPage />;
}
