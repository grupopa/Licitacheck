/**
 * Feature Engineering para Scoring
 * Calcula features utilizadas no score de oportunidade
 */

import { prisma } from "@/server/infra/database/db";
import { ScoringFeatures } from "./scoring-types";
import { logger } from "@/server/infra/logging/logger";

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
  const cnpjUsuario = businessProfile?.cnpj || usuario?.businessProfile?.cnpj || "";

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
    oportunidade.objetoCompra || ""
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
 * Calcula risco político baseado no histórico de decisões do órgão.
 * Usa taxa de derrotas globais neste órgão como proxy de risco/competitividade.
 * 0 = sem risco, 1 = alto risco.
 *
 * Lógica:
 * - Sem histórico → risco neutro (0.3)
 * - Taxa de derrota >= 80% → risco alto (0.8)
 * - Taxa de derrota >= 50% → risco médio (0.5)
 * - Taxa de derrota < 50% → risco baixo proporcional
 */
async function calcularRiscoPolitico(cnpjOrgao: string): Promise<number> {
  if (!cnpjOrgao) return 0.3;

  try {
    const historico = await prisma.tenderDecisionFeedback.findMany({
      where: { agency: cnpjOrgao, participated: true },
      select: { result: true },
    });

    if (historico.length < 3) {
      // Histórico insuficiente para estimar risco com confiança
      return 0.3;
    }

    const derrotas = historico.filter((d) => d.result === "PERDEU").length;
    const taxaDerrota = derrotas / historico.length;

    // Escala: taxaDerrota 0-1 → risco 0.1-0.8
    // Clamp mínimo em 0.1 (nunca risco zero absoluto) e máximo em 0.8
    return Math.max(0.1, Math.min(0.8, taxaDerrota * 0.8));
  } catch (error) {
    logger.error("Erro ao calcular risco político", { error, cnpjOrgao });
    return 0.3;
  }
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
 * Calcula dias até encerramento.
 * Retorna -1 quando a data é desconhecida (sentinela), para que o score NÃO
 * aplique a penalidade de "prazo curto" nem zere o peso do prazo com base em
 * uma ausência de dado. Datas já vencidas retornam 0.
 */
function calcularDiasParaEncerrar(dataEncerramento: Date | null): number {
  if (!dataEncerramento) return -1;

  const agora = Date.now();
  const encerramento = dataEncerramento.getTime();
  if (Number.isNaN(encerramento)) return -1;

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
 * Mapa de divisões CNAE (2 primeiros dígitos) para termos de objeto
 * que indicam fit setorial alto.
 *
 * Fontes: Tabela CNAE 2.3 (IBGE) + terminologia comum em editais PNCP.
 */
const CNAE_DIVISAO_TERMOS: Record<string, string[]> = {
  // Agricultura, pecuária
  "01": ["agrícola", "rural", "lavoura", "pecuária", "insumo agrícola", "sementes", "fertilizante"],
  "02": ["florestal", "madeira", "reflorestamento", "silvicultura"],
  "03": ["pesca", "aquicultura", "pescado"],
  // Indústria alimentícia
  "10": ["alimento", "alimentação", "gênero alimentício", "merenda", "refeição", "nutrição"],
  "11": ["bebida", "água mineral", "sucos"],
  // Têxtil e confecção
  "13": ["tecido", "fio", "têxtil"],
  "14": ["uniforme", "vestuário", "fardamento", "roupa", "confecção", "EPI"],
  // Madeira e móveis
  "16": ["madeira", "compensado", "painel"],
  "31": ["móvel", "mobiliário", "cadeira", "mesa", "armário"],
  // Papel e gráfica
  "17": ["papel", "papelão", "embalagem"],
  "18": ["gráfica", "impressão", "publicação", "material gráfico"],
  // Química e farmacêutica
  "20": ["químico", "produto químico", "saneante", "detergente", "desinfetante"],
  "21": ["medicamento", "farmacêutico", "remédio", "insumo farmacêutico", "hospitalar"],
  "22": ["plástico", "borracha", "embalagem plástica"],
  // Metalurgia e mecânica
  "24": ["siderurgia", "metálico", "aço", "alumínio", "ferro"],
  "25": ["estrutura metálica", "caldeiraria", "serralheria", "ferragem"],
  "28": ["máquina", "equipamento industrial", "maquinário"],
  "29": ["veículo", "automóvel", "caminhão", "ônibus", "frota"],
  // Eletrônica e TI
  "26": ["eletrônico", "computador", "hardware", "servidor", "equipamento de informática", "notebook", "tablet"],
  "27": ["elétrico", "instalação elétrica", "equipamento elétrico", "cabo", "painel elétrico"],
  "62": ["software", "sistema", "tecnologia da informação", "TI", "desenvolvimento", "licença", "SaaS", "nuvem", "cloud", "suporte técnico"],
  "63": ["dados", "hospedagem", "portal", "plataforma digital", "processamento de dados"],
  // Construção civil
  "41": ["obra", "construção", "edificação", "reforma", "ampliação"],
  "42": ["infraestrutura", "rodovia", "pavimentação", "saneamento", "esgoto", "adutora"],
  "43": ["instalação", "elétrica", "hidráulica", "ar condicionado", "HVAC", "climatização"],
  // Comércio
  "46": ["distribuidora", "atacado", "fornecimento de materiais"],
  "47": ["varejo", "suprimento"],
  // Transporte e logística
  "49": ["transporte terrestre", "frete", "logística", "mudança", "carga"],
  "50": ["transporte aquaviário", "fluvial", "marítimo"],
  "51": ["transporte aéreo", "frete aéreo"],
  "52": ["armazenagem", "armazém", "estocagem", "depósito"],
  "53": ["correio", "entrega", "malote", "courier"],
  // Alimentação e hospedagem
  "55": ["hotel", "hospedagem", "pousada", "acomodação"],
  "56": ["refeição", "restaurante", "cozinha industrial", "alimentação coletiva", "lanchonete"],
  // Informação e comunicação
  "59": ["produção audiovisual", "vídeo institucional", "filmagem"],
  "60": ["rádio", "televisão", "radiodifusão"],
  "61": ["telecomunicação", "internet", "banda larga", "link", "fibra óptica", "telefonia"],
  // Serviços financeiros
  "64": ["banco", "financeiro", "crédito"],
  "66": ["seguro", "seguros"],
  // Imóveis
  "68": ["imóvel", "locação de imóvel", "aluguel"],
  // Serviços profissionais
  "69": ["jurídico", "advocacia", "consultoria jurídica"],
  "70": ["consultoria", "gestão", "administração"],
  "71": ["engenharia", "arquitetura", "CREA", "CAU", "laudo técnico", "perícia", "topografia"],
  "72": ["pesquisa", "desenvolvimento", "P&D", "laboratório"],
  "73": ["publicidade", "marketing", "propaganda", "comunicação"],
  "74": ["design", "fotografia", "tradução"],
  // Serviços administrativos
  "77": ["locação de equipamento", "aluguel de máquina", "locação de veículo"],
  "78": ["mão de obra", "trabalho temporário", "fornecimento de pessoal"],
  "79": ["agência de viagem", "viagem corporativa", "passagem aérea"],
  "80": ["segurança", "vigilância", "monitoramento", "portaria"],
  "81": ["limpeza", "conservação", "zeladoria", "jardinagem", "dedetização", "higienização"],
  "82": ["call center", "atendimento", "telemarketing", "BPO"],
  // Educação
  "85": ["educação", "ensino", "capacitação", "treinamento", "curso", "escola"],
  // Saúde
  "86": ["hospital", "clínica", "UTI", "assistência médica", "saúde"],
  "87": ["residência", "cuidado", "lar de idosos"],
  "88": ["assistência social", "CRAS", "CREAS"],
  // Cultura, esporte e lazer
  "90": ["cultural", "espetáculo", "evento"],
  "93": ["esporte", "academia", "atividade física"],
  // Outros serviços
  "95": ["manutenção", "reparo", "assistência técnica"],
  "96": ["lavanderia", "tintoria", "serviço pessoal"],
};

/**
 * Calcula fit setorial (0-1) comparando divisão CNAE do usuário
 * com o objeto da oportunidade.
 *
 * Lógica:
 * - Sem CNAE cadastrado → neutro (0.5)
 * - CNAE cadastrado sem match → baixo (0.3)
 * - 1 termo match → médio-baixo (0.55)
 * - 2+ termos match → alto (0.75–0.9)
 */
function calcularFitSetorial(
  cnaeCode: string,
  objetoCompra: string
): number {
  if (!cnaeCode) return 0.5;

  // Extrair divisão CNAE (primeiros 2 dígitos)
  const divisao = cnaeCode.replace(/\D/g, "").slice(0, 2);
  const termos = CNAE_DIVISAO_TERMOS[divisao];

  if (!termos || termos.length === 0) {
    // CNAE cadastrado mas sem mapeamento → ligeiramente acima do neutro
    return 0.55;
  }

  if (!objetoCompra) return 0.55;

  const objetoLower = objetoCompra.toLowerCase();
  const matches = termos.filter((termo) =>
    objetoLower.includes(termo.toLowerCase())
  );

  if (matches.length === 0) return 0.3;
  if (matches.length === 1) return 0.55;
  if (matches.length === 2) return 0.75;
  return Math.min(0.9, 0.75 + (matches.length - 2) * 0.05);
}