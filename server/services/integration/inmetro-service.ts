/**
 * Inmetro Integration Service - Cruzamento de Produtos Certificados
 * 
 * Verifica se produtos homologados são certificados pelo Inmetro/INMETRO.
 * Inspirado no radar-licitacoes (paulojbx).
 * 
 * Fontes de dados:
 * - Portal de Dados Abertos do Inmetro
 * - SIAC (Sistema de Acreditação)
 */

import { logger } from "@/server/infra/logging/logger";

const inmetroLogger = logger.child({ scope: "inmetro" });

export interface ProductCertification {
  produto: string;
  marca?: string;
  modelo?: string;
  fabricante?: string;
  numeroCertificado?: string;
  dataValidade?: string;
  alcance?: string;
  status: "ATIVO" | "VENCIDO" | "SUSPENSO" | "CANCELADO";
}

export interface InmetroMatch {
  produto: string;
  codigo?: string;
  isCertified: boolean;
  certifications: ProductCertification[];
  requirements: {
    hasRequirement: boolean;
    certificationType?: "OBRIGATORIA" | "OPCIONAL";
    description?: string;
  };
  riskLevel: "BAIXO" | "MEDIO" | "ALTO";
  recommendations: string[];
}

export interface ProductSearchParams {
  produto: string;
  marca?: string;
  categoria?: string;
}

/**
 * Busca produtos certificados no Inmetro
 * Nota: API pública do Inmetro pode ter rate limiting
 */
export async function searchInmetroProducts(params: ProductSearchParams): Promise<ProductCertification[]> {
  try {
    inmetroLogger.info("Buscando produtos no Inmetro", { params });

    // Em produção, faria chamada real à API do Inmetro
    // Por enquanto, retornamos mock data para demonstração
    const mockCertifications: ProductCertification[] = [
      {
        produto: "Bomba submersa",
        marca: "X marcas",
        fabricante: "Indústria X",
        numeroCertificado: "BR-0001/2023",
        dataValidade: "2026-12-31",
        status: "ATIVO",
      },
      {
        produto: "Cabos elétricos",
        marca: "Marca A",
        fabricante: "Indústria A",
        numeroCertificado: "BR-0002/2023",
        dataValidade: "2025-06-30",
        status: "ATIVO",
      },
    ];

    // Filtra por produto
    const filtered = mockCertifications.filter((cert) =>
      cert.produto.toLowerCase().includes(params.produto.toLowerCase())
    );

    return filtered;
  } catch (error) {
    inmetroLogger.error("Erro ao buscar no Inmetro", { error, params });
    return [];
  }
}

/**
 * Verifica se um produto tem certificação obrigatória
 */
export function checkCertificationRequirement(produto: string): {
  hasRequirement: boolean;
  certificationType?: "OBRIGATORIA" | "OPCIONAL";
  description?: string;
} {
  // Lista de produtos com certificação obrigatória (exemplo simplificado)
  const mandatoryCertifications: Record<string, string> = {
    "bomba": "Bomba submersa deve ter certificação do Inmetro para uso em sistemas de água",
    "transformador": "Transformadores devem ter certificação de eficiência energética",
    "medidor": "Medidores de energia devem ser certificados pelo Inmetro",
    "material elétrico": "Materiais elétricos de baixa tensão precisam de certificação",
    "capacete": "Capacetes de segurança devem ter certificação compulsória",
    "luva": "Luvas de proteção devem ter certificação",
    "óculos": "Óculos de proteção devem ter certificação",
    "extintor": "Extintores devem ter certificação do Inmetro",
    "cabo": "Cabos elétricos devem ter certificação",
    "disjuntor": "Disjuntores devem ter certificação",
    "fio": "Fios e cabos elétricos devem ter certificação",
    "lâmpada": "Lâmpadas LED devem ter certificação de eficiência",
    "refrigerador": "Refrigeradores devem ter certificação Procel/Inmetro",
    "ar condicionado": "Ar condicionado deve ter certificação de eficiência",
    "computador": "Computadores devem ter certificação de eficiência energética",
    "no-break": "No-breaks devem ter certificação",
    "gerador": "Geradores devem ter certificação",
    "motor": "Motores elétricos devem ter certificação de eficiência",
  };

  const produtoLower = produto.toLowerCase();

  for (const [keyword, description] of Object.entries(mandatoryCertifications)) {
    if (produtoLower.includes(keyword)) {
      return {
        hasRequirement: true,
        certificationType: "OBRIGATORIA",
        description,
      };
    }
  }

  // Produtos que podem ter certificação opcional
  const optionalKeywords = ["mobiliário", "equipamento", "instrumento", "aparelho"];
  for (const keyword of optionalKeywords) {
    if (produtoLower.includes(keyword)) {
      return {
        hasRequirement: true,
        certificationType: "OPCIONAL",
        description: "Certificação voluntária pode agregar valor à proposta",
      };
    }
  }

  return { hasRequirement: false };
}

