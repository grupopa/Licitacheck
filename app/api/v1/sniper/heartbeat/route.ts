/**
 * POST /api/v1/sniper/heartbeat
 * Auth: X-API-Key (scope sniper:read)
 * Body (opcional): { "chave"?: string, "compraIdSerpro"?: string, "armed"?: boolean }
 * Resposta: { ok: true }
 *
 * Validação efetiva é o requireApiKey (atualiza lastUsedAt). Endpoint
 * dedicado p/ telemetria e futuro throttling por usuário.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireApiKey } from "@/server/services/api-keys";
import { recordSniperHeartbeat } from "@/server/services/sniper/sniper-sync-service";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

const bodySchema = z.object( {
  chave: z.string().nullish(),
  compraIdSerpro: z.string().nullish(),
  armed: z.boolean().nullish()
} );

export async function POST( request: Request ) {
  try {
    const identity = await requireApiKey( request, "sniper:read" );
    const payload = bodySchema.parse( await request.json().catch( () => ( {} ) ) );
    const result = await recordSniperHeartbeat( identity.userId, {
      chave: payload.chave ?? null,
      compraIdSerpro: payload.compraIdSerpro ?? null,
      armed: payload.armed ?? false
    } );
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch ( error ) {
    return handleApiRouteError( {
      error,
      route: "POST /api/v1/sniper/heartbeat",
      fallbackMessage: "Falha ao registrar heartbeat."
    } );
  }
}