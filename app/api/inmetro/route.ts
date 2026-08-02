/**
 * API: Inmetro - Cruzamento de Produtos Certificados
 */

import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { 
  analyzeInmetroCompliance, 
  generateInmetroReport, 
  validateCertificate 
} from "@/server/services/integration/inmetro-service";

export const dynamic = "force-dynamic";

/**
 * POST /api/inmetro/analyze
 * Analisa produtos de uma licitação vs dados do Inmetro
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();

    const body = await request.json();

    // Caso 1: Análise de conformidade
    if (body.objeto) {
      const result = await generateInmetroReport({
        objeto: body.objeto,
        cnpjFornecedor: body.cnpjFornecedor,
      });

      return NextResponse.json({
        success: true,
        data: result,
      });
    }

    // Caso 2: Validar certificado específico
    if (body.certificado) {
      const result = await validateCertificate(body.certificado);

      return NextResponse.json({
        success: true,
        data: {
          isValid: result !== null && result.status === "ATIVO",
          certificate: result,
        },
      });
    }

    return NextResponse.json(
      {
        success: false,
        error: "Parâmetros inválidos. Forneça 'objeto' ou 'certificado'",
      },
      { status: 400 }
    );
  } catch (error) {
    console.error("[API] Erro ao analisar Inmetro:", error);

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
 * GET /api/inmetro/check?produto=X
 * Verifica requisitos de certificação para um produto
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();

    const { searchParams } = new URL(request.url);
    const produto = searchParams.get("produto");

    if (!produto) {
      return NextResponse.json(
        { success: false, error: "Parâmetro 'produto' é obrigatório" },
        { status: 400 }
      );
    }

    const { checkCertificationRequirement } = await import("@/server/services/integration/inmetro-service");
    
    // @ts-expect-error - função exportada do módulo
    const requirement = checkCertificationRequirement(produto);

    return NextResponse.json({
      success: true,
      data: {
        produto,
        ...requirement,
      },
    });
  } catch (error) {
    console.error("[API] Erro ao verificar certificação:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Erro desconhecido",
      },
      { status: 500 }
    );
  }
}
