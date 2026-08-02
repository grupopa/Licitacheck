import { Prisma } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

export type RuntimeAiProvider = "ollama" | "gemini" | "groq" | "deepseek" | "openai";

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
    normalized === "openai" ||
    normalized === "deepseek" ||
    normalized === "groq" ||
    normalized === "gemini" ||
    normalized === "ollama"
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
  return normalizeProvider(serverEnv.AI_PROVIDER) ?? "openai";
}

export function isRuntimeAiProviderRunnable(provider: RuntimeAiProvider) {
  if (provider === "openai") {
    if (isBlank(serverEnv.openaiApiKey) || isBlank(serverEnv.OPENAI_BASE_URL)) {
      return false;
    }

    if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.OPENAI_BASE_URL)) {
      return false;
    }

    return true;
  }

  if (provider === "groq") {
    if (isBlank(serverEnv.groqApiKey) || isBlank(serverEnv.GROQ_BASE_URL)) {
      return false;
    }

    if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.GROQ_BASE_URL)) {
      return false;
    }

    return true;
  }

  if (provider === "deepseek") {
    if (isBlank(serverEnv.deepseekApiKey) || isBlank(serverEnv.DEEPSEEK_BASE_URL)) {
      return false;
    }

    if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.DEEPSEEK_BASE_URL)) {
      return false;
    }

    return true;
  }

  if (provider === "gemini") {
    if (isBlank(serverEnv.geminiApiKey) || isBlank(serverEnv.GEMINI_BASE_URL)) {
      return false;
    }

    if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.GEMINI_BASE_URL)) {
      return false;
    }

    return true;
  }

  if (isBlank(serverEnv.OLLAMA_BASE_URL)) {
    return false;
  }

  if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.OLLAMA_BASE_URL)) {
    return false;
  }

  return true;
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
