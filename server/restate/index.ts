import * as restate from "@restatedev/restate-sdk";

import { digestService } from "./workflows/digest";
import { agendaReminderService } from "./workflows/agenda-reminders";
import { cleanupService } from "./workflows/cleanup";
import { analysisPipelineService } from "./workflows/analysis-pipeline";

// radar-sync and incremental-sync removed: sync now uses single orchestrator
// called via /api/cron/radar-sync route

export {
  digestService,
  agendaReminderService,
  cleanupService,
  analysisPipelineService,
};

/**
 * All Restate service definitions registered in this endpoint.
 */
export const allServices = [
  digestService,
  agendaReminderService,
  cleanupService,
  analysisPipelineService,
] as const;

/**
 * Creates and configures the Restate endpoint with all services bound.
 * Used by the Next.js API route handler.
 */
export function createRestateEndpoint() {
  const ep = restate.endpoint();

  for (const svc of allServices) {
    ep.bind(svc);
  }

  return ep;
}
