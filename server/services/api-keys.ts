/**
 * API Keys Service
 *
 * Validação e criação de chaves de API para integrações externas
 * (extensão Chrome do sniper, webhooks, parceiros).
 *
 * A chave é armazenada apenas como hash (SHA-256 hex) no campo `keyHash`.
 * A versão em claro é retornada UMA vez na criação e nunca mais.
 *
 * Modelo Prisma: `ApiKey` (ver schema.prisma)
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { AppError } from "@/server/errors/app-error";

const apiLogger = logger.child({ scope: "api-keys" });

const KEY_PREFIX = "lck_";
const HASH_ALGO = "sha256";

export interface ApiKeyInfo {
  id: string;
  name: string;
  key: string; // só retornado na criação
  userId: string;
  scopes: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  isActive: boolean;
}

export interface ApiKeyIdentity {
  id: string;
  userId: string;
  scopes: string[];
  isActive: boolean;
  expiresAt: Date | null;
}

/* -------------------- hashing -------------------- */
function hashKey( plain: string ): string {
  return createHash( HASH_ALGO ).update( plain ).digest( "hex" );
}

export function generateApiKey(): string {
  return `${ KEY_PREFIX }${ randomBytes( 32 ).toString( "hex" ) }`;
}

/* -------------------- create -------------------- */
export async function createApiKey(
  userId: string,
  name: string,
  scopes: string[] = [ "sniper:read", "sniper:write" ]
): Promise<{ success: boolean; key: string | null; id: string | null }> {
  try {
    const plain = generateApiKey();
    const keyHash = hashKey( plain );

    const created = await prisma.apiKey.create( {
      data: {
        userId,
        name: name.slice( 0, 80 ),
        keyHash,
        permissions: scopes,
        rateLimit: 600, // 10/s
        isActive: true
      }
    } );

    apiLogger.info( "API key criada", { userId, name, id: created.id } );

    return { success: true, key: plain, id: created.id };
  } catch ( error ) {
    apiLogger.error( "Erro ao criar API key", {
      error: error instanceof Error ? error.message : "unknown"
    } );
    return { success: false, key: null, id: null };
  }
}

/* -------------------- list / revoke -------------------- */
export async function listApiKeys( userId: string ): Promise<Omit<ApiKeyInfo, "key">[]> {
  const rows = await prisma.apiKey.findMany( {
    where: { userId, isActive: true },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, name: true, permissions: true, createdAt: true,
      lastUsedAt: true, expiresAt: true, isActive: true
    }
  } );
  return rows.map( r => ( {
    id: r.id, name: r.name, userId,
    scopes: ( r.permissions as string[] ) ?? [],
    createdAt: r.createdAt, lastUsedAt: r.lastUsedAt,
    expiresAt: r.expiresAt, isActive: r.isActive
  } ) );
}

export async function revokeApiKey( userId: string, keyId: string ): Promise<{ success: boolean }> {
  try {
    await prisma.apiKey.update( {
      where: { id: keyId, userId },
      data: { isActive: false }
    } );
    return { success: true };
  } catch ( error ) {
    apiLogger.warn( "Falha ao revogar API key", { userId, keyId, error: error instanceof Error ? error.message : "?" } );
    return { success: false };
  }
}

/* -------------------- validate -------------------- */
export async function validateApiKey(
  rawKey: string | null | undefined
): Promise<{ valid: boolean; identity: ApiKeyIdentity | null }> {
  if ( !rawKey || typeof rawKey !== "string" || !rawKey.startsWith( KEY_PREFIX ) ) {
    return { valid: false, identity: null };
  }
  try {
    const keyHash = hashKey( rawKey );
    const row = await prisma.apiKey.findUnique( {
      where: { keyHash },
      select: {
        id: true, userId: true, permissions: true, isActive: true,
        expiresAt: true, lastUsedAt: true
      }
    } );
    if ( !row || !row.isActive ) return { valid: false, identity: null };
    if ( row.expiresAt && row.expiresAt.getTime() < Date.now() ) {
      return { valid: false, identity: null };
    }
    // Atualiza lastUsedAt (best-effort, não bloqueante)
    prisma.apiKey
      .update( { where: { id: row.id }, data: { lastUsedAt: new Date() } } )
      .catch( () => {} );

    return {
      valid: true,
      identity: {
        id: row.id,
        userId: row.userId,
        scopes: ( row.permissions as string[] ) ?? [],
        isActive: row.isActive,
        expiresAt: row.expiresAt
      }
    };
  } catch ( error ) {
    apiLogger.error( "Erro em validateApiKey", { error: error instanceof Error ? error.message : "?" } );
    return { valid: false, identity: null };
  }
}

/* -------------------- require helper (lança AppError 401/403) -------------------- */
export async function requireApiKey( request: Request, requiredScope = "sniper:read" ): Promise<ApiKeyIdentity> {
  const rawKey =
    request.headers.get( "x-api-key" ) ||
    new URL( request.url ).searchParams.get( "api_key" ) ||
    null;
  const { valid, identity } = await validateApiKey( rawKey );
  if ( !valid || !identity ) {
    throw new AppError( {
      message: "API key inválida ou não fornecida.",
      code: "API_KEY_UNAUTHORIZED",
      statusCode: 401,
      exposeMessage: true
    } );
  }
  if ( requiredScope && !identity.scopes.includes( requiredScope ) && !identity.scopes.includes( "*" ) ) {
    throw new AppError( {
      message: `Escopo insuficiente (requer '${ requiredScope }').`,
      code: "API_KEY_FORBIDDEN",
      statusCode: 403,
      exposeMessage: true
    } );
  }
  return identity;
}

/* -------------------- timing-safe compare (não usado agora, mas mantido) -------------------- */
export function safeEqual( a: string, b: string ): boolean {
  const ba = Buffer.from( a );
  const bb = Buffer.from( b );
  if ( ba.length !== bb.length ) return false;
  return timingSafeEqual( ba, bb );
}