/**
 * API Pública do LicitaCheck
 * 
 * API REST para parceiros e integrações de terceiros
 * Versão 1.0
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { validateApiKey } from "@/server/services/api-keys";
import { buildSectorQuery, getAllSectors } from "@/server/services/radar/sector-templates";

const apiLogger = logger.child({ scope: "public-api" });

/**
 * GET /api/v1/opportunities
 * Lista oportunidades com filtros
 */
export async function GET(request: NextRequest) {
  try {
    // Valida API Key
    const apiKey = request.headers.get("X-API-Key") || request.nextUrl.searchParams.get("api_key");
    const { valid } = await validateApiKey(apiKey);
    if (!apiKey || !valid) {
      return NextResponse.json(
        { error: "API key inválida ou não fornecida" },
        { status: 401 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const page = parseInt(searchParams.get("page") || "1");
    const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
    const sector = searchParams.get("sector");
    const state = searchParams.get("state");
    const modality = searchParams.get("modality");
    const minValue = searchParams.get("min_value");
    const maxValue = searchParams.get("max_value");
    const keyword = searchParams.get("keyword");
    const fromDate = searchParams.get("from_date");
    const toDate = searchParams.get("to_date");
    const sortBy = searchParams.get("sort_by") || "dataEncerramentoProposta";

    // Busca setor para gerar palavras-chave
    let keywords: string[] = [];
    if (sector) {
      const sectorQuery = buildSectorQuery(sector);
      if (sectorQuery) {
        keywords = sectorQuery.keywords;
      }
    }

    // Filtros
    const where: any = {};

    if (state) {
      where.uf = state.toUpperCase();
    }

    if (modality) {
      where.modalidadeNome = { contains: modality, mode: "insensitive" };
    }

    if (minValue || maxValue) {
      where.valorTotalEstimado = {};
      if (minValue) where.valorTotalEstimado.gte = parseFloat(minValue);
      if (maxValue) where.valorTotalEstimado.lte = parseFloat(maxValue);
    }

    if (keywords.length > 0) {
      where.OR = keywords.map((kw) => ({
        objetoCompra: { contains: kw, mode: "insensitive" },
      }));
    }

    if (keyword) {
      where.objetoCompra = { contains: keyword, mode: "insensitive" };
    }

    if (fromDate || toDate) {
      where.dataPublicacaoPncp = {};
      if (fromDate) where.dataPublicacaoPncp.gte = new Date(fromDate);
      if (toDate) where.dataPublicacaoPncp.lte = new Date(toDate);
    }

    // Só oportunidades abertas
    where.dataEncerramentoProposta = {
      gte: new Date(),
    };

    // Busca com paginação
    const [opportunities, total] = await Promise.all([
      prisma.radarOpportunityIndex.findMany({
        where,
        orderBy: { [sortBy]: "asc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          numeroControlePncp: true,
          objetoCompra: true,
          agency: true,
          cnpj: true,
          uf: true,
          city: true,
          modalidadeNome: true,
          valorTotalEstimado: true,
          dataPublicacaoPncp: true,
          dataEncerramentoProposta: true,
          linkSistemaOrigem: true,
        },
      }),
      prisma.radarOpportunityIndex.count({ where }),
    ]);

    apiLogger.info("API: Lista de oportunidades", {
      filters: { sector, state, modality, keyword },
      results: opportunities.length,
      page,
    });

    return NextResponse.json({
      success: true,
      data: {
        opportunities: opportunities.map((opp) => ({
          id: opp.numeroControlePncp,
          title: opp.objetoCompra,
          agency: opp.agency,
          cnpj: opp.cnpj,
          state: opp.uf,
          city: opp.city,
          modality: opp.modalidadeNome,
          estimated_value: opp.valorTotalEstimado,
          publication_date: opp.dataPublicacaoPncp,
          deadline: opp.dataEncerramentoProposta,
          url: opp.linkSistemaOrigem || `https://pncp.gov.br/app/editais/${opp.cnpj}/${opp.numeroControlePncp}`,
        })),
        pagination: {
          page,
          limit,
          total,
          total_pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    apiLogger.error("Erro na API de oportunidades", {
      error: error instanceof Error ? error.message : "unknown",
    });

    return NextResponse.json(
      { error: "Erro interno ao buscar oportunidades" },
      { status: 500 }
    );
  }
}
