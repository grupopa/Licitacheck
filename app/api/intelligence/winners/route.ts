/**
 * API: Ranking de Adjudicatários
 */

import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { getSectorRanking, getTopWinners, exportRankingToCSV } from "@/server/services/intelligence/winner-ranking-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/intelligence/winners
 * Lista ranking de empresas que mais ganham licitações
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();

    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format");

    const filters = {
      uf: searchParams.get("uf") || undefined,
      setor: searchParams.get("setor") || undefined,
      periodo: (searchParams.get("periodo") as "6months" | "1year" | "2years") || "1year",
      minContratos: searchParams.get("minContratos") ? parseInt(searchParams.get("minContratos")!) : 3,
      limit: searchParams.get("limit") ? parseInt(searchParams.get("limit")!) : 20,
    };

    if (format === "csv") {
      const csv = await exportRankingToCSV(filters);

      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": `attachment; filename="ranking-adjudicatarios-${new Date().toISOString().split("T")[0]}.csv"`,
        },
      });
    }

    // Retorna ranking por setor
    const sectorRanking = await getSectorRanking(filters);
    const topWinners = await getTopWinners(filters);

    return NextResponse.json({
      success: true,
      data: {
        bySector: sectorRanking,
        topWinners,
        filters,
      },
    });
  } catch (error) {
    console.error("[API] Erro ao buscar ranking:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Erro desconhecido",
      },
      { status: 500 }
    );
  }
}
