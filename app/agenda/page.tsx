import { AgendaWorkspace } from "@/components/agenda/agenda-workspace";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function AgendaPage() {
  await requireCurrentUser();
  return <AgendaWorkspace />;
}
