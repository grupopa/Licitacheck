/**
 * API Keys Service (DESABILITADO)
 *
 * Feature experimental temporariamente desabilitada.
 * Requer modelos Prisma: apiKey, apiKeyUsageLog
 */

export interface ApiKeyInfo {
  id: string;
  name: string;
  key: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
}

export async function createApiKey(
  _userId: string,
  _name: string,
  _scopes: string[]
): Promise<{ success: boolean; key: string | null }> {
  return { success: false, key: null };
}

export async function listApiKeys(_userId: string): Promise<ApiKeyInfo[]> {
  return [];
}

export async function revokeApiKey(
  _userId: string,
  _keyId: string
): Promise<{ success: boolean }> {
  return { success: false };
}

export async function validateApiKey(
  _key: string
): Promise<{ valid: boolean; userId: string | null }> {
  return { valid: false, userId: null };
}

export async function logApiKeyUsage(
  _keyId: string,
  _endpoint: string,
  _method: string
): Promise<void> {
  // No-op
}
