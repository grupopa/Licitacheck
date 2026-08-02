/**
 * Serviço de API Keys
 * 
 * Gerencia chaves de API para acessos de terceiros
 * 
 * NOTA: Este serviço requer Prisma migration para adicionar o model:
 * ApiKey ao schema.prisma
 */

import { prisma as prismaClient } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { randomBytes } from "crypto";

const apiKeyLogger = logger.child({ scope: "api-keys" });

// Cast para any até que o model seja adicionado ao Prisma schema
const prisma = prismaClient as any;

export interface ApiKey {
  id: string;
  key: string;
  name: string;
  userId: string;
  permissions: string[];
  rateLimit: number;
  createdAt: Date;
  expiresAt?: Date;
  isActive: boolean;
}

/**
 * Gera uma nova API key
 */
export function generateApiKey(): string {
  return `lck_${randomBytes(32).toString("hex")}`;
}

/**
 * Cria uma nova API key para um usuário
 */
export async function createApiKey(
  userId: string,
  name: string,
  permissions: string[] = ["read:opportunities"],
  rateLimit: number = 60
): Promise<ApiKey | null> {
  try {
    const key = generateApiKey();
    const keyHash = Buffer.from(key).toString("base64");

    const apiKey = await prisma.apiKey.create({
      data: {
        userId,
        name,
        keyHash,
        permissions,
        rateLimit,
        isActive: true,
      },
    });

    apiKeyLogger.info("Nova API key criada", { userId, name });

    return {
      id: apiKey.id,
      key,
      name: apiKey.name,
      userId: apiKey.userId,
      permissions: apiKey.permissions as string[],
      rateLimit: apiKey.rateLimit,
      createdAt: apiKey.createdAt,
      expiresAt: apiKey.expiresAt || undefined,
      isActive: apiKey.isActive,
    };
  } catch (error) {
    apiKeyLogger.error("Erro ao criar API key", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}

/**
 * Valida uma API key
 */
export function validateApiKey(key: string): boolean {
  if (process.env.NODE_ENV === "development") {
    if (key.startsWith("lck_test_") || key === "test_api_key") {
      return true;
    }
  }

  return key.startsWith("lck_") && key.length === 72;
}

/**
 * Verifica se uma API key é válida e retorna seus dados
 */
export async function getApiKeyData(key: string): Promise<ApiKey | null> {
  if (!validateApiKey(key)) {
    return null;
  }

  try {
    const keyHash = Buffer.from(key).toString("base64");

    const apiKey = await prisma.apiKey.findFirst({
      where: {
        keyHash,
        isActive: true,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ],
      },
    });

    if (!apiKey) {
      return null;
    }

    return {
      id: apiKey.id,
      key: key,
      name: apiKey.name,
      userId: apiKey.userId,
      permissions: apiKey.permissions as string[],
      rateLimit: apiKey.rateLimit,
      createdAt: apiKey.createdAt,
      expiresAt: apiKey.expiresAt || undefined,
      isActive: apiKey.isActive,
    };
  } catch (error) {
    apiKeyLogger.error("Erro ao validar API key", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}

/**
 * Revoga uma API key
 */
export async function revokeApiKey(keyId: string): Promise<boolean> {
  try {
    await prisma.apiKey.update({
      where: { id: keyId },
      data: { isActive: false },
    });

    apiKeyLogger.info("API key revogada", { keyId });
    return true;
  } catch (error) {
    apiKeyLogger.error("Erro ao revogar API key", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return false;
  }
}

/**
 * Lista as API keys de um usuário
 */
export async function listUserApiKeys(userId: string): Promise<ApiKey[]> {
  try {
    const keys = await prisma.apiKey.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });

    return keys.map((key: any) => ({
      id: key.id,
      key: "lck_************",
      name: key.name,
      userId: key.userId,
      permissions: key.permissions as string[],
      rateLimit: key.rateLimit,
      createdAt: key.createdAt,
      expiresAt: key.expiresAt || undefined,
      isActive: key.isActive,
    }));
  } catch (error) {
    apiKeyLogger.error("Erro ao listar API keys", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return [];
  }
}
