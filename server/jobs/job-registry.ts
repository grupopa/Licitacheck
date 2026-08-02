import { logger } from "@/server/infra/logging/logger";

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

// ---------------------------------------------------------------------------
// Scheduler — dispara jobs por cron (5 campos: min hour dom month dow)
// Suporta: * / N  /  */N  /  A  /  A,B  /  A-B
// ---------------------------------------------------------------------------

function matchCronField(field: string, value: number): boolean {
  if (field === "*") return true;

  for (const part of field.split(",")) {
    if (part === "*") return true;

    let step = 1;
    const slashIdx = part.indexOf("/");
    if (slashIdx >= 0) {
      step = parseInt(part.slice(slashIdx + 1), 10);
      if (isNaN(step) || step < 1) return false;
    }

    const rangePart = slashIdx >= 0 ? part.slice(0, slashIdx) : part;
    let from = 0;
    let to = 59;

    if (rangePart === "*") {
      from = 0;
      // to definido pelo contexto (chamador)
    } else if (rangePart.includes("-")) {
      const [a, b] = rangePart.split("-");
      from = parseInt(a, 10);
      to = parseInt(b, 10);
    } else {
      from = parseInt(rangePart, 10);
      to = from;
    }

    if (isNaN(from) || isNaN(to)) return false;
    if (value >= from && value <= to && (value - from) % step === 0) {
      return true;
    }
  }

  return false;
}

function cronMatches(expr: string, date: Date): boolean {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return false;

  const min = date.getMinutes();
  const hour = date.getHours();
  const dom = date.getDate();
  const month = date.getMonth() + 1;
  const dow = date.getDay();

  // Mínimo e máximo por campo
  const ranges = [
    [0, 59], // min
    [0, 23], // hour
    [1, 31], // dom
    [1, 12], // month
    [0, 6], // dow
  ];

  const values = [min, hour, dom, month, dow];
  for (let i = 0; i < 5; i++) {
    // ajustar to=* para o range do campo
    const field = fields[i];
    if (field.includes("/")) {
      const [rangePart, stepPart] = field.split("/");
      const step = parseInt(stepPart, 10);
      const lo = ranges[i][0];
      const hi = ranges[i][1];
      if (rangePart === "*") {
        if ((values[i] - lo) % step !== 0) return false;
        continue;
      } else if (rangePart.includes("-")) {
        const [a, b] = rangePart.split("-").map((x) => parseInt(x, 10));
        if (values[i] < a || values[i] > b || (values[i] - a) % step !== 0)
          return false;
        continue;
      } else {
        const a = parseInt(rangePart, 10);
        if (values[i] < a || (values[i] - a) % step !== 0) return false;
        continue;
      }
    }

    if (!matchCronField(field, values[i])) return false;
  }

  return true;
}

let schedulerStarted = false;
const lastFired = new Map<string, number>();

export function startScheduler(intervalMs = 60_000): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  registryLogger.info("Job scheduler started", { intervalMs, jobsCount: jobs.size });

  setInterval(() => {
    const now = new Date();
    for (const [jobId, def] of jobs) {
      if (!def.enabled) continue;
      if (!cronMatches(def.schedule, now)) continue;

      // Evitar disparar duas vezes no mesmo minuto
      const minuteKey = now.getTime() - (now.getTime() % 60_000);
      const last = lastFired.get(jobId);
      if (last === minuteKey) continue;
      lastFired.set(jobId, minuteKey);

      // Fire-and-forget
      runJob(jobId).catch((err) => {
        registryLogger.error("Scheduler runJob threw", {
          jobId,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }
  }, intervalMs);
}
