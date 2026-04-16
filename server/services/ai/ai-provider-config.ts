import { Prisma } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

export type RuntimeAiProvider = "ollama" | "gemini" | "groq" | "openai";

const AI_PROVIDER_SITE_SETTING_KEY = "aiProvider";
const CACHE_TTL_MS = 60_000;

const aiProviderLogger = logger.child({
  scope: "ai-provider-config"
});

type CachedAiProvider = {
  value: RuntimeAiProvider;
  expiresAt: number;
};

let cachedProvider: CachedAiProvider | null = null;
let inflightProviderPromise: Promise<RuntimeAiProvider> | null = null;

function isMissingTableError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function normalizeProvider(value: unknown): RuntimeAiProvider | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (
    normalized === "ollama" ||
    normalized === "gemini" ||
    normalized === "groq" ||
    normalized === "openai"
  ) {
    return normalized;
  }

  return null;
}

function isBlank(value: string | undefined) {
  return !value || value.trim().length === 0;
}

function isLocalhostLikeUrl(value: string) {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase().trim();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";
  } catch {
    return true;
  }
}

function getEnvProvider(): RuntimeAiProvider {
  if (
    serverEnv.AI_PROVIDER === "ollama" ||
    serverEnv.AI_PROVIDER === "gemini" ||
    serverEnv.AI_PROVIDER === "groq" ||
    serverEnv.AI_PROVIDER === "openai"
  ) {
    return serverEnv.AI_PROVIDER;
  }

  return "groq";
}

export function isRuntimeAiProviderRunnable(provider: RuntimeAiProvider) {
  if (provider === "openai") {
    if (isBlank(serverEnv.openaiApiKey)) {
      return false;
    }

    if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.OPENAI_BASE_URL)) {
      return false;
    }

    return !isBlank(serverEnv.OPENAI_BASE_URL);
  }

  if (provider === "groq") {
    return !isBlank(serverEnv.groqApiKey);
  }

  if (provider === "gemini") {
    return !isBlank(serverEnv.geminiApiKey);
  }

  if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.OLLAMA_BASE_URL)) {
    return false;
  }

  return !isBlank(serverEnv.OLLAMA_BASE_URL);
}

export async function getRuntimeAiProvider(): Promise<RuntimeAiProvider> {
  const now = Date.now();
  if (cachedProvider && cachedProvider.expiresAt > now) {
    return cachedProvider.value;
  }

  if (inflightProviderPromise) {
    return inflightProviderPromise;
  }

  inflightProviderPromise = (async () => {
    try {
      const setting = await prisma.siteSetting.findUnique({
        where: {
          key: AI_PROVIDER_SITE_SETTING_KEY
        },
        select: {
          value: true
        }
      });

      const parsed =
        normalizeProvider(setting?.value) ??
        normalizeProvider((setting?.value as { provider?: unknown } | null)?.provider);
      const resolved = parsed ?? getEnvProvider();

      cachedProvider = {
        value: resolved,
        expiresAt: Date.now() + CACHE_TTL_MS
      };

      return resolved;
    } catch (error) {
      if (isMissingTableError(error)) {
        const fallback = getEnvProvider();
        cachedProvider = {
          value: fallback,
          expiresAt: Date.now() + CACHE_TTL_MS
        };
        return fallback;
      }

      aiProviderLogger.warn("Failed to resolve runtime AI provider. Falling back to env provider.", {
        error
      });

      const fallback = getEnvProvider();
      cachedProvider = {
        value: fallback,
        expiresAt: Date.now() + CACHE_TTL_MS
      };
      return fallback;
    } finally {
      inflightProviderPromise = null;
    }
  })();

  return inflightProviderPromise;
}

export function clearRuntimeAiProviderCache() {
  cachedProvider = null;
}
