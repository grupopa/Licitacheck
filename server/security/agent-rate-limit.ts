/**
 * agent-rate-limit.ts
 * In-memory rate limiter for /api/agent endpoints.
 * Keyed by deviceId (from authenticated agent).
 *
 * Lightweight sliding-window counter — no database needed.
 * Resets on server restart (acceptable for agent endpoints).
 */

import { NextResponse } from "next/server";

// ─── Types ────────────────────────────────────────────────────────────────────

interface RateLimitEntry {
  timestamps: number[];
  blockedUntil: number | null;
}

interface RateLimitConfig {
  /** Maximum requests allowed in the window */
  maxRequests: number;
  /** Window size in milliseconds */
  windowMs: number;
  /** Block duration in ms when limit is exceeded */
  blockDurationMs: number;
}

// ─── Presets ──────────────────────────────────────────────────────────────────

export const AGENT_RATE_LIMITS = {
  heartbeat: {
    maxRequests: 5,
    windowMs: 60_000, // 5 per minute
    blockDurationMs: 30_000, // block 30s
  },
  messages: {
    maxRequests: 30,
    windowMs: 60_000, // 30 per minute
    blockDurationMs: 60_000, // block 60s
  },
  config: {
    maxRequests: 20,
    windowMs: 60_000, // 20 per minute
    blockDurationMs: 30_000, // block 30s
  },
} satisfies Record<string, RateLimitConfig>;

// ─── Store ────────────────────────────────────────────────────────────────────

const stores = new Map<string, Map<string, RateLimitEntry>>();

function getStore(scope: string): Map<string, RateLimitEntry> {
  let store = stores.get(scope);
  if (!store) {
    store = new Map();
    stores.set(scope, store);
  }
  return store;
}

// Periodic cleanup every 5 minutes to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  for (const [, store] of stores) {
    for (const [key, entry] of store) {
      // Remove entries with no recent activity (older than 5 min)
      const recentTimestamps = entry.timestamps.filter((t) => now - t < 300_000);
      if (recentTimestamps.length === 0 && (!entry.blockedUntil || entry.blockedUntil < now)) {
        store.delete(key);
      }
    }
  }
}, 300_000);

// ─── Core ─────────────────────────────────────────────────────────────────────

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

/**
 * Check if a request is allowed under the rate limit.
 * Call this AFTER authentication (so deviceId is known).
 */
export function checkAgentRateLimit(
  scope: keyof typeof AGENT_RATE_LIMITS,
  deviceId: string,
): RateLimitResult {
  const config = AGENT_RATE_LIMITS[scope];
  const store = getStore(scope);
  const now = Date.now();

  let entry = store.get(deviceId);
  if (!entry) {
    entry = { timestamps: [], blockedUntil: null };
    store.set(deviceId, entry);
  }

  // Check if currently blocked
  if (entry.blockedUntil && entry.blockedUntil > now) {
    const retryAfterSeconds = Math.ceil((entry.blockedUntil - now) / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  // Clear expired block
  if (entry.blockedUntil) {
    entry.blockedUntil = null;
  }

  // Sliding window: keep only timestamps within the window
  entry.timestamps = entry.timestamps.filter((t) => now - t < config.windowMs);

  // Check if over limit
  if (entry.timestamps.length >= config.maxRequests) {
    entry.blockedUntil = now + config.blockDurationMs;
    const retryAfterSeconds = Math.ceil(config.blockDurationMs / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  // Record this request
  entry.timestamps.push(now);
  return { allowed: true };
}

/**
 * Returns a 429 JSON response for rate-limited requests.
 */
export function rateLimitedResponse(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    {
      error: "rate_limited",
      message: "Muitas requisições. Tente novamente em breve.",
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
      },
    },
  );
}
