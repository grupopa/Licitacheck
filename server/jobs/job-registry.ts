import { logger } from "@/server/logging/logger";

const registryLogger = logger.child({ scope: "job-registry" });

export type JobStatus = "idle" | "running" | "success" | "failed" | "skipped";

export type JobDefinition = {
  id: string;
  name: string;
  schedule: string;
  handler: () => Promise<JobRunResult>;
  timeoutMs: number;
  enabled: boolean;
};

export type JobRunResult = {
  success: boolean;
  message?: string;
  recordsProcessed?: number;
  durationMs: number;
};

export type JobHealthEntry = {
  id: string;
  name: string;
  schedule: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: JobStatus;
  lastDurationMs: number | null;
  lastMessage: string | null;
  nextRunAt: string | null;
  consecutiveFailures: number;
};

const jobs = new Map<string, JobDefinition>();
const health = new Map<string, JobHealthEntry>();

export function registerJob(def: JobDefinition): void {
  jobs.set(def.id, def);
  health.set(def.id, {
    id: def.id,
    name: def.name,
    schedule: def.schedule,
    enabled: def.enabled,
    lastRunAt: null,
    lastStatus: "idle",
    lastDurationMs: null,
    lastMessage: null,
    nextRunAt: null,
    consecutiveFailures: 0,
  });

  registryLogger.info("Job registered", { jobId: def.id, name: def.name, schedule: def.schedule });
}

export async function runJob(jobId: string): Promise<JobRunResult> {
  const def = jobs.get(jobId);
  if (!def) {
    throw new Error(`Job "${jobId}" not found in registry.`);
  }

  if (!def.enabled) {
    registryLogger.info("Job skipped — disabled", { jobId });
    const entry = health.get(jobId)!;
    entry.lastStatus = "skipped";
    return { success: true, message: "Job disabled.", durationMs: 0 };
  }

  const entry = health.get(jobId)!;
  entry.lastStatus = "running";
  entry.lastRunAt = new Date().toISOString();

  const startTime = Date.now();

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`Job "${jobId}" timed out after ${def.timeoutMs}ms`)), def.timeoutMs);
    });

    const result = await Promise.race([def.handler(), timeoutPromise]);

    entry.lastStatus = result.success ? "success" : "failed";
    entry.lastDurationMs = result.durationMs;
    entry.lastMessage = result.message ?? null;
    entry.consecutiveFailures = result.success ? 0 : entry.consecutiveFailures + 1;

    registryLogger.info("Job completed", {
      jobId,
      success: result.success,
      durationMs: result.durationMs,
      recordsProcessed: result.recordsProcessed,
    });

    return result;
  } catch (error) {
    const durationMs = Date.now() - startTime;
    entry.lastStatus = "failed";
    entry.lastDurationMs = durationMs;
    entry.lastMessage = error instanceof Error ? error.message : String(error);
    entry.consecutiveFailures++;

    registryLogger.error("Job failed", {
      jobId,
      error: entry.lastMessage,
      consecutiveFailures: entry.consecutiveFailures,
    });

    return { success: false, message: entry.lastMessage, durationMs };
  }
}

export function getJobHealth(): JobHealthEntry[] {
  return Array.from(health.values());
}

export function getJobHealthById(jobId: string): JobHealthEntry | null {
  return health.get(jobId) ?? null;
}

export function disableJob(jobId: string): void {
  const def = jobs.get(jobId);
  if (def) {
    def.enabled = false;
    const entry = health.get(jobId);
    if (entry) entry.enabled = false;
    registryLogger.info("Job disabled", { jobId });
  }
}

export function enableJob(jobId: string): void {
  const def = jobs.get(jobId);
  if (def) {
    def.enabled = true;
    const entry = health.get(jobId);
    if (entry) entry.enabled = true;
    registryLogger.info("Job enabled", { jobId });
  }
}
