/**
 * Sniper Sync Service
 *
 * Ponte entre a extensão Chrome "Sniper Comprasnet" e o Licitacheck.
 * A extensão autentica via X-API-Key (gerada em /api/api-keys pela
 * sessão web do usuário). Esta service:
 *
 *   1. resolve o `chaveCompraPncp` (o `numeroControlePncp` retornado pelo
 *      serpro em `/participacao`) para uma `Analysis`;
 *   2. monta um "preset" a partir de `OpportunityBidProfile` +
 *      `BidPricingScenario` (preço-alvo por item);
 *   3. aceita relatórios de fim de disputa e heartbeats;
 *   4. faz fallback gracioso quando não há Analysis (preset mínimo só
 *      com defaults de segurança — sem alços automáticos).
 *
 * Fallback de 3 camadas (no content.js da extensão):
 *   preset do Licitacheck (aqui) → SniperProfile (futuro) → config local.
 */
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { AppError } from "@/server/errors/app-error";

const svcLogger = logger.child({ scope: "sniper-sync" });

// Defaults de segurança reaplicados quando não há Analysis/bid profile.
const SAFE_DEFAULTS = {
  mode: "ASSISTED" as const,
  isEnabled: false,
  initialBidCents: null as number | null,
  minBidCents: null as number | null,
  maxBidCents: null as number | null,
  decrementStepCents: null as number | null,
  maxRounds: 8,
  targetWinRate: null as number | null
};

export interface SniperItemPreset {
  itemNumber: string | null;
  editalItemId: string;
  targetPriceCents: number | null;
  referencePriceCents: number | null;
  minimumViablePriceCents: number | null;
  competitivePriceCents: number | null;
}

export interface SniperPerfilPreset {
  mode: string;
  isEnabled: boolean;
  initialBidCents: number | null;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number | null;
}

export interface SniperPreset {
  presetId: string;            // id do OpportunityBidProfile ou "fallback"
  analysisId: string | null;
  chave: string;
  caseName: string | null;
  agency: string | null;
  perfil: SniperPerfilPreset;
  itens: SniperItemPreset[];
  issuedAt: string;
  expiresAt: string;            // preset refaz a cada fresh loadDisputa
}

export interface SniperPresetRequest {
  /** númeroControlePncp retornado pelo serpro /compras/{id}/participacao */
  chave: string;
  /** UASG + ano + sequencial, opcional, só p/ telemetria */
  compraIdSerpro?: string | null;
}

/* ------------------------------------------------------------------ *
 * GET PRESET
 * ------------------------------------------------------------------ */
export async function getSniperPreset(
  userId: string,
  req: SniperPresetRequest
): Promise<SniperPreset> {
  if ( !req.chave || typeof req.chave !== "string" ) {
    throw new AppError( {
      message: "chave (numeroControlePncp) obrigatória.",
      code: "SNIPER_PRESET_MISSING_CHAVE",
      statusCode: 400,
      exposeMessage: true
    } );
  }

  const chave = req.chave.trim();
  const issuedAt = new Date();
  const expiresAt = new Date( issuedAt.getTime() + 60_000 );

  // Busca Analysis do usuário cujo pncpControlNumber === chave
  const analysis = await prisma.analysis.findFirst( {
    where: { userId, pncpControlNumber: chave },
    select: {
      id: true,
      caseName: true,
      agency: true,
      kind: true,
      bidProfile: {
        select: {
          id: true,
          mode: true,
          isEnabled: true,
          initialBidCents: true,
          minBidCents: true,
          maxBidCents: true,
          decrementStepCents: true,
          maxRounds: true,
          targetWinRate: true
        }
      },
      editalItems: {
        select: {
          id: true,
          itemNumber: true,
          referenceUnitPriceCents: true
        },
        orderBy: { itemNumber: "asc" }
      }
    }
  } );

  if ( !analysis ) {
    // Sem Analysis para essa chave → preset mínimo só pra a extensão funcionar
    svcLogger.info( "preset fallback (sem analysis)", { userId, chave } );
    return {
      presetId: "fallback",
      analysisId: null,
      chave,
      caseName: null,
      agency: null,
      perfil: { ...SAFE_DEFAULTS },
      itens: [],
      issuedAt: issuedAt.toISOString(),
      expiresAt: expiresAt.toISOString()
    };
  }

  const profile = analysis.bidProfile;
  const perfil: SniperPerfilPreset = profile
    ? {
        mode: profile.mode,
        isEnabled: profile.isEnabled,
        initialBidCents: profile.initialBidCents,
        minBidCents: profile.minBidCents,
        maxBidCents: profile.maxBidCents,
        decrementStepCents: profile.decrementStepCents,
        maxRounds: profile.maxRounds,
        targetWinRate: profile.targetWinRate
      }
    : { ...SAFE_DEFAULTS };

  // Preços-alvo por item: pega a BidPricingScenario com chosenPriceCents
  // (ordem por updatedAt desc — decisão mais recente vence)
  const scenariosByItem = new Map<string, {
    target: number | null;
    reference: number | null;
    minimumViable: number | null;
    competitive: number | null;
  }>();

  if ( analysis.editalItems.length > 0 ) {
    const items = await prisma.bidPricingScenario.findMany( {
      where: { analysisId: analysis.id },
      select: {
        editalItemId: true,
        chosenPriceCents: true,
        referencePriceCents: true,
        minimumViablePriceCents: true,
        competitivePriceCents: true,
        updatedAt: true
      },
      orderBy: { updatedAt: "desc" }
    } );
    for ( const s of items ) {
      if ( !scenariosByItem.has( s.editalItemId ) ) {
        scenariosByItem.set( s.editalItemId, {
          target: s.chosenPriceCents,
          reference: s.referencePriceCents,
          minimumViable: s.minimumViablePriceCents,
          competitive: s.competitivePriceCents
        } );
      }
    }
  }

  const itens: SniperItemPreset[] = analysis.editalItems.map( ( it ) => {
    const sc = scenariosByItem.get( it.id );
    return {
      itemNumber: it.itemNumber,
      editalItemId: it.id,
      targetPriceCents: sc?.target ?? null,
      referencePriceCents: sc?.reference ?? it.referenceUnitPriceCents ?? null,
      minimumViablePriceCents: sc?.minimumViable ?? null,
      competitivePriceCents: sc?.competitive ?? null
    };
  } );

  const presetId = profile?.id ?? "fallback";

  svcLogger.info( "preset emitido", {
    userId,
    chave,
    analysisId: analysis.id,
    presetId,
    itensCount: itens.length
  } );

  return {
    presetId,
    analysisId: analysis.id,
    chave,
    caseName: analysis.caseName,
    agency: analysis.agency,
    perfil,
    itens,
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString()
  };
}

