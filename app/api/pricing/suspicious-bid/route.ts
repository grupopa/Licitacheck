/**
 * API: Análise de Baixa Temerária
 */

import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { detectSuspiciousBid, analyzeMultipleBids, calculateFairPrice } from "@/server/services/pricing/suspicious-bid-detector";

export const dynamic = "force-dynamic";

/**
 * POST /api/pricing/suspicious-bid
 * Analisa um lance específico
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();

    const body = await request.json();

    // Caso 1: Análise de lance único
    if (body.bidValue && body.referencePrice) {
      const result = detectSuspiciousBid({
        bidValue: body.bidValue,
        referencePrice: body.referencePrice,
        historicalPrices: body.historicalPrices || [],
        objeto: body.objeto,
        modalidade: body.modalidade,
        urgencia: body.urgencia,
      });

      return NextResponse.json({
        success: true,
        data: result,
      });
    }

    // Caso 2: Análise de múltiplos lances
    if (body.bids && Array.isArray(body.bids)) {
      const results = analyzeMultipleBids(
        body.bids,
        body.referencePrice,
        body.objeto
      );

      return NextResponse.json({
        success: true,
        data: {
          bids: results,
          summary: {
            total: results.length,
            suspicious: results.filter((r) => r.isSuspicious).length,
            bySeverity: {
              CRITICO: results.filter((r) => r.severity === "CRITICO").length,
              ALTO: results.filter((r) => r.severity === "ALTO").length,
              MEDIO: results.filter((r) => r.severity === "MEDIO").length,
              BAIXO: results.filter((r) => r.severity === "BAIXO").length,
            },
          },
        },
      });
    }

    // Caso 3: Calcular preço justo
    if (body.historicalPrices) {
      const fairPrice = calculateFairPrice(body.historicalPrices);

      return NextResponse.json({
        success: true,
        data: fairPrice,
      });
    }

    return NextResponse.json(
      {
        success: false,
        error: "Parâmetros inválidos. Forneça bidValue + referencePrice ou bids array",
      },
      { status: 400 }
    );
  } catch (error) {
    console.error("[API] Erro ao analisar lance:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Erro desconhecido",
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/pricing/suspicious-bid/reference
 * Retorna referência de preço histórico para um objeto
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();

    const { searchParams } = new URL(request.url);
    const objeto = searchParams.get("objeto");

    if (!objeto) {
      return NextResponse.json(
        { success: false, error: "Parâmetro 'objeto' é obrigatório" },
        { status: 400 }
      );
    }

    // Busca histórico de preços no banco
    // Simplificado - em produção seria uma query no HistoricalPriceRecord
    const historicalPrices = [
      150000, 165000, 145000, 155000, 170000, 160000, 148000, 158000, 162000, 155000
    ];

    const fairPrice = calculateFairPrice(historicalPrices);

    return NextResponse.json({
      success: true,
      data: {
        objeto,
        historicalCount: historicalPrices.length,
        ...fairPrice,
      },
    });
  } catch (error) {
    console.error("[API] Erro ao buscar referência:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Erro desconhecido",
      },
      { status: 500 }
    );
  }
}
