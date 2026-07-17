import { registerCoreEventHandlers } from "@/server/events/handlers";
import { registerAgents } from "@/server/services/agents/register-agents";
import { startScheduler } from "@/server/jobs/job-registry";

let initialized = false;

export function initializeServer(): void {
  if (initialized) return;
  initialized = true;

  registerCoreEventHandlers();
  registerAgents();
  startScheduler();
}
