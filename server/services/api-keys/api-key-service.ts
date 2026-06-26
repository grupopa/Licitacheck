import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

const apiKeyLogger = logger.child({ scope: "api-keys" });

const KEY_PREFIX = "lc_sk";
const KEY_LENGTH = 48;

export type ApiKeyScope =
  | "opportunities:read"
  | "contracts:read"
  | "proposals:read"
  | "proposals:write"
  | "analyses:read"
  | "radar:read";

export type CreateApiKeyInput = {
  workspaceId: string;
  name: string;
  scopes: ApiKeyScope[];
  rateLimitPerMin?: number;
  expiresAt?: Date;
};

export type ApiKeyResult = {
  id: string;
  name: string;
  keyPrefix: string;
  fullKey: string; // Only returned once at creation
  scopes: string[];
  rateLimitPerMin: number;
  expiresAt: Date | null;
  createdAt: Date;
};

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function generateKey(): string {
  const raw = randomBytes(KEY_LENGTH).toString("base64url");
  return `${KEY_PREFIX}_${raw}`;
}

export async function createApiKey(input: CreateApiKeyInput): Promise<ApiKeyResult> {
  const fullKey = generateKey();
  const keyHash = hashKey(fullKey);
  const keyPrefix = fullKey.slice(0, 12);

  const apiKey = await prisma.apiKey.create({
    data: {
      workspaceId: input.workspaceId,
      name: input.name,
      keyPrefix,
      keyHash,
      scopes: input.scopes,
      rateLimitPerMin: input.rateLimitPerMin ?? 60,
      expiresAt: input.expiresAt,
    },
  });

  apiKeyLogger.info("API key created", {
    id: apiKey.id,
    workspaceId: input.workspaceId,
    name: input.name,
    scopes: input.scopes,
  });

  return {
    id: apiKey.id,
    name: apiKey.name,
    keyPrefix: apiKey.keyPrefix,
    fullKey,
    scopes: apiKey.scopes,
    rateLimitPerMin: apiKey.rateLimitPerMin,
    expiresAt: apiKey.expiresAt,
    createdAt: apiKey.createdAt,
  };
}

export async function validateApiKey(rawKey: string): Promise<{
  valid: boolean;
  apiKeyId?: string;
  workspaceId?: string;
  scopes?: string[];
  rateLimitPerMin?: number;
}> {
  const keyHash = hashKey(rawKey);

  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash },
    select: {
      id: true,
      workspaceId: true,
      scopes: true,
      rateLimitPerMin: true,
      isActive: true,
      expiresAt: true,
    },
  });

  if (!apiKey) return { valid: false };
  if (!apiKey.isActive) return { valid: false };
  if (apiKey.expiresAt && apiKey.expiresAt < new Date()) return { valid: false };

  // Update lastUsedAt asynchronously
  prisma.apiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => {});

  return {
    valid: true,
    apiKeyId: apiKey.id,
    workspaceId: apiKey.workspaceId,
    scopes: apiKey.scopes,
    rateLimitPerMin: apiKey.rateLimitPerMin,
  };
}

export async function listApiKeys(workspaceId: string) {
  return prisma.apiKey.findMany({
    where: { workspaceId },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      rateLimitPerMin: true,
      isActive: true,
      lastUsedAt: true,
      expiresAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function revokeApiKey(id: string, workspaceId: string) {
  return prisma.apiKey.updateMany({
    where: { id, workspaceId },
    data: { isActive: false },
  });
}

export async function logApiKeyUsage(
  apiKeyId: string,
  endpoint: string,
  method: string,
  statusCode: number,
  durationMs: number
) {
  return prisma.apiKeyUsageLog.create({
    data: { apiKeyId, endpoint, method, statusCode, durationMs },
  });
}
