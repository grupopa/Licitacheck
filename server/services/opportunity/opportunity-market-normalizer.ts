import { extractMeaningfulTokens, normalizeSearchText } from "@/lib/text";

type OpportunityMarketFamilyDefinition = {
  key: string;
  label: string;
  aliases: string[];
  keywords: string[];
};

export type OpportunityMarketFamilyResolution = {
  familyKey: string;
  familyLabel: string;
  familyAliases: string[];
  matchedTokens: string[];
  confidence: number;
  expandedTokens: string[];
  isFallback: boolean;
};

const MARKET_STOPWORDS = new Set([
  "para",
  "com",
  "sem",
  "item",
  "lote",
  "grupo",
  "objeto",
  "contratacao",
  "aquisicao",
  "prestacao",
  "servico",
  "servicos",
  "fornecimento",
  "empresa",
  "licitante",
  "material",
  "materiais",
  "solucao",
  "solucoes",
  "equipamento",
  "equipamentos",
  "demanda",
  "atender",
  "atendimento",
  "conforme",
  "termo",
  "referencia",
  "edital",
  "registro",
  "precos",
  "preco",
  "sistema",
  "sistemas",
  "kit",
  "kits",
  "suporte",
  "tecnico",
  "tecnica",
  "implantacao",
  "implantacoes",
  "ajudar",
  "hora",
  "horas",
  "dia",
  "dias",
  "mes",
  "meses",
  "qualidade",
  "fabricante",
  "modelo",
  "itemreferencia",
  "referencia",
  "videos",
  "video",
  "alta",
  "baixo",
  "principal",
  "anexo",
  "apendice"
]);

const TOKEN_EQUIVALENCE_GROUPS = [
  ["notebook", "laptop", "ultrabook", "portatil"],
  ["desktop", "microcomputador", "computador", "workstation", "estacao"],
  ["tablet", "ipad", "tab"],
  ["licenca", "licenciamento", "subscricao", "assinatura"],
  ["software", "solucao", "plataforma", "aplicativo"],
  ["antivirus", "endpoint", "edr", "protecao", "seguranca"],
  ["switch", "roteador", "router", "firewall", "rede", "networking"],
  ["internet", "conectividade", "link", "fibra", "banda", "dados"],
  ["servidor", "storage", "armazenamento", "backup"],
  ["camera", "cftv", "videomonitoramento", "monitoramento", "nvr", "dvr"],
  ["impressora", "multifuncional", "scanner", "plotter"],
  ["cadeira", "mesa", "mobiliario", "armario", "gaveteiro", "longarina"],
  ["telefone", "telefonia", "voip", "ramal", "comunicacao"],
  ["medicamento", "hospitalar", "saude", "insumo", "material"],
  ["limpeza", "higienizacao", "conservacao", "asseio"],
  ["vigilancia", "seguranca", "porteiro", "controle", "acesso"],
  ["merenda", "alimento", "genero", "alimenticio", "cesta"],
  ["toner", "cartucho", "suprimento", "insumo"],
  ["nobreak", "estabilizador", "energia"],
  ["uniforme", "vestuario", "epi", "fardamento"],
  ["pneu", "veiculo", "automotivo", "motocicleta"],
  ["combustivel", "diesel", "gasolina", "etanol"],
  ["ar-condicionado", "climatizacao", "hvac", "refrigeracao"]
].map((group) => group.map((token) => normalizeSearchText(token)));

