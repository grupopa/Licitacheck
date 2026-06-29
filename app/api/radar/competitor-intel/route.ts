/**
 * Rotas de Inteligência de Concorrentes e Radar de Recorrência
 *
 * GET  /api/radar/competitor-intel?cnpj=XXX — Inteligência de um concorrente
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

// ─── GET /api/radar/competitor-intel?cnpj=XXX ────────────────────────────────

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const cnpj = searchParams.get('cnpj');

  if (!cnpj || cnpj.replace(/\D/g, '').length !== 14) {
    return NextResponse.json({ error: 'CNPJ inválido. Use ?cnpj=00000000000000' }, { status: 400 });
  }

  try {
    const cnpjLimpo = cnpj.replace(/\D/g, '');
    const [contratos, sancoes] = await Promise.all([
      buscarContratosFornecedor(cnpjLimpo),
      consultarSancoes(cnpjLimpo)
    ]);

    const intel = await gerarInteligenciaConcorrente(
      { cnpj: cnpjLimpo } as ConcorrenteProfile,
      contratos
    );

    // Adicionar alertas de sanções
    const temSancao = Object.values(sancoes).some(s => s?.status === 'COM_SANCAO');
    if (temSancao) {
      intel.alertas.unshift('🚫 EMPRESA COM SANÇÕES ATIVAS — verifique CEIS/CNEP/TCU antes de fechar contratos.');
    }

    return NextResponse.json({ ...intel, sancoes });
  } catch (error) {
    console.error('Erro ao gerar inteligência do concorrente:', error);
    return NextResponse.json({ error: 'Erro ao gerar inteligência do concorrente.' }, { status: 500 });
  }
}

// ─── POST /api/radar/competitor-intel — Comparativo de concorrentes ──────────

export async function POST(request: NextRequest) {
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

    // Buscar sanções para todos em paralelo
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
