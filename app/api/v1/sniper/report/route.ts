/**
 * POST /api/v1/sniper/report
 * Auth: X-API-Key (scope sniper:write)
 * Body: SniperReport — relatório enviado ao fim de cada disputa.
 * Salva como TenderDecisionFeedback vinculado à Analysis (via chave).
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireApiKey } from "@/server/services/api-keys";
import { recordSniperReport } from "@/server/services/sniper/sniper-sync-service";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

const RESULT_ENUM = z.enum( [
  "GANHOU",
  "PERDEU",
  "SEM_RESULTADO",
  "NAO_PARTICIPOU"
] );

const bodySchema = z.object( {
  chave: z.string().min( 1 ).max( 200 ),
  analysisId: z.string().nullish(),
  result: RESULT_ENUM,
  participated: z.boolean().default( true ),
  objectSummary: z.string().max( 500 ).default( "" ),
  agency: z.string().nullish(),
  verdictAtDecision: z.string().nullish(),
  scoreAtDecision: z.number().nullish(),
  reason: z.string().nullish(),
  lancesEnviados: z.number().int().nonnegative().nullish(),
  lancesRetraidos: z.number().int().nonnegative().nullish(),
  itensDisputados: z.number().int().nonnegative().nullish(),
  duracaoMs: z.number().int().nonnegative().nullish()
} );

export async function POST( request: Request ) {
  try {
    const identity = await requireApiKey( request, "sniper:write" );
    const payload = bodySchema.parse( await request.json().catch( () => ( {} ) ) );
    const result = await recordSniperReport( identity.userId, payload );
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch ( error ) {
    return handleApiRouteError( {
      error,
      route: "POST /api/v1/sniper/report",
      fallbackMessage: "Falha ao registrar relatório do sniper."
    } );
  }
}