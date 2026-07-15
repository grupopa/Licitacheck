/**
 * API: Radar de Vencimentos - Contratos próximos do vencimento
 */

import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import {
  getExpiringContracts,
  exportExpiringContractsToCSV,
  type ExpiryFilters,
} from "@/server/services/intelligence/contract-expiry-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/intelligence/expiring-contracts
 * Lista contratos próximos do vencimento
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();

    const { searchParams } = new URL(request.url);

    const filters: ExpiryFilters = {
      uf: searchParams.get("uf") || undefined,
      cnpjOrgao: searchParams.get("cnpjOrgao") || undefined,
      sector: searchParams.get("sector") || undefined,
      minValue: searchParams.get("minValue") ? parseFloat(searchParams.get("minValue")!) : undefined,
      maxValue: searchParams.get("maxValue") ? parseFloat(searchParams.get("maxValue")!) : undefined,
      daysAhead: searchParams.get("daysAhead") ? parseInt(searchParams.get("daysAhead")!) : 180,
      riskCategory: (searchParams.get("riskCategory") as "CRITICO" | "ATENCAO" | "PLANEJAMENTO") || undefined,
      limit: searchParams.get("limit") ? parseInt(searchParams.get("limit")!) : 50,
      offset: searchParams.get("offset") ? parseInt(searchParams.get("offset")!) : 0,
    };

    const format = searchParams.get("format");

    if (format === "csv") {
      const csv = await exportExpiringContractsToCSV(filters);

      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": `attachment; filename="contratos-vencendo-${new Date().toISOString().split("T")[0]}.csv"`,
        },
      });
    }

    const result = await getExpiringContracts(filters);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("[API] Erro ao buscar contratos vencendo:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Erro desconhecido",
      },
      { status: 500 }
    );
  }
}