/* ------------------------------------------------------------------ *
 * REPORT (pós-disputa) → grava TenderDecisionFeedback
 * ------------------------------------------------------------------ */
export interface SniperReport {
  chave: string;
  analysisId?: string | null;
  result: "GANHOU" | "PERDEU" | "SEM_RESULTADO" | "NAO_PARTICIPOU";
  participated: boolean;
  objectSummary: string;
  agency?: string | null;
  verdictAtDecision?: string | null;
  scoreAtDecision?: number | null;
  reason?: string | null;
  // telemetria do sniper (não armazenada ainda, mas validada)
  lancesEnviados?: number | null;
  lancesRetraidos?: number | null;
  itensDisputados?: number | null;
  duracaoMs?: number | null;
}

export async function recordSniperReport(
  userId: string,
  report: SniperReport
): Promise<{ recorded: boolean; feedbackId: string | null }> {
  if ( !report?.chave || !report?.result ) {
    throw new AppError( {
      message: "Report incompleto (chave e result obrigatórios).",
      code: "SNIPER_REPORT_INVALID",
      statusCode: 400,
      exposeMessage: true
    } );
  }

  // Resolve analysisId: usa o enviado, senão busca pela chave
  let analysisId = report.analysisId ?? null;
  if ( !analysisId ) {
    const a = await prisma.analysis.findFirst( {
      where: { userId, pncpControlNumber: report.chave },
      select: { id: true }
    } );
    analysisId = a?.id ?? null;
  }

  const created = await prisma.tenderDecisionFeedback.create( {
    data: {
      userId,
      analysisId,
      objectSummary: ( report.objectSummary ?? report.chave ).slice( 0, 500 ),
      agency: report.agency ?? null,
      participated: !!report.participated,
      result: report.result,
      verdictAtDecision: report.verdictAtDecision ?? null,
      scoreAtDecision: report.scoreAtDecision ?? null,
      reason: report.reason ?? null
    }
  } );

  svcLogger.info( "report gravado", {
    userId,
    chave: report.chave,
    analysisId,
    feedbackId: created.id,
    result: report.result
  } );

  return { recorded: true, feedbackId: created.id };
}

/* ------------------------------------------------------------------ *
 * HEARTBEAT — simplesmente valida que a key está viva + marca lastUsedAt
 * (o validateApiKey no requireApiKey já faz isso). Aqui só existimos
 * p/ a extensão ter um endpoint dedicado e podermos plugar throttling
 * por usuário no futuro.
 * ------------------------------------------------------------------ */
export async function recordSniperHeartbeat(
  userId: string,
  payload: { chave?: string | null; compraIdSerpro?: string | null; armed?: boolean } | null
): Promise<{ acknowledged: true }> {
  svcLogger.debug( "heartbeat", {
    userId,
    chave: payload?.chave ?? null,
    armed: payload?.armed ?? false
  } );
  return { acknowledged: true };
}