const MARKET_FAMILY_DEFINITIONS: OpportunityMarketFamilyDefinition[] = [
  {
    key: "notebooks_e_computadores",
    label: "Notebooks e computadores corporativos",
    aliases: ["hardware de escritorio", "microinformatica corporativa"],
    keywords: [
      "notebook",
      "laptop",
      "ultrabook",
      "desktop",
      "microcomputador",
      "computador",
      "workstation",
      "tablet",
      "monitor"
    ]
  },
  {
    key: "licenciamento_e_seguranca",
    label: "Licenciamento de software e seguranca",
    aliases: ["subscricao de software", "seguranca digital"],
    keywords: [
      "licenca",
      "licenciamento",
      "assinatura",
      "subscricao",
      "software",
      "antivirus",
      "endpoint",
      "edr",
      "backup",
      "office"
    ]
  },
  {
    key: "impressao_e_suprimentos",
    label: "Impressao, multifuncionais e suprimentos",
    aliases: ["parque de impressao", "suprimentos de impressao"],
    keywords: [
      "impressora",
      "multifuncional",
      "scanner",
      "plotter",
      "toner",
      "cartucho",
      "suprimento",
      "copiadora"
    ]
  },
  {
    key: "conectividade_e_rede",
    label: "Conectividade, rede e telecom",
    aliases: ["infraestrutura de rede", "link dedicado"],
    keywords: [
      "internet",
      "link",
      "fibra",
      "conectividade",
      "switch",
      "roteador",
      "router",
      "firewall",
      "wifi",
      "telefonia",
      "voip"
    ]
  },
  {
    key: "servidores_e_storage",
    label: "Servidores, storage e datacenter",
    aliases: ["infraestrutura de datacenter", "armazenamento corporativo"],
    keywords: [
      "servidor",
      "storage",
      "armazenamento",
      "nobreak",
      "virtualizacao",
      "datacenter",
      "backup"
    ]
  },
  {
    key: "videomonitoramento_e_cftv",
    label: "Videomonitoramento e CFTV",
    aliases: ["monitoramento por cameras", "seguranca eletronica"],
    keywords: [
      "camera",
      "cftv",
      "videomonitoramento",
      "monitoramento",
      "nvr",
      "dvr",
      "alarme"
    ]
  },
  {
    key: "mobiliario_corporativo",
    label: "Mobiliario corporativo",
    aliases: ["moveis de escritorio", "mobiliario administrativo"],
    keywords: [
      "cadeira",
      "mesa",
      "armario",
      "gaveteiro",
      "longarina",
      "mobiliario",
      "estacao"
    ]
  },
  {
    key: "limpeza_e_asseio",
    label: "Limpeza, conservacao e higienizacao",
    aliases: ["servicos de asseio", "servicos continuados de limpeza"],
    keywords: [
      "limpeza",
      "conservacao",
      "higienizacao",
      "asseio",
      "copeiragem",
      "zeladoria"
    ]
  },
  {
    key: "climatizacao_e_ar_condicionado",
    label: "Climatizacao, refrigeracao e ar-condicionado",
    aliases: ["manutencao de climatizacao", "instalacao de ar-condicionado"],
    keywords: [
      "ar-condicionado",
      "climatizacao",
      "refrigeracao",
      "hvac",
      "btu",
      "condensadora",
      "evaporadora",
      "fluido refrigerante",
      "capacitor",
      "isolamento",
      "instalacao",
      "manutencao",
      "higienizacao"
    ]
  },
  {
    key: "vigilancia_e_controle_de_acesso",
    label: "Vigilancia e controle de acesso",
    aliases: ["seguranca patrimonial", "postos de vigilancia"],
    keywords: [
      "vigilancia",
      "vigia",
      "porteiro",
      "portaria",
      "controle",
      "acesso",
      "seguranca"
    ]
  },
  {
    key: "generos_alimenticios",
    label: "Generos alimenticios e merenda",
    aliases: ["alimentos e cesta basica", "merenda escolar"],
    keywords: [
      "alimento",
      "alimenticio",
      "genero",
      "merenda",
      "cesta",
      "arroz",
      "feijao",
      "proteina"
    ]
  },
  {
    key: "saude_hospitalar",
    label: "Saude, medicamentos e material hospitalar",
    aliases: ["insumos hospitalares", "assistencia hospitalar"],
    keywords: [
      "medicamento",
      "hospitalar",
      "saude",
      "seringa",
      "luva",
      "curativo",
      "insumo",
      "equipamento medico"
    ]
  },
  {
    key: "uniformes_e_epi",
    label: "Uniformes, vestuario e EPI",
    aliases: ["equipamentos de protecao individual", "fardamento"],
    keywords: [
      "uniforme",
      "vestuario",
      "epi",
      "calcado",
      "camisa",
      "fardamento",
      "bota"
    ]
  }
];

function singularizeToken(token: string) {
  if (token.length <= 4) {
    return token;
  }

  if (token.endsWith("oes")) {
    return `${token.slice(0, -3)}ao`;
  }

  if (token.endsWith("ais")) {
    return `${token.slice(0, -3)}al`;
  }

  if (token.endsWith("eis")) {
    return `${token.slice(0, -3)}el`;
  }

  if (token.endsWith("ns")) {
    return `${token.slice(0, -2)}m`;
  }

  if (token.endsWith("s") && !token.endsWith("us")) {
    return token.slice(0, -1);
  }

  return token;
}

