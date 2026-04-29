import net from "node:net";
import tls from "node:tls";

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
};

let redisConn: RedisConnection | null = null;

function createPersistentRedisConnection(): RedisConnection {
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
    reconnectTimer: null
  };

  function scheduleReconnect() {
    if (conn.reconnectTimer) return;
    conn.ready = false;
    // Cancel individual command timeouts and drain with null (cache miss).
    for (const pending of conn.pendingQueue) {
      clearTimeout(pending.timeoutHandle);
      pending.resolve(null);
    }
    conn.pendingQueue = [];
    // Close the old socket to free the file descriptor.
    try { socket.destroy(); } catch { /* ignore */ }
    conn.reconnectTimer = setTimeout(() => {
      conn.reconnectTimer = null;
      redisConn = createPersistentRedisConnection();
    }, 2000);
  }

  function drainQueue() {
    // Write all queued commands now that the connection is ready.
    for (const pending of conn.pendingQueue) {
      socket.write(encodeRedisCommand(pending.parts));
    }
  }

  socket.once("connect", () => {
    if (password) {
      const authCmd = username
        ? encodeRedisCommand(["AUTH", username, password])
        : encodeRedisCommand(["AUTH", password]);
      socket.write(authCmd);
    } else {
      conn.ready = true;
      drainQueue();
    }
  });

  socket.on("data", (chunk: Buffer) => {
    conn.chunks.push(chunk);
    const response = Buffer.concat(conn.chunks);

    // Wait for AUTH +OK before marking ready.
    if (!conn.ready && password) {
      const text = response.toString("utf8");
      if (text.startsWith("+OK\r\n")) {
        conn.chunks = [];
        conn.ready = true;
        drainQueue();
      } else if (text.startsWith("-") && text.includes("\r\n")) {
        scheduleReconnect();
      }
      return;
    }

    // Use a length-aware RESP parser to detect complete responses.
    // This correctly handles bulk strings whose content ends with \r\n.
    if (!isCompleteRespResponse(response)) return;

    conn.chunks = [];
    const pending = conn.pendingQueue.shift();
    if (pending) {
      clearTimeout(pending.timeoutHandle);
      try {
        pending.resolve(parseRedisResponse(response));
      } catch (err) {
        pending.reject(err instanceof Error ? err : new Error(String(err)));
      }
    }
  });

  socket.on("error", () => scheduleReconnect());
  socket.on("close", () => scheduleReconnect());
  socket.setTimeout(5000, () => scheduleReconnect());

  return conn;
}

function getOrCreateRedisConnection(): RedisConnection | null {
  if (!redisUrlEnabled) return null;
  if (!redisConn) {
    try {
      redisConn = createPersistentRedisConnection();
    } catch {
      return null;
    }
  }
  return redisConn;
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

  try {
    if (redisUrlEnabled) {
      const result = await sendRedisCommandPooled(["GET", key]);
      if (!result) {
        return null;
      }

      return parseStoredRedisCache<T>(result);
    }

    const response = await fetch(`${redisRestUrl}/get/${encodeURIComponent(key)}`, {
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

  try {
    const seconds = Math.max(1, Math.ceil(ttlMs / 1000));
    const storedValue = JSON.stringify({
      expiresAt: Date.now() + ttlMs,
      value
    });

    if (redisUrlEnabled) {
      await sendRedisCommandPooled(["SET", key, storedValue, "EX", String(seconds)]);
      return;
    }

    await fetch(`${redisRestUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisRestToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([["SET", key, storedValue, "EX", seconds]]),
      cache: "no-store"
    });
  } catch {
    // Shared cache is best-effort; the in-process cache still covers the request path.
  }
}

function parseStoredRedisCache<T>(raw: string) {
  const parsed = JSON.parse(raw) as { expiresAt: number; value: T };
  const ttlMs = parsed.expiresAt - Date.now();
  if (ttlMs <= 0) {
    return null;
  }

  return {
    value: parsed.value,
    ttlMs
  };
}

// Determines whether a Buffer contains a complete RESP response.
// Uses length-aware parsing for bulk strings ($N) to avoid false positives
// when the payload content itself ends with \r\n.
function isCompleteRespResponse(buf: Buffer): boolean {
  if (buf.length === 0) return false;

  const first = buf[0];

  // Simple string: +...\r\n
  // Error:         -...\r\n
  // Integer:       :...\r\n
  if (first === 0x2b || first === 0x2d || first === 0x3a) {
    return buf.includes(Buffer.from("\r\n"));
  }

  // Null bulk string: $-1\r\n
  if (buf.length >= 5 && buf.slice(0, 5).toString() === "$-1\r\n") {
    return true;
  }

  // Bulk string: $<length>\r\n<data>\r\n
  if (first === 0x24) {
    const headerEnd = buf.indexOf(Buffer.from("\r\n"));
    if (headerEnd === -1) return false;

    const length = Number(buf.slice(1, headerEnd).toString());
    if (!Number.isFinite(length) || length < 0) return false;

    // Total expected: header + \r\n + data + \r\n
    const expected = headerEnd + 2 + length + 2;
    return buf.length >= expected;
  }

  // For any other type, fall back to checking for \r\n terminator.
  return buf.includes(Buffer.from("\r\n"));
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
