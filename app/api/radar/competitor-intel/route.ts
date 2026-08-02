/**
 * Rotas de Inteligência de Concorrentes e Radar de Recorrência
 *
 * GET  /api/radar/competitor-intel?cnpj=XXX — Inteligência de um concorrente
 *      → Fonte primária: AI Lab (/intelligence/competitor)
 *      → Fallback: serviço local
 * POST /api/radar/competitor-intel — Comparativo de concorrentes
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  gerarInteligenciaConcorrente,
  gerarComparativoConcorrentes,
  buscarContratosFornecedor,
  type ConcorrenteProfile
} from '@/server/services/radar/competitor-intelligence-service';
import { consultarSancoes } from '@/server/services/radar/sancoes-service';
import {
  getCompetitorIntelligence,
  isCapabilityEnabled
} from '@/server/infra/clients/ai-lab';
import { logger } from '@/server/infra/logging/logger';
import { requireCurrentUserForApi } from '@/server/auth/session';

const routeLogger = logger.child({ scope: 'competitor-intel' });

// ─── GET /api/radar/competitor-intel?cnpj=XXX ────────────────────────────────

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);
  } catch {
    return NextResponse.json({ error: 'Autenticação necessária.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const cnpj = searchParams.get('cnpj');

  if (!cnpj || cnpj.replace(/\D/g, '').length !== 14) {
    return NextResponse.json({ error: 'CNPJ inválido. Use ?cnpj=00000000000000' }, { status: 400 });
  }

  const cnpjLimpo = cnpj.replace(/\D/g, '');

  // Tenta AI Lab primeiro se disponível
  if (isCapabilityEnabled('intelligence')) {
    try {
      const aiLabProfile = await getCompetitorIntelligence(cnpjLimpo);
      routeLogger.info('Perfil de concorrente via AI Lab', { cnpj: cnpjLimpo });

      const sancoes = await consultarSancoes(cnpjLimpo);
      const temSancao = Object.values(sancoes).some(s => s?.status === 'COM_SANCAO');
      if (temSancao) {
        aiLabProfile.alertas.unshift(
          '🚫 EMPRESA COM SANÇÕES ATIVAS — verifique CEIS/CNEP/TCU antes de fechar contratos.'
        );
      }

      return NextResponse.json({ ...aiLabProfile, sancoes });
    } catch (error) {
      routeLogger.warn('AI Lab unavailable for competitor intel, falling back to local', { cnpj: cnpjLimpo, error });
    }
  }

  try {
    const [contratos, sancoes] = await Promise.all([
      buscarContratosFornecedor(cnpjLimpo),
      consultarSancoes(cnpjLimpo)
    ]);

    const intel = await gerarInteligenciaConcorrente(
      { cnpj: cnpjLimpo } as ConcorrenteProfile,
      contratos
    );

    const temSancao = Object.values(sancoes).some(s => s?.status === 'COM_SANCAO');
    if (temSancao) {
      intel.alertas.unshift('🚫 EMPRESA COM SANÇÕES ATIVAS — verifique CEIS/CNEP/TCU antes de fechar contratos.');
    }

    return NextResponse.json({ ...intel, sancoes });
  } catch (error) {
    routeLogger.error('Erro ao gerar inteligência do concorrente (fallback local)', { error, cnpj: cnpjLimpo });
    return NextResponse.json({ error: 'Erro ao gerar inteligência do concorrente.' }, { status: 500 });
  }
}

// ─── POST /api/radar/competitor-intel — Comparativo de concorrentes ──────────

export async function POST(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);
  } catch {
    return NextResponse.json({ error: 'Autenticação necessária.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { meu_cnpj, concorrentes } = body as { meu_cnpj: string; concorrentes: string[] };

    if (!meu_cnpj || !concorrentes?.length) {
      return NextResponse.json({ error: 'CNPJ principal e lista de concorrentes são obrigatórios.' }, { status: 400 });
    }

    if (concorrentes.length > 10) {
      return NextResponse.json({ error: 'Máximo de 10 concorrentes por análise.' }, { status: 400 });
    }

    const meuCnpjLimpo = meu_cnpj.replace(/\D/g, '');
    const concorrentesLimpos = concorrentes.map(c => c.replace(/\D/g, ''));

    const comparativo = await gerarComparativoConcorrentes(meuCnpjLimpo, concorrentesLimpos);

    const sancoesPorCnpj = await Promise.all(
      concorrentesLimpos.map(async (cnpj) => ({ cnpj, sancoes: await consultarSancoes(cnpj) }))
    );
    const sancoesMap: Record<string, any> = {};
    sancoesPorCnpj.forEach(({ cnpj, sancoes }) => {
      sancoesMap[cnpj] = sancoes;
    });

    return NextResponse.json({ ...comparativo, sancoes: sancoesMap });
  } catch (error) {
    console.error('Erro ao gerar comparativo de concorrentes:', error);
    return NextResponse.json({ error: 'Erro ao gerar comparativo.' }, { status: 500 });
  }
}
