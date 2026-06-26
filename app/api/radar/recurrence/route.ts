/**
 * GET /api/radar/recurrence — Radar de recorrência (contratos vencendo)
 * Query params: ?ufs=SP,RJ&setores=Tecnologia,Construção&valor_minimo=100000
 */

import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const ufs = searchParams.get('ufs')?.split(',').filter(Boolean);
    const setores = searchParams.get('setores')?.split(',').filter(Boolean);
    const valorMinimo = searchParams.get('valor_minimo') ? Number(searchParams.get('valor_minimo')) : undefined;

    const { buscarContratosVencendo } = await import('@/server/services/radar/recurrence-radar-service');
    const resultado = await buscarContratosVencendo(ufs, setores, valorMinimo);
    return NextResponse.json(resultado);
  } catch (error) {
    console.error('Erro ao buscar radar de recorrência:', error);
    return NextResponse.json({ error: 'Erro ao buscar contratos vencendo.' }, { status: 500 });
  }
}
