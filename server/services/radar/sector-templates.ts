/**
 * Setores de Licitações - Template de Filtros
 * 
 * Inspirado no AEC-Tenders que foca em nichos específicos
 * Setores pré-configurados com palavras-chave otimizadas
 */

export interface SectorTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  keywords: string[];
  categories: string[]; // CNAEs ou CATMAT/CATSER relacionados
  commonModalityIds: number[]; // Modalidades mais comuns
  color: string;
}

export const SECTOR_TEMPLATES: Record<string, SectorTemplate> = {
  // ===== CONSTRUÇÃO CIVIL & ENGENHARIA (AEC) =====
  AEC: {
    id: "AEC",
    name: "Construção Civil & Engenharia",
    description: "Obras, reformas, engenharia civil, construção de edificações",
    icon: "🏗️",
    keywords: [
      "construção civil",
      "engenharia",
      "obra pública",
      "reforma predial",
      "edificação",
      "infraestrutura",
      "asfalto",
      "pavimentação",
      "rede elétrica",
      "saneamento",
      "drenagem",
      "construção escolar",
      "unidade saúde",
      "prefeitura",
      "hospital",
      "escola",
    ],
    categories: ["41", "42", "43", "F41", "F42", "F43"],
    commonModalityIds: [1, 3, 5], // Concorrência, Pregão, Dispensa
    color: "#F59E0B",
  },

  // ===== TECNOLOGIA DA INFORMAÇÃO =====
  TI: {
    id: "TI",
    name: "Tecnologia da Informação",
    description: "Software, hardware, serviços de TI, outsourcing",
    icon: "💻",
    keywords: [
      "software",
      "hardware",
      "informática",
      "tecnologia",
      "sistema",
      "desenvolvimento",
      "programação",
      "cloud",
      "servidor",
      "rede de computadores",
      "segurança da informação",
      "backup",
      "suporte técnico",
      "licenciamento",
      "microsoft",
      "dell",
      "ibm",
    ],
    categories: ["62", "63", "J62", "J63"],
    commonModalityIds: [2, 6], // Pregão Eletrônico
    color: "#3B82F6",
  },

  // ===== SAÚDE =====
  SAUDE: {
    id: "SAUDE",
    name: "Saúde",
    description: "Medicamentos, equipamentos médicos, serviços de saúde",
    icon: "🏥",
    keywords: [
      "medicamento",
      "remédio",
      "farmácia",
      "equipamento médico",
      "hospitalar",
      "saúde",
      "médico",
      "enfermagem",
      "vacina",
      "insumo",
      "laboratório",
      "exame",
      "tratamento",
      "UBS",
      "ESF",
      "SAMU",
      "SUS",
    ],
    categories: ["21", "32", "Q86", "Q87", "Q88"],
    commonModalityIds: [6, 8], // Pregão, Dispensa
    color: "#EF4444",
  },

  // ===== ALIMENTAÇÃO =====
  ALIMENTACAO: {
    id: "ALIMENTACAO",
    name: "Alimentação",
    description: "Gêneros alimentícios, refeições, catering",
    icon: "🍽️",
    keywords: [
      "gênero alimentício",
      "alimento",
      "alimentação",
      "refeição",
      "merenda",
      "catering",
      "restaurante",
      "lanche",
      "café",
      "lancheiro",
      "quitutes",
      "polpa",
      "suco",
      "fruta",
      "legume",
      "verdura",
      "carne",
      "leite",
      "pão",
    ],
    categories: ["10", "11", "C10", "C11"],
    commonModalityIds: [6, 8, 5], // Pregão, Dispensa, Pregão Presencial
    color: "#10B981",
  },

  // ===== SERVIÇOS TERCEIRIZADOS =====
  TERCEIRIZACAO: {
    id: "TERCEIRIZACAO",
    name: "Serviços Terceirizados",
    description: "Mão de obra, limpeza, vigilância, conservação",
    icon: "👷",
    keywords: [
      "mão de obra",
      "terceirizado",
      "vigilância",
      "segurança",
      "limpeza",
      "conservação",
      "portaria",
      "recepcionista",
      "copa",
      "jardineiro",
      "bombeiro hidráulico",
      "eletricista",
      "manutenção predial",
      "auxiliar",
      "colaborador",
    ],
    categories: ["81", "N81", "N82"],
    commonModalityIds: [2, 6], // Pregão Presencial, Eletrônico
    color: "#8B5CF6",
  },

  // ===== TRANSPORTE =====
  TRANSPORTE: {
    id: "TRANSPORTE",
    name: "Transporte",
    description: "Veículos, combustível, transporte de passageiros",
    icon: "🚌",
    keywords: [
      "veículo",
      "automóvel",
      "ônibus",
      "caminhão",
      "transporte",
      "combustível",
      "gasolina",
      "diesel",
      "etanol",
      "frete",
      "locação de veículo",
      "frotas",
      "pneu",
      "borracharia",
      "mecânica",
      "oficina",
    ],
    categories: ["29", "30", "49", "H49"],
    commonModalityIds: [6, 8, 4], // Pregão, Dispensa, Concorrência
    color: "#F97316",
  },

  // ===== MATERIAL DE CONSTRUÇÃO =====
  MATERIAL: {
    id: "MATERIAL",
    name: "Material de Construção",
    description: "Cimento, ferro, tijolo, materiais diversos",
    icon: "🧱",
    keywords: [
      "cimento",
      "ferro",
      "aço",
      "tijolo",
      "bloco",
      "areia",
      "brita",
      "cal",
      "tinta",
      "verniz",
      "madeira",
      "telha",
      "laje",
      "cano",
      "tubulação",
      "fio",
      "cabo",
      "elétrico",
      "hidráulico",
    ],
    categories: ["23", "C23"],
    commonModalityIds: [6, 8, 2],
    color: "#6366F1",
  },

  // ===== PAPELARIA E ESCRITÓRIO =====
  PAPELARIA: {
    id: "PAPELARIA",
    name: "Papelaria e Escritório",
    description: "Material de escritório, mobiliário, suprimentos",
    icon: "📎",
    keywords: [
      "papel",
      "caneta",
      "lápis",
      "impressora",
      "toner",
      "cartucho",
      "mobília",
      "móvel",
      "escritório",
      "cadeira",
      "mesa",
      "armário",
      "estante",
      "arquivo",
      "diverso",
      "material expediente",
    ],
    categories: ["17", "31", "C17", "C31"],
    commonModalityIds: [6, 8],
    color: "#EC4899",
  },

  // ===== COMBUSTÍVEL =====
  COMBUSTIVEL: {
    id: "COMBUSTIVEL",
    name: "Combustível",
    description: "Gasolina, diesel, etanol, lubricantes",
    icon: "⛽",
    keywords: [
      "combustível",
      "gasolina",
      "diesel",
      "etanol",
      "óleo diesel",
      "óleo",
      "lubrificante",
      "graxa",
      "posto",
      "abastecimento",
      "S10",
      "S500",
    ],
    categories: ["19", "C19"],
    commonModalityIds: [6, 8],
    color: "#14B8A6",
  },

  // ===== SERVIÇOS GRÁFICOS =====
  GRAFICA: {
    id: "GRAFICA",
    name: "Serviços Gráficos",
    description: "Impressão, edição, 材料 gráficos",
    icon: "🖨️",
    keywords: [
      "impressão",
      "gráfica",
      "banner",
      "cartaz",
      "flyer",
      "folder",
      "revista",
      "jornal",
      "cartão",
      "papelaria",
      "publicação",
      "editoração",
      "diagramação",
    ],
    categories: ["18", "C18"],
    commonModalityIds: [6, 8],
    color: "#A855F7",
  },

  // ===== LOCAÇÃO DE EQUIPAMENTOS =====
  LOCACAO: {
    id: "LOCACAO",
    name: "Locação de Equipamentos",
    description: "Aluguel de máquinas, veículos, equipamentos",
    icon: "🔧",
    keywords: [
      "locação",
      "aluguel",
      "máquina",
      "equipamento",
      "veículo",
      "escavadeira",
      "guindaste",
      "betoneira",
      "gerador",
      "compressor",
      "caminhão pipa",
      "trator",
    ],
    categories: ["77", "N77"],
    commonModalityIds: [6, 8, 2],
    color: "#F43F5E",
  },

  // ===== SERVIÇOS DE ENGENHARIA =====
  ENG: {
    id: "ENG",
    name: "Projetos de Engenharia",
    description: "Elaboração de projetos, estudos técnicos, consultoria",
    icon: "📐",
    keywords: [
      "projeto",
      "engenheiro",
      "arquiteto",
      "estudo técnico",
      "consultoria",
      "planejamento",
      "supervisão",
      "fiscalização",
      "perícia",
      "laudo",
      "vistoria",
      "topografia",
      "georreferenciamento",
      "projeto estrutural",
      "projeto elétrico",
    ],
    categories: ["71", "M71"],
    commonModalityIds: [1, 3, 6], // Concorrência, Pregão
    color: "#0EA5E9",
  },
};

/**
 * Retorna todos os setores disponíveis
 */
export function getAllSectors(): SectorTemplate[] {
  return Object.values(SECTOR_TEMPLATES);
}

/**
 * Busca setor por ID
 */
export function getSectorById(id: string): SectorTemplate | undefined {
  return SECTOR_TEMPLATES[id.toUpperCase()];
}

/**
 * Gera query de busca para um setor
 */
export function buildSectorQuery(sectorId: string): {
  keywords: string[];
  modalityIds: number[];
} | null {
  const sector = getSectorById(sectorId);
  if (!sector) return null;

  return {
    keywords: sector.keywords,
    modalityIds: sector.commonModalityIds,
  };
}

/**
 * Filtra oportunidades por setor baseado em palavras-chave
 */
export function matchesSector(
  description: string,
  sectorId: string
): boolean {
  const sector = getSectorById(sectorId);
  if (!sector) return false;

  const normalizedDesc = description.toLowerCase();
  return sector.keywords.some((keyword) =>
    normalizedDesc.includes(keyword.toLowerCase())
  );
}
