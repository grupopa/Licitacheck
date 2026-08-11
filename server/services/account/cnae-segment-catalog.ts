/**
 * CNAE Segment Catalog
 *
 * Mapeia códigos CNAE (principal + secundários) para segmentos semânticos
 * de procurement. Esses segmentos são usados como filtro upstream no radar:
 * ao invés de depender só de keywords (que podem não estar no objeto da
 * licitação), usamos segmentos categorizados.
 *
 * Exemplo: CNAE 71.12-0-00 (engenharia) → ["engenharia", "projetos tecnicos"]
 * Qualquer licitação cuja descrição contenha termos de "engenharia" ou
 * "projetos tecnicos" é candidata, sem precisar match exato de keyword.
 *
 * O mapa inverso (termo → segmento) é usado no sync para taggear cada
 * oportunidade indexada com seus segmentos detectados.
 */

// Mapa reverso: termo → segmentos. Usado para taggear oportunidades.
// Match é case-insensitive e ignora acentos.
export const SEGMENT_TERMS: Record<string, string[]> = {
  mineracao: [
    "mineracao", "mineracao", "minerio", "minerais", "geologia", "geologico",
    "geologo", "recurso mineral", "recursos minerais", "garimpo", "garimpeiro",
    "mineradora", "extracao mineral", "beneficiamento mineral", "britagem",
    "lavra", "mina", "jazida", "requalificacao ambiental", "prad",
    "prade", "plano de recuperacao de area degradada", "fechamento de mina"
  ],
  pocos: [
    "poco", "pocos", "poco artesiano", "poco tubular", "perfurar poco",
    "perfuração", "perfuracao", "agua subterranea", "hidrogeologia",
    "aquifero", "aquiferos", "sondagem", "sondagem geologica", "sonda",
    "rotativa", "rotopneumática", "rotopneumatica", "hidraulica",
    "reabilitacao de poco", "limpeza de poco", "manutencao de poco",
    "instalacao de poco", "captacao de agua", "outorga",
    "agua bruta", "abastecimento de agua"
  ],
  meio_ambiente: [
    "meio ambiente", "ambiental", "licenciamento ambiental", "eia",
    "rima", "estudo de impacto ambiental", "iaa", "licenca ambiental",
    "licenca previa", "licenca de instalacao", "licenca de operacao",
    "monitoramento ambiental", "gestao ambiental", "residuos",
    "residuos solidos", "aterro sanitario", "aterro controlado",
    "reciclagem", "coleta seletiva", "compos tagem", "compostagem",
    "esgoto", "efluente", "eta", "ete", "saneamento",
    "agua potavel", "agua para consumo humano",
    "tratamento de agua", "tratamento de esgoto",
    "flora", "fauna", "desmatamento", "reflorestamento", "arvores",
    "arvore", "compensacao ambiental",
    "manejo florestal", "manejo ambiental", "inventario florestal"
  ],
  engenharia: [
    "engenharia", "engenheiro", "projeto tecnico", "projetos tecnicos",
    "projeto executivo", "projeto basico", "anteprojeto", "as built",
    "fiscalizacao", "gerenciamento de obra", "gerenciamento de obras",
    "direcao de obra", "direcao de obras", "coordenacao de obra",
    "canteiro de obra", "construcao", "construcao civil",
    "edificacao", "edificacoes", "reforma", "ampliacao",
    "manutencao predial", "instalacao predial",
    "pavimentacao", "pavimentar", "asfaltica", "asfaltico",
    "reforma predial", "recuperacao estrutural", "reforco estrutural"
  ],
  geotecnia_topografia: [
    "geotecnia", "geotecnico", "topografia", "topografico", "topografo",
    "geodesia", "geodesico", "cartografia", "cartografico", "georreferenciamento",
    "georrefenciamento", "levantamento topografico", "mapeamento",
    "desenho tecnico", "desenho arquitetonico", "desenho assistido",
    "cad", "projeto arquitetonico"
  ],
  testes_laboratorio: [
    "teste", "testes", "analise tecnica", "analises tecnicas",
    "ensaio", "ensaios", "laboratorio", "laboratorial", "amostragem",
    "coleta de amostra", "amostra", "controle de qualidade",
    "certificacao", "calibracao", "metrologia", "inspecao",
    "laudo tecnico", "laudo", "parecer tecnico"
  ],
  ti_software: [
    "software", "programa de computador", "sistema", "sistemas",
    "desenvolvimento de software", "desenvolvimento de sistemas",
    "aplicativo", "aplicacao", "app", "web", "website", "portal",
    "tecnologia da informacao", "ti", "tic", "informatica",
    "computador", "computadores", "notebook", "computacao",
    "suporte tecnico", "suporte em ti", "manutencao de computador",
    "rede de computadores", "infraestrutura de ti", "data center",
    "banco de dados", "backup", "cloud", "nuvem", "saas",
    "implantacao de sistema", "customizacao de sistema",
    "consultoria em ti", "consultoria de ti"
  ],
  consultoria: [
    "consultoria", "consultor", "assessoria", "assessor",
    "assessoria tecnica", "consultoria tecnica", "consultoria especializada",
    "auditoria", "auditoria interna", "auditoria externa",
    "pericia", "pericia tecnica", "perito", "arbitragem"
  ],
  transporte_logistica: [
    "transporte", "transportes", "rodoviario", "rodoviaria",
    "carga", "cargas", "frete", "frete rodoviario", "logistica",
    "armazenagem", "armazenamento", "estoque", "inventario",
    "movimentacao de carga", "caminhao", "caminhoes", "veiculo",
    "veiculos", "frota"
  ],
  equipamentos: [
    "equipamento", "equipamentos", "maquina", "maquinas",
    "maquinario", "ferramenta", "ferramentas", "aparelho",
    "aparelhos", "instrumento", "instrumentos", "dispositivo",
    "dispositivos", "pecas", "componente", "componentes",
    "reparo", "manutencao", "assistencia tecnica",
    "locacao de", "aluguel de", "locacao temporaria",
    "carregadeira", "retroescavadeira", "escavadeira", "trator",
    "pá carregadeira", "pa carregadeira"
  ],
  comercial_atacado: [
    "atacado", "atacadista", "distribuidor", "distribuicao",
    "revendedor", "revenda", "comercio", "comercial",
    "fornecimento", "aquisicao", "compra", "abastecimento"
  ],
  agricultura: [
    "agricultura", "agricola", "agro", "agronomia", "agronomico",
    "agronomo", "pecuaria", "gado", "bovino", "lavoura",
    "plantio", "colheita", "safra", "irrigacao", "fertilizante",
    "defensivo agricola", "agrotoxico", "sementes", "grao", "graos"
  ],
  saude: [
    "saude", "hospital", "hospitalar", "medico", "medica",
    "medicina", "enfermagem", "enfermeiro", "atendimento medico",
    "exame medico", "exame", "consulta medica", "cirurgia",
    "medicamento", "medicamentos", "remedio", "farmacia",
    "farmaceutico", "vacina", "vacinas", "epidemia"
  ],
  educacao: [
    "educacao", "ensino", "escola", "escolar", "educacional",
    "pedagogico", "pedagogia", "treinamento", "capacitacao",
    "curso", "professor", "professora", "docente", "aluno",
    "graduacao", "pos graduacao", "aula"
  ],
  limpeza: [
    "limpeza", "limpar", "limpo", "faxina", "faxineiro",
    "higienizacao", "higienizar", "higienizacao terminal",
    "assepcia", "asseptico", "desinfeccao terminal",
    "sanitizacao", "sanitizar",
    "conserto", "conservacao predial", "conservar", "jardinagem", "grama",
    "dedetizacao", "desratizacao", "praga", "pragas", "exterminar pragas",
    "capina", "roçagem", "rocagem", "varrição", "varricao"
  ],
  vigilancia_seguranca: [
    "vigilancia", "vigia", "seguranca patrimonial", "seguranca eletronica",
    "monitoramento", "cftv", "camera", "alarme", "controle de acesso",
    "portaria", "ronda"
  ],
  alimentos: [
    "alimento", "alimentos", "genero alimenticio", "generos alimenticios",
    "merenda", "merenda escolar", "comida", "refeicao", "cozinha",
    "cozinhar", "lanche", "cafe", "agua mineral", "bebida", "bebidas"
  ],
  fotografia: [
    "fotografia", "fotografico", "fotografo", "foto", "fotos",
    "filmagem", "video", "drone", "imagem aerea"
  ],
  telecom: [
    "telecomunicacao", "telecomunicacoes", "telecom", "telefonia",
    "internet", "banda larga", "fibra optica", "rede", "cabos",
    "conectividade", "wifi", "roteador"
  ],
  servicos_gerais: [
    "mao de obra", "mao-de-obra", "terceirizacao", "servicos gerais",
    "apoio administrativo", "apoio operacional", "auxiliar",
    "servicos continuados", "servicos nao continuados"
  ]
};

