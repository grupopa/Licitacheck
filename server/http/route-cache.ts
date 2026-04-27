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
      const result = await sendRedisCommand(["GET", key]);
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
      await sendRedisCommand(["SET", key, storedValue, "EX", String(seconds)]);
      return;
    }

    await fetch(`${redisRestUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisRestToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        [
          "SET",
          key,
          storedValue,
          "EX",
          seconds
        ]
      ]),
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

async function sendRedisCommand(parts: string[]) {
  if (!redisConnectionUrl) {
    return null;
  }

  const parsedUrl = new URL(redisConnectionUrl);
  const isTls = parsedUrl.protocol === "rediss:";
  const port = parsedUrl.port ? Number(parsedUrl.port) : 6379;
  const password = decodeURIComponent(parsedUrl.password || "");
  const username = decodeURIComponent(parsedUrl.username || "");
  const socket = isTls
    ? tls.connect({
        host: parsedUrl.hostname,
        port,
        servername: parsedUrl.hostname
      })
    : net.connect({
        host: parsedUrl.hostname,
        port
      });

  const commands = password
    ? [encodeRedisCommand(username ? ["AUTH", username, password] : ["AUTH", password]), encodeRedisCommand(parts)]
    : [encodeRedisCommand(parts)];

  return await new Promise<string | null>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const timeout = setTimeout(() => {
      socket.destroy();
      resolve(null);
    }, 1000);

    socket.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    socket.on("data", (chunk) => {
      chunks.push(chunk);
      const response = Buffer.concat(chunks);
      const text = response.toString("utf8");

      if (password && text.startsWith("+OK\r\n") && commands.length === 2) {
        chunks.length = 0;
        commands.shift();
        socket.write(commands[0]);
        return;
      }

      clearTimeout(timeout);
      socket.end();
      resolve(parseRedisResponse(response));
    });

    socket.write(commands[0]);
  });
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
