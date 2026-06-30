/**
 * Feature Engineering para Scoring
 * Calcula features utilizadas no score de oportunidade
 */

import { prisma } from "@/server/db";
import { ScoringFeatures } from "./scoring-types";
import { logger } from "@/server/logging/logger";

/**
 * Calcula todas as features para uma oportunidade
 */
export async function calculateFeatures(
  oportunidadeId: string,
  usuarioId: string
): Promise<ScoringFeatures> {
  const [oportunidade, usuario, businessProfile] = await Promise.all([
    prisma.radarOpportunityIndex.findUnique({
      where: { numeroControlePncp: oportunidadeId },
    }),
    prisma.user.findUnique({
      where: { id: usuarioId },
      include: { businessProfile: true },
    }),
    prisma.userBusinessProfile.findUnique({
      where: { userId: usuarioId },
    }),
  ]);

  if (!oportunidade) {
    throw new Error("Oportunidade não encontrada");
  }

  // Calcular features em paralelo
  const cnpjUsuario = businessProfile?.cnpj || (usuario as any)?.cnpj || "";

  const [
    riscoPolitico,
    taxaSucessoEmpresa,
    taxaSucessoSetor,
    concorrentesEstimado,
  ] = await Promise.all([
    calcularRiscoPolitico(oportunidade.cnpj || ""),
    calcularTaxaSucesso(cnpjUsuario, oportunidade.cnpj || "", "empresa"),
    calcularTaxaSucesso(cnpjUsuario, oportunidade.cnpj || "", "setor"),
    estimarConcorrentes(
      oportunidade.modalidadeNome || "",
      Number(oportunidade.valorTotalEstimado) || 0,
      oportunidade.agency || ""
    ),
  ]);

  const diasParaEncerrar = calcularDiasParaEncerrar(
    oportunidade.dataEncerramentoProposta
  );

  const complexidadeEdital = calcularComplexidade(
    oportunidade.normalizedItemCount
  );

  const fitTecnologico = calcularFitTecnologico(
    businessProfile?.areasOfExpertise || [],
    oportunidade.objetoCompra || ""
  );

  const fitSetorial = calcularFitSetorial(
    businessProfile?.primaryCnaeCode || "",
    oportunidade.modalidadeNormalized || ""
  );

  return {
    riscoPolitico,
    diasParaEncerrar,
    complexidadeEdital,
    concorrentesEstimado,
    taxaSucessoEmpresa,
    taxaSucessoSetor,
    fitTecnologico,
    fitSetorial,
  };
}

/**
 * Calcula risco político baseado no órgão
 * 0 = sem risco, 1 = alto risco
 */
async function calcularRiscoPolitico(cnpjOrgao: string): Promise<number> {
  // Verificar se órgão tem histórico de problemas
  // Por enquanto, retorna 0 (sem risco) como default
  // Futuro: consultar tabelas de blacklist/suspensões
  return 0;
}

/**
 * Calcula taxa de sucesso histórico
 */
async function calcularTaxaSucesso(
  empresaCnpj: string,
  orgaoCnpj: string,
  tipo: "empresa" | "setor"
): Promise<number> {
  try {
    // Buscar decisões históricas do usuário neste órgão
    const decisoes = await prisma.tenderDecisionFeedback.findMany({
      where: {
        user: {
          businessProfile: { cnpj: empresaCnpj }
        },
        agency: orgaoCnpj,
      },
    });

    if (decisoes.length === 0) {
      return 0.5; // Default se sem histórico
    }

    const participadas = decisoes.filter((d) => d.participated);
    if (participadas.length === 0) {
      return 0.3; // Participou mas nunca ganhou
    }

    const ganhas = participadas.filter((d) => d.result === "GANHOU").length;
    return ganhas / participadas.length;
  } catch (error) {
    logger.error("Erro ao calcular taxa de sucesso", { error, empresaCnpj, orgaoCnpj });
    return 0.5;
  }
}

/**
 * Estima número de concorrentes combinando base por modalidade com o
 * histórico real de participações registradas para o órgão.
 */
async function estimarConcorrentes(
  modalidade: string,
  valor: number,
  agency: string
): Promise<number> {
  // Estimativa base por modalidade
  const baseConcorrentes: Record<string, number> = {
    pregão: 8,
    concorrência: 5,
    convite: 3,
    dispensa: 2,
  };

  const base = baseConcorrentes[modalidade.toLowerCase()] || 5;

  if (!agency) {
    return base;
  }

  try {
    // Histórico de participações neste órgão: quanto mais o usuário já
    // participou (e perdeu) aqui, maior a concorrência observada.
    const historico = await prisma.tenderDecisionFeedback.findMany({
      where: { agency, participated: true },
    });

    if (historico.length === 0) {
      return base;
    }

    // Cada participação histórica adiciona pressão competitiva sobre a base.
    // Derrotas pesam mais (sinal de mercado disputado).
    const derrotas = historico.filter((d) => d.result === "PERDEU").length;
    const ajuste = historico.length + derrotas;

    return base + ajuste;
  } catch (error) {
    logger.error("Erro ao estimar concorrentes", { error, agency });
    return base;
  }
}

/**
 * Calcula dias até encerramento
 */
function calcularDiasParaEncerrar(dataEncerramento: Date | null): number {
  if (!dataEncerramento) return 0;

  const agora = Date.now();
  const encerramento = dataEncerramento.getTime();
  const diffMs = encerramento - agora;

  return Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)));
}

/**
 * Calcula complexidade do edital (0-1)
 */
function calcularComplexidade(itemCount: number): number {
  // 0-10 itens = simples (0.2)
  // 11-50 itens = médio (0.5)
  // 51+ itens = complexo (0.8)
  if (itemCount <= 10) return 0.2;
  if (itemCount <= 50) return 0.5;
  return 0.8;
}

/**
 * Calcula fit tecnológico (0-1)
 */
function calcularFitTecnologico(
  areasExpertise: string[],
  objetoCompra: string
): number {
  if (areasExpertise.length === 0 || !objetoCompra) return 0.5;

  const objetoLower = objetoCompra.toLowerCase();
  const matches = areasExpertise.filter((area) =>
    objetoLower.includes(area.toLowerCase())
  );

  return matches.length > 0 ? 0.7 + matches.length * 0.1 : 0.3;
}

/**
 * Calcula fit setorial (0-1)
 */
function calcularFitSetorial(
  cnaeCode: string,
  modalidade: string
): number {
  // Fit setorial simples baseado em CNAE
  // Futuro: mapear CNAE vs modalidades comuns
  if (!cnaeCode) return 0.5;

  // Default razoável para quem tem CNAE cadastrado
  return 0.6;
}