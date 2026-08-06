/**
 * POST /api/v1/sniper/presets
 * Auth: X-API-Key (scope sniper:read)
 * Body: { "chave": "<numeroControlePncp>", "compraIdSerpro"?: string }
 * Resposta: preset com perfil + itens com preço-alvo.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireApiKey } from "@/server/services/api-keys";
import { getSniperPreset } from "@/server/services/sniper/sniper-sync-service";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

const bodySchema = z.object( {
  chave: z.string().min( 1 ).max( 200 ),
  compraIdSerpro: z.string().nullish()
} );

export async function POST( request: Request ) {
  try {
    const identity = await requireApiKey( request, "sniper:read" );
    const payload = bodySchema.parse( await request.json().catch( () => ( {} ) ) );
    const preset = await getSniperPreset( identity.userId, {
      chave: payload.chave,
      compraIdSerpro: payload.compraIdSerpro ?? null
    } );
    return NextResponse.json(
      { ok: true, preset },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch ( error ) {
    return handleApiRouteError( {
      error,
      route: "POST /api/v1/sniper/presets",
      fallbackMessage: "Falha ao obter preset do sniper."
    } );
  }
}