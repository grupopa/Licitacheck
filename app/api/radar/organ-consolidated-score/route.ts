/**
 * API: GET /api/radar/organ-consolidated-score
 *
 * Score consolidado do órgão (cidade + órgão) de fontes públicas.
 *
 * Query params:
 *   cnpj       - CNPJ do órgão (14 dígitos, opcional)
 *   cityCode   - Código IBGE do município (7 dígitos, opcional)
 *   uf         - Sigla do estado (2 letras, obrigatório)
 *   municipio  - Nome do município (opcional, para resolver cityCode)
 *
 * Se cityCode não fornecido, tenta resolver via:
 *   1. Banco de oportunidades (prisma)
 *   2. IBGE API (por nome do município)
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/infra/database/db";
import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { calculateOrganConsolidatedScore, resolveCityCodeByName } from "@/server/services/radar/organ-consolidated-score-service";

export async function GET(request: NextRequest) {
  try {
    // Require authentication (throws AppError if not authenticated)
    await requireFastCurrentUserForApi(request);

    const { searchParams } = new URL(request.url);
    const cnpj = searchParams.get("cnpj");
    const cityCodeParam = searchParams.get("cityCode");
    const uf = searchParams.get("uf")?.toUpperCase() ?? null;
    const municipio = searchParams.get("municipio") ?? null;

    if (!uf) {
      return NextResponse.json(
        { error: "Parâmetro 'uf' é obrigatório" },
        { status: 400 }
      );
    }

    let cityCode: number | null = cityCodeParam ? parseInt(cityCodeParam, 10) : null;
    if (cityCode !== null && Number.isNaN(cityCode)) {
      cityCode = null;
    }

    // Se cityCode não fornecido mas cnpj existe, tenta resolver via banco
    if (!cityCode && cnpj) {
      const cnpjLimpo = cnpj.replace(/\D/g, "");
      if (cnpjLimpo.length >= 8) {
        // Tenta encontrar no banco de oportunidades
        try {
          const oportunidade = await prisma.radarOpportunityIndex.findFirst({
            where: { cnpj: { contains: cnpjLimpo.slice(0, 8) } },
            select: { codigoIbge: true },
          });

          if (oportunidade?.codigoIbge) {
            const ibge = oportunidade.codigoIbge.replace(/\D/g, "");
            if (ibge.length === 7) {
              const parsedIbge = parseInt(ibge, 10);
              if (!Number.isNaN(parsedIbge)) {
                cityCode = parsedIbge;
              }
            }
          }
        } catch {
          // Banco indisponível, segue para fallback
        }
      }
    }

    // Fallback: resolver via IBGE API pelo nome do município
    if (!cityCode && municipio && uf) {
      cityCode = await resolveCityCodeByName(municipio, uf);
    }

    const score = await calculateOrganConsolidatedScore({
      cnpj: cnpj ?? null,
      cityCode,
      uf,
    });

    return NextResponse.json(score);
  } catch (error) {
    console.error("[organ-consolidated-score] Error:", error);
    return NextResponse.json(
      { error: "Erro ao calcular score do órgão" },
      { status: 500 }
    );
  }
}
