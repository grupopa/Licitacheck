import net from "node:net";
import tls from "node:tls";

import { logger } from "@/server/infra/logging/logger";

type CacheEntry<T> = {
  expiresAt: number;
  value: T;
};

type RouteMemoryCacheOptions = {
  maxEntries: number;
};

type SharedRouteCacheGetOptions<T> = {
  memoryCache: ReturnType<typeof createRouteMemoryCache<T>>;
  key: string;
};

type SharedRouteCacheSetOptions<T> = {
  memoryCache: ReturnType<typeof createRouteMemoryCache<T>>;
  key: string;
  value: T;
  ttlMs: number;
};

const redisRestUrl = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, "");
const redisRestToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const redisConnectionUrl = process.env.REDIS_URL?.trim();
const redisRestEnabled = Boolean(redisRestUrl && redisRestToken);
const redisUrlEnabled = Boolean(redisConnectionUrl);
const redisEnabled = redisRestEnabled || redisUrlEnabled;

// Namespace prefix to avoid key collisions between environments/services.
const CACHE_KEY_PREFIX = process.env.REDIS_KEY_PREFIX ?? "licitacheck";

// ---------------------------------------------------------------------------
// Persistent Redis TCP connection pool (single persistent socket per process).
// Replaces the previous per-command connect/disconnect pattern which added
// a full TCP/TLS handshake (~50-150ms) to every cache read and write.
// ---------------------------------------------------------------------------

type PendingCommand = {
  resolve: (value: string | null) => void;
  reject: (error: Error) => void;
  parts: string[];
  timeoutHandle: ReturnType<typeof setTimeout>;
};

type RedisConnection = {
  socket: net.Socket | tls.TLSSocket;
  ready: boolean;
  pendingQueue: PendingCommand[];
  chunks: Buffer[];
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  reconnectAttempts: number;
  keepaliveTimer: ReturnType<typeof setInterval> | null;
};

let redisConn: RedisConnection | null = null;

// Exponential backoff: 1s, 2s, 4s, 8s, capped at 30s.
function getReconnectDelay(attempts: number): number {
  return Math.min(1000 * Math.pow(2, attempts), 30_000);
}