/**
 * Mapeamento de CNAE (prefixo 4-dígitos ou 2-dígitos) → segmentos.
 * Primeiro match wins (mais específico ganha do genérico).
 */
const CNAE_TO_SEGMENTS: Array<{ match: RegExp; segments: string[] }> = [
  // Específicos
  { match: /^09904/, segments: ["mineracao", "meio_ambiente"] },
  { match: /^43991$/, segments: ["pocos", "engenharia", "construcao"] },
  { match: /^43991\d{2}$/, segments: ["pocos", "engenharia"] },
  { match: /^47512/, segments: ["ti_software", "comercial_atacado"] },
  { match: /^49302/, segments: ["transporte_logistica"] },
  { match: /^62015/, segments: ["ti_software"] },
  { match: /^62040/, segments: ["ti_software", "consultoria"] },
  { match: /^62091/, segments: ["ti_software"] },
  { match: /^71120/, segments: ["engenharia", "geotecnia_topografia", "testes_laboratorio", "equipamentos", "consultoria", "meio_ambiente", "transporte_logistica"] },
  { match: /^71197/, segments: ["geotecnia_topografia", "engenharia", "testes_laboratorio"] },
  { match: /^71201/, segments: ["testes_laboratorio", "engenharia", "meio_ambiente"] },
  { match: /^74200/, segments: ["fotografia"] },
  { match: /^74901/, segments: ["agricultura", "consultoria"] },
  { match: /^77322/, segments: ["equipamentos", "engenharia"] },
  { match: /^82997/, segments: ["servicos_gerais", "consultoria"] },
  { match: /^95118/, segments: ["ti_software", "equipamentos"] },
  // Prefix 2-dígitos fallback
  { match: /^01/, segments: ["agricultura"] },
  { match: /^05/, segments: ["mineracao", "meio_ambiente"] },
  { match: /^06/, segments: ["mineracao"] },
  { match: /^07/, segments: ["mineracao"] },
  { match: /^08/, segments: ["mineracao"] },
  { match: /^09/, segments: ["mineracao"] },
  { match: /^10/, segments: ["alimentos"] },
  { match: /^11/, segments: ["alimentos"] },
  { match: /^35/, segments: ["equipamentos"] },
  { match: /^41/, segments: ["engenharia", "construcao"] },
  { match: /^42/, segments: ["engenharia", "construcao"] },
  { match: /^43/, segments: ["engenharia", "construcao"] },
  { match: /^46/, segments: ["comercial_atacado"] },
  { match: /^47/, segments: ["comercial_atacado"] },
  { match: /^49/, segments: ["transporte_logistica"] },
  { match: /^53/, segments: ["transporte_logistica"] },
  { match: /^58/, segments: ["ti_software"] },
  { match: /^59/, segments: ["ti_software"] },
  { match: /^61/, segments: ["telecom", "ti_software"] },
  { match: /^62/, segments: ["ti_software", "consultoria"] },
  { match: /^63/, segments: ["ti_software"] },
  { match: /^69/, segments: ["consultoria"] },
  { match: /^70/, segments: ["consultoria"] },
  { match: /^71/, segments: ["engenharia", "consultoria"] },
  { match: /^72/, segments: ["engenharia", "consultoria"] },
  { match: /^73/, segments: ["consultoria"] },
  { match: /^74/, segments: ["consultoria"] },
  { match: /^75/, segments: ["engenharia"] },
  { match: /^77/, segments: ["equipamentos", "transporte_logistica"] },
  { match: /^78/, segments: ["servicos_gerais"] },
  { match: /^79/, segments: ["servicos_gerais"] },
  { match: /^80/, segments: ["vigilancia_seguranca"] },
  { match: /^81/, segments: ["limpeza", "servicos_gerais"] },
  { match: /^82/, segments: ["servicos_gerais"] },
  { match: /^85/, segments: ["educacao"] },
  { match: /^86/, segments: ["saude"] },
  { match: /^95/, segments: ["equipamentos"] }
];

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Match tolerante: usa word boundaries para termos curtos (evita que
 * "programa" case com "grama") e substring para termos longos (>=10 chars
 * onde boundary é raro: "agua subterranea", "estudo de impacto ambiental").
 */