function uniqueValues(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function countOverlap(left: string[], right: string[]) {
  const rightSet = new Set(right);

  return left.filter((token) => rightSet.has(token)).length;
}

function countPhraseHits(value: string, phrases: string[]) {
  const normalizedValue = normalizeSearchText(value);

  return phrases.reduce((total, phrase) => {
    const normalizedPhrase = normalizeSearchText(phrase);
    return normalizedPhrase && normalizedValue.includes(normalizedPhrase) ? total + 1 : total;
  }, 0);
}

export function expandOpportunityMarketTokens(tokens: string[]) {
  const expanded = new Set<string>();

  for (const rawToken of tokens) {
    const token = normalizeSearchText(rawToken);

    if (!token) {
      continue;
    }

    const singular = singularizeToken(token);

    expanded.add(token);
    expanded.add(singular);

    for (const group of TOKEN_EQUIVALENCE_GROUPS) {
      if (!group.includes(token) && !group.includes(singular)) {
        continue;
      }

      for (const synonym of group) {
        expanded.add(synonym);
        expanded.add(singularizeToken(synonym));
      }
    }
  }

  return [...expanded].filter(Boolean);
}

export function buildOpportunityMarketTokens(value: string) {
  const baseTokens = buildOpportunityCoreTokens(value);

  return uniqueValues(expandOpportunityMarketTokens(baseTokens));
}

export function buildOpportunityCoreTokens(value: string) {
  return extractMeaningfulTokens(value, MARKET_STOPWORDS, 3).slice(0, 24);
}

export function resolveOpportunityMarketFamily(input: {
  title: string;
  context?: string | null;
}): OpportunityMarketFamilyResolution {
  const title = input.title ?? "";
  const context = input.context ?? "";
  const titleTokens = buildOpportunityMarketTokens(title);
  const contextTokens = buildOpportunityMarketTokens(context);
  const titleCoreTokens = buildOpportunityCoreTokens(title);
  const contextCoreTokens = buildOpportunityCoreTokens(context);

  const scoredFamilies = MARKET_FAMILY_DEFINITIONS.map((family) => {
    const familyTokens = uniqueValues(expandOpportunityMarketTokens(family.keywords));
    const matchedTokens = uniqueValues(
      titleTokens.filter((token) => familyTokens.includes(token))
    );
    const titleHits = countOverlap(titleCoreTokens, familyTokens);
    const contextHits = countOverlap(contextCoreTokens, familyTokens);
    const aliasHits = countPhraseHits(`${title} ${context}`, [...family.aliases, family.label]);
    const score = titleHits * 4 + Math.min(1, contextHits) + aliasHits * 2;

    return {
      family,
      matchedTokens,
      titleHits,
      contextHits,
      score
    };
  })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score);

  const bestMatch = scoredFamilies[0];

  if (
    !bestMatch ||
    (bestMatch.titleHits === 0 &&
      bestMatch.matchedTokens.length === 0 &&
      bestMatch.contextHits <= 1)
  ) {
    return {
      familyKey: "manual_review",
      familyLabel: "Familia equivalente ainda indefinida",
      familyAliases: [],
      matchedTokens: [],
      confidence: 0.32,
      expandedTokens: uniqueValues([...titleTokens, ...contextTokens]),
      isFallback: true
    };
  }

  return {
    familyKey: bestMatch.family.key,
    familyLabel: bestMatch.family.label,
    familyAliases: bestMatch.family.aliases,
    matchedTokens: bestMatch.matchedTokens,
    confidence: Math.min(
      0.38 +
        bestMatch.titleHits * 0.12 +
        Math.min(0.08, bestMatch.contextHits * 0.03) +
        Math.min(0.12, bestMatch.matchedTokens.length * 0.04),
      0.95
    ),
    expandedTokens: uniqueValues([...titleTokens, ...contextTokens]),
    isFallback: false
  };
}

export function shareOpportunityFamily(left: OpportunityMarketFamilyResolution, right: OpportunityMarketFamilyResolution) {
  if (left.isFallback || right.isFallback) {
    return false;
  }

  return left.familyKey === right.familyKey;
}

export function summarizeOpportunityFamilyLabel(resolution: OpportunityMarketFamilyResolution) {
  if (resolution.isFallback) {
    return "Familia equivalente ainda depende de revisao manual.";
  }

  const aliasLabel =
    resolution.familyAliases.length > 0
      ? ` Alias operacionais: ${resolution.familyAliases.slice(0, 2).join(", ")}.`
      : "";

  return `Familia equivalente consolidada como ${resolution.familyLabel.toLowerCase()}.${aliasLabel}`;
}