function createPersistentRedisConnection(reconnectAttempts = 0): RedisConnection {
  if (!redisConnectionUrl) throw new Error("No REDIS_URL configured");

  const parsedUrl = new URL(redisConnectionUrl);
  const isTls = parsedUrl.protocol === "rediss:";
  const port = parsedUrl.port ? Number(parsedUrl.port) : 6379;
  const password = decodeURIComponent(parsedUrl.password || "");
  const username = decodeURIComponent(parsedUrl.username || "");

  const socket: net.Socket | tls.TLSSocket = isTls
    ? tls.connect({ host: parsedUrl.hostname, port, servername: parsedUrl.hostname })
    : net.connect({ host: parsedUrl.hostname, port });

  const conn: RedisConnection = {
    socket,
    ready: false,
    pendingQueue: [],
    chunks: [],
    reconnectTimer: null,
    reconnectAttempts,
    keepaliveTimer: null
  };

  function scheduleReconnect() {
    if (conn.reconnectTimer) return;
    conn.ready = false;

    // Stop keepalive pings.
    if (conn.keepaliveTimer) {
      clearInterval(conn.keepaliveTimer);
      conn.keepaliveTimer = null;
    }

    // Drain pending commands as cache misses so callers don't hang.
    for (const pending of conn.pendingQueue) {
      clearTimeout(pending.timeoutHandle);
      pending.resolve(null);
    }
    conn.pendingQueue = [];

    // Close the old socket to free the file descriptor.
    try { socket.destroy(); } catch (error) { logger.warn("Failed to destroy redis socket", { error: String(error) }); }

    const delay = getReconnectDelay(conn.reconnectAttempts);
    conn.reconnectTimer = setTimeout(() => {
      conn.reconnectTimer = null;
      redisConn = createPersistentRedisConnection(conn.reconnectAttempts + 1);
    }, delay);
  }

  function drainQueue() {
    // Write all queued commands now that the connection is ready.
    for (const pending of conn.pendingQueue) {
      socket.write(encodeRedisCommand(pending.parts));
    }
  }

  function startKeepalive() {
    // Send PING every 30s to keep the connection alive and detect dead sockets
    // without relying on socket.setTimeout (which fires on any inactivity,
    // including idle periods between legitimate cache operations).
    conn.keepaliveTimer = setInterval(() => {
      if (!conn.ready) return;
      // Fire-and-forget PING — enqueue as a real command so the response
      // is consumed by the queue and doesn't desync pending commands.
      void sendRedisCommandPooled(["PING"]);
    }, 30_000);
    // Don't keep the process alive just for keepalive pings.
    if (conn.keepaliveTimer.unref) conn.keepaliveTimer.unref();
  }

  socket.once("connect", () => {
    if (password) {
      const authCmd = username
        ? encodeRedisCommand(["AUTH", username, password])
        : encodeRedisCommand(["AUTH", password]);
      socket.write(authCmd);
    } else {
      conn.ready = true;
      conn.reconnectAttempts = 0;
      drainQueue();
      startKeepalive();
    }
  });

  socket.on("data", (chunk: Buffer) => {
    conn.chunks.push(chunk);

    // Wait for AUTH +OK before marking ready.
    if (!conn.ready && password) {
      const response = Buffer.concat(conn.chunks);
      const text = response.toString("utf8");
      if (text.startsWith("+OK\r\n")) {
        conn.chunks = [];
        conn.ready = true;
        conn.reconnectAttempts = 0;
        drainQueue();
        startKeepalive();
      } else if (text.startsWith("-") && text.includes("\r\n")) {
        scheduleReconnect();
      }
      return;
    }

    // Process all complete RESP responses from the accumulated buffer.
    // A single data event may contain multiple responses (e.g. pipelined replies),
    // so we loop until no more complete responses remain.
    let buf = Buffer.concat(conn.chunks);
    conn.chunks = [];

    while (buf.length > 0) {
      const consumed = getRespResponseLength(buf);
      if (consumed === 0) {
        // Incomplete response — save remainder and wait for more data.
        conn.chunks = [buf];
        break;
      }

      const responseSlice = buf.slice(0, consumed);
      buf = buf.slice(consumed);

      const pending = conn.pendingQueue.shift();
      if (pending) {
        clearTimeout(pending.timeoutHandle);
        try {
          pending.resolve(parseRedisResponse(responseSlice));
        } catch (err) {
          pending.reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
    }
  });

  socket.on("error", () => scheduleReconnect());
  socket.on("close", () => scheduleReconnect());

  return conn;
}

const redisConnPromise: Promise<RedisConnection | null> | null = null;

function getOrCreateRedisConnection(): RedisConnection | null {
  if (!redisUrlEnabled) return null;
  if (redisConn) return redisConn;
  try {
    return createPersistentRedisConnection(0);
  } catch {
    return null;
  }
}

async function sendRedisCommandPooled(parts: string[]): Promise<string | null> {
  const conn = getOrCreateRedisConnection();
  if (!conn) return null;

  return new Promise<string | null>((resolve, reject) => {
    const wrappedResolve = (value: string | null) => {
      clearTimeout(pending.timeoutHandle);
      resolve(value);
    };
    const wrappedReject = (err: Error) => {
      clearTimeout(pending.timeoutHandle);
      reject(err);
    };

    // Placeholder — timeoutHandle assigned immediately after.
    const pending: PendingCommand = {
      resolve: wrappedResolve,
      reject: wrappedReject,
      parts,
      timeoutHandle: setTimeout(() => {
        const idx = conn.pendingQueue.indexOf(pending);
        if (idx !== -1) conn.pendingQueue.splice(idx, 1);
        resolve(null);
      }, 1500)
    };

    conn.pendingQueue.push(pending);

    // Write immediately if ready (pipelining — responses matched by queue order).
    if (conn.ready) {
      conn.socket.write(encodeRedisCommand(parts));
    }
    // If not ready, drainQueue() will write after AUTH completes.
  });
}

// ---------------------------------------------------------------------------

export function createRouteMemoryCache<T>(options: RouteMemoryCacheOptions) {
  const cache = new Map<string, CacheEntry<T>>();

  function prune(now = Date.now()) {
    for (const [key, entry] of cache) {
      if (entry.expiresAt <= now) {
        cache.delete(key);
      }
    }

    while (cache.size > options.maxEntries) {
      const oldestKey = cache.keys().next().value as string | undefined;
      if (!oldestKey) {
        break;
      }

      cache.delete(oldestKey);
    }
  }

  return {
    get(key: string) {
      const entry = cache.get(key);
      if (!entry) {
        return null;
      }

      if (entry.expiresAt <= Date.now()) {
        cache.delete(key);
        return null;
      }

      // Move to end to approximate LRU eviction order.
      cache.delete(key);
      cache.set(key, entry);

      return entry.value;
    },
    set(key: string, value: T, ttlMs: number) {
      cache.set(key, {
        value,
        expiresAt: Date.now() + ttlMs
      });
      prune();
    },
    delete(key: string) {
      cache.delete(key);
    },
    clearExpired() {
      prune();
    }
  };
}

export async function getSharedRouteCache<T>(options: SharedRouteCacheGetOptions<T>) {
  const localHit = options.memoryCache.get(options.key);
  if (localHit) {
    return {
      value: localHit,
      layer: "memory" as const
    };
  }

  const redisHit = await readRedisCache<T>(options.key);
  if (!redisHit) {
    return null;
  }

  options.memoryCache.set(options.key, redisHit.value, redisHit.ttlMs);

  return {
    value: redisHit.value,
    layer: "redis" as const
  };
}

export async function setSharedRouteCache<T>(options: SharedRouteCacheSetOptions<T>) {
  options.memoryCache.set(options.key, options.value, options.ttlMs);
  await writeRedisCache(options.key, options.value, options.ttlMs);
}

export function isSharedRouteCacheConfigured() {
  return redisEnabled;
}

async function readRedisCache<T>(key: string) {
  if (!redisEnabled) {
    return null;
  }

  const namespacedKey = `${CACHE_KEY_PREFIX}:${key}`;

  try {
    if (redisUrlEnabled) {
      const result = await sendRedisCommandPooled(["GET", namespacedKey]);
      if (!result) {
        return null;
      }

      return parseStoredRedisCache<T>(result);
    }

    const response = await fetch(`${redisRestUrl}/get/${encodeURIComponent(namespacedKey)}`, {
      headers: {
        Authorization: `Bearer ${redisRestToken}`
      },
      cache: "no-store"
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { result?: string | null };
    if (!data.result) {
      return null;
    }

    return parseStoredRedisCache<T>(data.result);
  } catch {
    return null;
  }
}

async function writeRedisCache<T>(key: string, value: T, ttlMs: number) {
  if (!redisEnabled) {
    return;
  }

  const namespacedKey = `${CACHE_KEY_PREFIX}:${key}`;

  try {
    const seconds = Math.max(1, Math.ceil(ttlMs / 1000));
    const storedValue = JSON.stringify({
      expiresAt: Date.now() + ttlMs,
      value
    });

    if (redisUrlEnabled) {
      await sendRedisCommandPooled(["SET", namespacedKey, storedValue, "EX", String(seconds)]);
      return;
    }

    await fetch(`${redisRestUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisRestToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([["SET", namespacedKey, storedValue, "EX", seconds]]),
      cache: "no-store"
    });
  } catch (error) {
    logger.warn("Shared cache SET failed", { error: String(error) });
  }
}

function parseStoredRedisCache<T>(raw: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as Record<string, unknown>).expiresAt !== "number" ||
    !("value" in (parsed as Record<string, unknown>))
  ) {
    return null;
  }

  const { expiresAt, value } = parsed as { expiresAt: number; value: T };
  const ttlMs = expiresAt - Date.now();
  if (ttlMs <= 0) {
    return null;
  }

  return { value, ttlMs };
}

// Returns the number of bytes that form a complete RESP response at the start
// of `buf`, or 0 if the response is not yet complete. Handles all RESP types
// including arrays (*), so pipelined responses are correctly framed.
function getRespResponseLength(buf: Buffer): number {
  if (buf.length === 0) return 0;

  const first = buf[0];

  // Simple string (+), error (-), integer (:)
  if (first === 0x2b || first === 0x2d || first === 0x3a) {
    const end = buf.indexOf(Buffer.from("\r\n"));
    if (end === -1) return 0;
    return end + 2;
  }

  // Bulk string ($)
  if (first === 0x24) {
    const headerEnd = buf.indexOf(Buffer.from("\r\n"));
    if (headerEnd === -1) return 0;
    const length = Number(buf.slice(1, headerEnd).toString());
    // Null bulk string: $-1\r\n
    if (length === -1) return headerEnd + 2;
    if (!Number.isFinite(length) || length < 0) return 0;
    const total = headerEnd + 2 + length + 2;
    return buf.length >= total ? total : 0;
  }

  // Array (*)
  if (first === 0x2a) {
    const headerEnd = buf.indexOf(Buffer.from("\r\n"));
    if (headerEnd === -1) return 0;
    const count = Number(buf.slice(1, headerEnd).toString());
    // Null array: *-1\r\n
    if (count === -1) return headerEnd + 2;
    if (!Number.isFinite(count) || count < 0) return 0;
    let offset = headerEnd + 2;
    for (let i = 0; i < count; i++) {
      const elementLen = getRespResponseLength(buf.slice(offset));
      if (elementLen === 0) return 0;
      offset += elementLen;
    }
    return offset;
  }

  // Unknown type — scan for \r\n as fallback.
  const end = buf.indexOf(Buffer.from("\r\n"));
  return end === -1 ? 0 : end + 2;
}

function encodeRedisCommand(parts: string[]) {
  return Buffer.from(
    `*${parts.length}\r\n${parts
      .map((part) => {
        const bytes = Buffer.byteLength(part);
        return `$${bytes}\r\n${part}\r\n`;
      })
      .join("")}`
  );
}

function parseRedisResponse(buffer: Buffer) {
  const text = buffer.toString("utf8");

  if (text.startsWith("$-1")) {
    return null;
  }

  if (text.startsWith("+")) {
    return text.slice(1).split("\r\n")[0] ?? null;
  }

  if (text.startsWith("$")) {
    const separatorIndex = text.indexOf("\r\n");
    const length = Number(text.slice(1, separatorIndex));
    if (!Number.isFinite(length) || length < 0) {
      return null;
    }

    return text.slice(separatorIndex + 2, separatorIndex + 2 + length);
  }

  if (text.startsWith("-")) {
    throw new Error(text.slice(1).split("\r\n")[0] ?? "Redis error");
  }

  return null;
}

export function createRequestCacheKey(input: {
  scope: string;
  userId?: string | null;
  url: string;
}) {
  const parsed = new URL(input.url);
  const params = Array.from(parsed.searchParams.entries()).sort(([leftKey, leftValue], [rightKey, rightValue]) => {
    const keyCompare = leftKey.localeCompare(rightKey);
    return keyCompare !== 0 ? keyCompare : leftValue.localeCompare(rightValue);
  });

  return JSON.stringify({
    scope: input.scope,
    userId: input.userId ?? null,
    pathname: parsed.pathname,
    params
  });
}
