/**
 * api-rate-limit.ts
 * In-memory rate limiter for API endpoints.
 * Keyed by IP address or user ID.
 *
 * For production multi-instance deployments, use Upstash Redis.
 */

import { NextResponse } from "next/server";

interface RateLimitEntry {
  timestamps: number[];
  blockedUntil: number | null;
}

interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
  blockDurationMs: number;
}

export const API_RATE_LIMITS = {
  // AI Lab endpoints — expensive operations
  aiLab: {
    maxRequests: 10,
    windowMs: 60_000, // 10 per minute
    blockDurationMs: 60_000,
  },
  // Radar search — DB intensive
  radar: {
    maxRequests: 30,
    windowMs: 60_000, // 30 per minute
    blockDurationMs: 30_000,
  },
  // Proposals — write operations
  proposals: {
    maxRequests: 20,
    windowMs: 60_000, // 20 per minute
    blockDurationMs: 60_000,
  },
  // General API — baseline protection
  general: {
    maxRequests: 100,
    windowMs: 60_000, // 100 per minute
    blockDurationMs: 30_000,
  },
} satisfies Record<string, RateLimitConfig>;

const stores = new Map<string, Map<string, RateLimitEntry>>();

// Cleanup old entries every 5 minutes
const CLEANUP_INTERVAL = 5 * 60 * 1000;
let lastCleanup = Date.now();

function cleanup() {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL) return;
  lastCleanup = now;

  for (const [key, entries] of stores) {
    for (const [id, entry] of entries) {
      if (entry.blockedUntil && entry.blockedUntil < now) {
        entries.delete(id);
      } else {
        entry.timestamps = entry.timestamps.filter(t => t > now - 10 * 60 * 1000);
        if (entry.timestamps.length === 0 && !entry.blockedUntil) {
          entries.delete(id);
        }
      }
    }
    if (entries.size === 0) stores.delete(key);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
  retryAfterMs?: number;
}

export function checkRateLimit(
  identifier: string,
  limitKey: keyof typeof API_RATE_LIMITS = "general"
): RateLimitResult {
  cleanup();

  const config = API_RATE_LIMITS[limitKey];
  const now = Date.now();

  if (!stores.has(limitKey)) {
    stores.set(limitKey, new Map());
  }
  const store = stores.get(limitKey)!;

  if (!store.has(identifier)) {
    store.set(identifier, { timestamps: [], blockedUntil: null });
  }
  const entry = store.get(identifier)!;

  // Check if blocked
  if (entry.blockedUntil && entry.blockedUntil > now) {
    return {
      allowed: false,
      remaining: 0,
      resetMs: entry.blockedUntil - now,
      retryAfterMs: entry.blockedUntil - now,
    };
  }

  // Remove old timestamps
  entry.timestamps = entry.timestamps.filter(t => t > now - config.windowMs);

  // Check limit
  if (entry.timestamps.length >= config.maxRequests) {
    entry.blockedUntil = now + config.blockDurationMs;
    return {
      allowed: false,
      remaining: 0,
      resetMs: config.windowMs,
      retryAfterMs: config.blockDurationMs,
    };
  }

  // Add current request
  entry.timestamps.push(now);
  return {
    allowed: true,
    remaining: config.maxRequests - entry.timestamps.length,
    resetMs: config.windowMs,
  };
}

export function getClientIdentifier(request: Request, userId?: string): string {
  // Prefer user ID if authenticated
  if (userId) return `user:${userId}`;

  // Fall back to IP
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0].trim() : "unknown";
  return `ip:${ip}`;
}

export function rateLimitResponse(result: RateLimitResult): NextResponse {
  return NextResponse.json(
    {
      error: "Rate limit exceeded. Please slow down.",
      retryAfterMs: result.retryAfterMs,
    },
    {
      status: 429,
      headers: {
        "Retry-After": Math.ceil((result.retryAfterMs || 0) / 1000).toString(),
        "X-RateLimit-Remaining": result.remaining.toString(),
        "X-RateLimit-Reset": result.resetMs.toString(),
      },
    }
  );
}

// Helper to wrap API route handlers
export function withRateLimit<T extends Request>(
  request: T,
  limitKey: keyof typeof API_RATE_LIMITS,
  handler: () => Promise<NextResponse>,
  userId?: string
): Promise<NextResponse> {
  const identifier = getClientIdentifier(request as Request, userId);
  const result = checkRateLimit(identifier, limitKey);

  if (!result.allowed) {
    return Promise.resolve(rateLimitResponse(result));
  }

  return handler();
}