function termMatches(normalizedText: string, normalizedTerm: string): boolean {
  if (normalizedTerm.length < 10) {
    // Word boundary para termos curtos
    const escaped = normalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`);
    return regex.test(normalizedText);
  }
  return normalizedText.includes(normalizedTerm);
}

/**
 * Resolve segmentos a partir de um código CNAE.
 * Aceita formatos: "71.12-0-00", "7112000", "7112", "71".
 */
export function resolveCnaeSegments(cnaeCode: string | null | undefined): string[] {
  if (!cnaeCode) return [];
  const digits = cnaeCode.replace(/\D/g, "");
  if (!digits) return [];

  for (const entry of CNAE_TO_SEGMENTS) {
    if (entry.match.test(digits)) {
      return entry.segments;
    }
  }
  return [];
}

/**
 * Resolve segmentos a partir de múltiplos CNAEs (principal + secundários).
 * Deduplica mantendo ordem de prioridade.
 */
export function resolveSegmentsFromCnaes(cnaes: Array<string | null | undefined>): string[] {
  const out = new Set<string>();
  for (const code of cnaes) {
    for (const seg of resolveCnaeSegments(code)) {
      out.add(seg);
    }
  }
  return Array.from(out);
}

/**
 * Detecta segmentos a partir de texto livre (ex: objetoCompra, descrição de item).
 * Retorna segmentos que têm pelo menos 1 termo casado no texto.
 */
export function detectSegmentsInText(text: string | null | undefined): string[] {
  if (!text) return [];
  const normalized = normalizeForMatch(text);
  if (normalized.length < 4) return [];

  const matched = new Set<string>();
  for (const [segment, terms] of Object.entries(SEGMENT_TERMS)) {
    for (const term of terms) {
      const normalizedTerm = normalizeForMatch(term);
      if (normalizedTerm.length >= 4 && termMatches(normalized, normalizedTerm)) {
        matched.add(segment);
        break;
      }
    }
  }
  return Array.from(matched);
}
