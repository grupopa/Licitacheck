/**
 * GET  /api/api-keys        — lista chaves do usuário logado
 * POST /api/api-keys        — cria nova chave (retorna a chave apenas uma vez)
 * DELETE /api/api-keys?id=  — revoga
 *
 * Auth: sessão (cookie httpOnly). Essas chaves são usadas pela extensão
 * Sniper Comprasnet e outras integrações outbound.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createApiKey, listApiKeys, revokeApiKey } from "@/server/services/api-keys";

export const dynamic = "force-dynamic";

const createSchema = z.object( {
  name: z.string().min( 3 ).max( 80 ),
  scopes: z.array( z.string() ).default( [ "sniper:read", "sniper:write" ] )
} );

export async function GET( request: Request ) {
  try {
    const user = await requireCurrentUserForApi( request );
    const keys = await listApiKeys( user.id );
    return NextResponse.json( { ok: true, keys }, { headers: { "Cache-Control": "no-store" } } );
  } catch ( error ) {
    return handleApiRouteError( {
      error,
      route: "GET /api/api-keys",
      fallbackMessage: "Falha ao listar API keys."
    } );
  }
}

export async function POST( request: Request ) {
  try {
    const user = await requireCurrentUserForApi( request );
    const payload = createSchema.parse( await request.json().catch( () => ( {} ) ) );
    const result = await createApiKey( user.id, payload.name, payload.scopes );
    if ( !result.success || !result.key ) {
      return NextResponse.json( { ok: false, error: "Não foi possível criar a chave." }, { status: 500 } );
    }
    return NextResponse.json( { ok: true, key: result.key, id: result.id }, { headers: { "Cache-Control": "no-store" } } );
  } catch ( error ) {
    return handleApiRouteError( {
      error,
      route: "POST /api/api-keys",
      fallbackMessage: "Falha ao criar API key."
    } );
  }
}

export async function DELETE( request: Request ) {
  try {
    const user = await requireCurrentUserForApi( request );
    const id = new URL( request.url ).searchParams.get( "id" );
    if ( !id ) return NextResponse.json( { ok: false, error: "id obrigatório" }, { status: 400 } );
    const result = await revokeApiKey( user.id, id );
    return NextResponse.json( { ok: result.success }, { headers: { "Cache-Control": "no-store" } } );
  } catch ( error ) {
    return handleApiRouteError( {
      error,
      route: "DELETE /api/api-keys",
      fallbackMessage: "Falha ao revogar API key."
    } );
  }
}