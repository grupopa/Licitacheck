import { describe, it, expect, beforeEach } from "vitest";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 120;

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string, now = Date.now()): { allowed: boolean; remaining: number } {
  const entry = rateLimitStore.get(ip);

  if (!entry || entry.resetAt < now) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1 };
  }

  entry.count += 1;
  const remaining = Math.max(0, RATE_LIMIT_MAX_REQUESTS - entry.count);
  return { allowed: entry.count <= RATE_LIMIT_MAX_REQUESTS, remaining };
}

describe("Rate Limiting", () => {
  beforeEach(() => {
    rateLimitStore.clear();
  });

  it("allows first request from an IP", () => {
    const result = checkRateLimit("192.168.1.1");
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(RATE_LIMIT_MAX_REQUESTS - 1);
  });

  it("tracks request count per IP", () => {
    checkRateLimit("10.0.0.1");
    checkRateLimit("10.0.0.1");
    const result = checkRateLimit("10.0.0.1");
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(RATE_LIMIT_MAX_REQUESTS - 3);
  });

  it("blocks after exceeding max requests", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      checkRateLimit("10.0.0.2");
    }
    const result = checkRateLimit("10.0.0.2");
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("resets after window expires", () => {
    const now = Date.now();
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      checkRateLimit("10.0.0.3", now);
    }
    const blocked = checkRateLimit("10.0.0.3", now);
    expect(blocked.allowed).toBe(false);

    const afterWindow = now + RATE_LIMIT_WINDOW_MS + 1;
    const result = checkRateLimit("10.0.0.3", afterWindow);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(RATE_LIMIT_MAX_REQUESTS - 1);
  });

  it("isolates rate limits between different IPs", () => {
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      checkRateLimit("10.0.0.4");
    }
    const blockedIp = checkRateLimit("10.0.0.4");
    expect(blockedIp.allowed).toBe(false);

    const otherIp = checkRateLimit("10.0.0.5");
    expect(otherIp.allowed).toBe(true);
  });
});
