import { validateApiKey, logApiKeyUsage, type ApiKeyScope } from "./api-key-service";

export type AuthenticatedApiKey = {
  apiKeyId: string;
  workspaceId: string;
  scopes: string[];
  rateLimitPerMin: number;
};

/**
 * Extract and validate API key from request.
 * Checks for `Authorization: Bearer lc_sk_...` or `X-API-Key: lc_sk_...` header.
 */
export async function authenticateApiKey(
  request: Request
): Promise<AuthenticatedApiKey | null> {
  const authHeader = request.headers.get("authorization");
  const xApiKey = request.headers.get("x-api-key");

  let rawKey: string | null = null;

  if (xApiKey) {
    rawKey = xApiKey;
  } else if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith("lc_sk_")) {
      rawKey = token;
    }
  }

  if (!rawKey) return null;

  const result = await validateApiKey(rawKey);
  if (!result.valid || !result.apiKeyId || !result.workspaceId) return null;

  return {
    apiKeyId: result.apiKeyId,
    workspaceId: result.workspaceId,
    scopes: result.scopes ?? [],
    rateLimitPerMin: result.rateLimitPerMin ?? 60,
  };
}

/**
 * Check if the API key has the required scope.
 */
export function hasScope(scopes: string[], required: ApiKeyScope): boolean {
  return scopes.includes(required) || scopes.includes("*");
}

/**
 * Middleware-style helper: authenticate + check scope.
 * Returns { error: Response } on failure, { auth } on success.
 */
export async function requireApiKeyScope(
  request: Request,
  requiredScope: ApiKeyScope
): Promise<{ auth: AuthenticatedApiKey } | { error: Response }> {
  const auth = await authenticateApiKey(request);
  if (!auth) {
    return {
      error: Response.json(
        { error: "Invalid or missing API key. Use Authorization: Bearer lc_sk_... or X-API-Key header." },
        { status: 401 }
      ),
    };
  }

  if (!hasScope(auth.scopes, requiredScope)) {
    return {
      error: Response.json(
        { error: `Insufficient scope. Required: ${requiredScope}` },
        { status: 403 }
      ),
    };
  }

  return { auth };
}

/**
 * Simple in-memory rate limiter per API key.
 */
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function checkApiKeyRateLimit(apiKeyId: string, limitPerMin: number): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const entry = rateLimitStore.get(apiKeyId);

  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(apiKeyId, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (entry.count >= limitPerMin) return false;
  entry.count++;
  return true;
}

/**
 * Log API usage and rate limit status.
 */
export function recordApiUsage(
  auth: AuthenticatedApiKey,
  endpoint: string,
  method: string,
  statusCode: number,
  durationMs: number
) {
  logApiKeyUsage(auth.apiKeyId, endpoint, method, statusCode, durationMs).catch(() => {});
}