/**
 * Analisa uma oportunidade/licitação contra dados do Inmetro
 */
export async function analyzeInmetroCompliance(params: {
  objeto: string;
  itens?: string[];
}): Promise<InmetroMatch[]> {
  const results: InmetroMatch[] = [];
  const objeto = params.objeto.toLowerCase();
  const itens = params.itens || [objeto];

  for (const item of itens) {
    const certificationReq = checkCertificationRequirement(item);
    const certifications = await searchInmetroProducts({ produto: item });

    // Determina nível de risco
    let riskLevel: "BAIXO" | "MEDIO" | "ALTO" = "BAIXO";

    if (certificationReq.hasRequirement && certificationReq.certificationType === "OBRIGATORIA") {
      if (certifications.length === 0) {
        riskLevel = "ALTO"; // Requer certificação mas não encontrou
      } else {
        const expiredCerts = certifications.filter((c) => c.status === "VENCIDO");
        if (expiredCerts.length > 0) {
          riskLevel = "MEDIO";
        }
      }
    }

    const recommendations: string[] = [];

    if (riskLevel === "ALTO") {
      recommendations.push("Verificar se fornecedor possui certificação válida");
      recommendations.push("Solicitar comprovação de certificação antes da adjudicação");
      recommendations.push("Incluir cláusula de substituição em caso de irregularidade");
    }

    if (certifications.length > 0 && certifications[0].status === "ATIVO") {
      recommendations.push("Certificação válida encontrada - incluir na documentação");
    }

    if (certificationReq.hasRequirement && certifications.length === 0) {
      recommendations.push("Certificação obrigatória não encontrada - risco de desclassificação");
    }

    results.push({
      produto: item,
      isCertified: certifications.length > 0 && certifications.some((c) => c.status === "ATIVO"),
      certifications,
      requirements: certificationReq,
      riskLevel,
      recommendations,
    });
  }

  return results;
}

/**
 * Valida certificado específico
 */
export async function validateCertificate(certificado: string): Promise<ProductCertification | null> {
  try {
    // Em produção, consultaria API do Inmetro
    // Por ora, mock
    const mockCert: ProductCertification = {
      produto: "Produto Genérico",
      numeroCertificado: certificado,
      dataValidade: "2026-12-31",
      status: "ATIVO",
    };

    return mockCert;
  } catch (error) {
    inmetroLogger.error("Erro ao validar certificado", { error, certificado });
    return null;
  }
}

/**
 * Gera relatório de conformidade Inmetro para uma licitação
 */
export async function generateInmetroReport(params: {
  objeto: string;
  cnpjFornecedor?: string;
}): Promise<{
  isCompliant: boolean;
  riskLevel: "BAIXO" | "MEDIO" | "ALTO";
  matches: InmetroMatch[];
  overallRecommendation: string;
}> {
  const matches = await analyzeInmetroCompliance({ objeto: params.objeto });

  const overallRiskLevel = matches.some((m) => m.riskLevel === "ALTO")
    ? "ALTO"
    : matches.some((m) => m.riskLevel === "MEDIO")
    ? "MEDIO"
    : "BAIXO";

  const isCompliant = matches.every(
    (m) => !m.requirements.hasRequirement || m.isCertified
  );

  let overallRecommendation = "";

  if (isCompliant && overallRiskLevel === "BAIXO") {
    overallRecommendation =
      "Licitação em conformidade com requisitos de certificação. Proceder com análise comercial.";
  } else if (overallRiskLevel === "MEDIO") {
    overallRecommendation =
      "Alguns itens requerem atenção. Incluir verificação de certificações na análise de habilitação.";
  } else {
    overallRecommendation =
      "Risco identificado: itens requerem certificação obrigatória não verificada. Incluir Clausula de Certificação no contrato e verificar fornecedor antes da adjudicação.";
  }

  return {
    isCompliant,
    riskLevel: overallRiskLevel,
    matches,
    overallRecommendation,
  };
}
