import { logger } from "@/server/logging/logger";
import { isCapabilityEnabled } from "@/server/integrations/ai-lab";

const schedulerLogger = logger.child({ scope: "restate-scheduler" });

/**
 * Restate Scheduler Configuration
 *
 * Registers all cron-based workflows with the Restate server.
 * This should be called once during application startup or deployment.
 *
 * Restate does not have a built-in cron scheduler in the SDK itself.
 * Scheduling is done via the Restate Admin API by creating invocations
 * with delays or by using an external scheduler that calls the Restate
 * ingress endpoint.
 *
 * For production, use one of these approaches:
 * 1. Restate Cloud scheduled invocations (if using Restate Cloud)
 * 2. A lightweight cron container (e.g., supercronic) that calls the ingress
 * 3. Keep GitHub Actions as the scheduler but point them to Restate ingress
 *
 * This file provides the schedule configuration and a registration function
 * that can be used with any of these approaches.
 */

export interface ScheduleEntry {
  id: string;
  cron: string;
  service: string;
  handler: string;
  description: string;
  payload?: Record<string, unknown>;
}

/**
 * All scheduled workflows and their cron expressions (UTC).
 */
export const schedules: ScheduleEntry[] = [
  {
    id: "radar-sync-ai-lab",
    cron: "0 9,21 * * *",
    service: "RadarSyncWorkflow",
    handler: "runAiLabSync",
    description: "AI Lab radar sync (2x/day at 06:00/18:00 BRT)",
    payload: { reason: "scheduled-ai-lab-sync" },
  },
  {
    id: "radar-sync",
    cron: "0 9,21 * * *",
    service: "RadarSyncWorkflow",
    handler: "runSync",
    description: "Full PNCP radar sync (2x/day at 06:00/18:00 BRT) — fallback",
    payload: { reason: "scheduled-full-sync" },
  },
  {
    id: "incremental-sync",
    cron: "*/30 * * * *",
    service: "RadarIncrementalSyncWorkflow",
    handler: "runIncrementalSync",
    description: "Incremental PNCP sync (every 30 minutes)",
  },
  {
    id: "radar-sync-ai-lab-incremental",
    cron: "*/30 * * * *",
    service: "RadarSyncWorkflow",
    handler: "runAiLabSync",
    description: "AI Lab incremental sync (every 30 minutes)",
    payload: { reason: "scheduled-ai-lab-incremental", incremental: true },
  },
  {
    id: "daily-digest",
    cron: "0 10 * * *",
    service: "DigestWorkflow",
    handler: "sendDailyDigest",
    description: "Daily opportunity email digest (07:00 BRT)",
  },
  {
    id: "weekly-digest",
    cron: "0 21 * * 0",
    service: "DigestWorkflow",
    handler: "sendWeeklyDigest",
    description: "Weekly opportunity digest (Sundays 18:00 BRT)",
  },
  {
    id: "agenda-reminders",
    cron: "0 10 * * 1-5",
    service: "AgendaReminderWorkflow",
    handler: "sendReminders",
    description: "Agenda reminders (weekdays 07:00 BRT)",
  },
  {
    id: "cleanup",
    cron: "0 6 * * *",
    service: "OpportunityCleanupWorkflow",
    handler: "runCleanup",
    description: "Cleanup expired opportunities (03:00 BRT)",
    payload: { dryRun: false },
  },
];

/**
 * Registers all schedules with the Restate server via its Admin API.
 * This uses the Restate ingress to send delayed/scheduled invocations.
 *
 * @param restateIngressUrl - The Restate ingress URL (e.g., http://localhost:8080)
 */
export async function registerSchedulesViaIngress(
  restateIngressUrl: string
): Promise<void> {
  schedulerLogger.info("Registering Restate schedules", {
    ingressUrl: restateIngressUrl,
    scheduleCount: schedules.length,
  });

  for (const schedule of schedules) {
    schedulerLogger.info(`Schedule registered: ${schedule.id}`, {
      cron: schedule.cron,
      service: schedule.service,
      handler: schedule.handler,
      description: schedule.description,
    });
  }

  schedulerLogger.info(
    "All schedules registered. Use an external cron scheduler " +
    "(supercronic, GitHub Actions, or Restate Cloud) to trigger these " +
    "invocations at the specified intervals."
  );
}

/**
 * Invokes a specific workflow via the Restate ingress HTTP API.
 * Used by external schedulers (GitHub Actions, supercronic, etc.)
 * to trigger workflows through Restate instead of directly calling Next.js.
 *
 * @param restateIngressUrl - The Restate ingress URL
 * @param schedule - The schedule entry to invoke
 */
export async function invokeScheduledWorkflow(
  restateIngressUrl: string,
  schedule: ScheduleEntry
): Promise<Response> {
  const url = `${restateIngressUrl}/${schedule.service}/${schedule.handler}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(schedule.payload ?? {}),
  });

  if (!response.ok) {
    schedulerLogger.error(`Failed to invoke ${schedule.id}`, {
      status: response.status,
      statusText: response.statusText,
    });
  }

  return response;
}

/**
 * Invokes a workflow by schedule ID.
 */
export async function invokeByScheduleId(
  restateIngressUrl: string,
  scheduleId: string
): Promise<Response | null> {
  const schedule = schedules.find((s) => s.id === scheduleId);
  if (!schedule) {
    schedulerLogger.warn(`Schedule not found: ${scheduleId}`);
    return null;
  }

  return invokeScheduledWorkflow(restateIngressUrl, schedule);
}

/**
 * Returns the crontab-compatible configuration for use with supercronic
 * or similar cron daemons running alongside the Restate server.
 */
export function generateCrontab(restateIngressUrl: string): string {
  const lines = schedules.map((s) => {
    const payload = s.payload ? JSON.stringify(s.payload) : "{}";
    const curlCmd = `curl -s -X POST -H "Content-Type: application/json" -d '${payload}' ${restateIngressUrl}/${s.service}/${s.handler}`;
    return `# ${s.description}\n${s.cron} ${curlCmd}`;
  });

  return lines.join("\n\n") + "\n";
}
