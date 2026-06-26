/**
 * Rotas de Inteligência de Concorrentes e Radar de Recorrência
 *
 * GET  /api/radar/competitor-intel?cnpj=XXX — Inteligência de um concorrente
 * POST /api/radar/competitor-intel — Comparativo de concorrentes
 */

import { NextRequest, NextResponse } from 'next/server';

// ─── GET /api/radar/competitor-intel?cnpj=XXX ────────────────────────────────

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const cnpj = searchParams.get('cnpj');

  if (!cnpj || cnpj.replace(/\D/g, '').length !== 14) {
    return NextResponse.json({ error: 'CNPJ inválido. Use ?cnpj=00000000000000' }, { status: 400 });
  }

  // TODO: Reimplementar após competitor-intelligence-service estar disponível
  return NextResponse.json({
    error: 'Serviço de inteligência de concorrentes em manutenção'
  }, { status: 503 });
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

    // TODO: Reimplementar após competitor-intelligence-service estar disponível
    return NextResponse.json({
      error: 'Serviço de comparativo de concorrentes em manutenção'
    }, { status: 503 });
  } catch (error) {
    console.error('Erro ao gerar comparativo de concorrentes:', error);
    return NextResponse.json({ error: 'Erro ao gerar comparativo.' }, { status: 500 });
  }
}
