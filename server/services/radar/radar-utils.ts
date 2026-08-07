import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

export function delay(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label?: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout after ${ms}ms${label ? ` (${label})` : ""}`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export function parsePncpDateTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  // PNCP usa horário de Brasília (UTC-3). Se a string não tem timezone,
  // JavaScript interpreta como horário local do servidor. Ajustamos para BRT.
  const hasTimezone = /[Zz]|[+-]\d{2}:?\d{2}$/.test(value.trim());
  if (!hasTimezone) {
    // Ajustar de horário do servidor para BRT (UTC-3)
    const serverOffset = d.getTimezoneOffset(); // em minutos, negativo para leste
    const brtOffset = 180; // UTC-3 = +180 minutos
    const diff = brtOffset - serverOffset; // diferença entre BRT e servidor
    d.setTime(d.getTime() + diff * 60 * 1000);
  }
  return d;
}

export function sanitizeShortText(value: string | null | undefined, maxLen = 300): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function sanitizeLongText(value: string | null | undefined, maxLen = 4000): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function parseIntegerLike(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : null;
  if (typeof value === "string") {
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseNumberLike(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseLooseNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const normalized = value.replace(/\./g, "").replace(",", ".");
    const parsed = parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function normalizeTextOrNull(value: unknown): string | null {
  const raw =
    typeof value === "string" ? value
    : typeof value === "number" || typeof value === "boolean" ? String(value)
    : "";
  const clean = raw.replace(/\s+/g, " ").trim();
  return clean || null;
}

export function toEstimatedCents(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function parseNumeroControlePncp(value: string): {
  cnpj: string;
  ano: string;
  sequencial: string;
} | null {
  const clean = value.trim();
  let match = clean.match(/^(\d{14})-(\d+)-(\d{4})$/);
  if (match) {
    return { cnpj: match[1], ano: match[3], sequencial: match[2] };
  }
  match = clean.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (match) {
    return { cnpj: match[1], ano: match[3], sequencial: match[2] };
  }
  return null;
}

export function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const parsed = parseNumeroControlePncp(numeroControlePncp.trim());
  if (!parsed) return "https://pncp.gov.br/app/editais";
  return `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.ano}/${parsed.sequencial}`;
}

export function sanitizePublicStatus(value: string | undefined) {
  const clean = (value ?? "").trim();
  if (!clean) return null;
  if (/\bpncp\b/i.test(clean)) return "Divulgada em base oficial";
  return clean;
}

export function formatPncpDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}${month}${day}`;
}

export function escapeSqlLikePattern(value: string) {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export function isPrivateIp(ip: string): boolean {
  if (ip.startsWith("10.")) return true;
  if (ip.startsWith("172.")) {
    const second = parseInt(ip.split(".")[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("127.")) return true;
  if (ip === "::1" || ip === "0.0.0.0" || ip === "::") return true;
  if (ip.startsWith("169.254.")) return true;
  if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80")) return true;
  return false;
}

export function runCommand(
  command: string,
  args: string[],
  options: { timeoutMs?: number; cwd?: string } = {}
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const { timeoutMs = 30_000, cwd } = options;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Command timed out after ${timeoutMs}ms: ${command}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code ?? 1 });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export async function listFilesRecursively(dir: string, maxDepth = 3, currentDepth = 0): Promise<string[]> {
  if (currentDepth >= maxDepth) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await listFilesRecursively(fullPath, maxDepth, currentDepth + 1);
      results.push(...nested);
    } else {
      results.push(fullPath);
    }
  }
  return results;
}
