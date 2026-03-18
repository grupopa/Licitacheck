import type { DocumentCategory, RequirementCategory } from "@prisma/client";

export type RequirementRule = {
  key: string;
  category: RequirementCategory;
  title: string;
  description: string;
  editalSignals: string[];
  documentSignals: string[];
  expectedCategories: DocumentCategory[];
};

export type DocumentCategoryRule = {
  category: DocumentCategory;
  fileNameSignals: string[];
  textSignals: string[];
};

export const SECTION_CATEGORY_HINTS: Array<{
  category: RequirementCategory;
  signals: string[];
}> = [
  {
    category: "HABILITACAO_JURIDICA",
    signals: ["habilitacao juridica", "documentacao juridica", "regularidade juridica"]
  },
  {
    category: "REGULARIDADE_FISCAL_TRABALHISTA",
    signals: [
      "regularidade fiscal e trabalhista",
      "regularidade fiscal",
      "regularidade trabalhista",
      "fiscal e trabalhista"
    ]
  },
  {
    category: "QUALIFICACAO_ECONOMICO_FINANCEIRA",
    signals: [
      "qualificacao economico financeira",
      "qualificacao economico-financeira",
      "economico financeira",
      "economico-financeira"
    ]
  },
  {
    category: "QUALIFICACAO_TECNICA",
    signals: ["qualificacao tecnica", "capacidade tecnica", "aptidao tecnica"]
  },
  {
    category: "DECLARACOES",
    signals: ["declaracoes", "outras declaracoes", "declaracoes obrigatorias"]
  }
];

export const FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT: Record<
  RequirementCategory,
  DocumentCategory[]
> = {
  HABILITACAO_JURIDICA: ["CONTRATO_SOCIAL", "CARTAO_CNPJ"],
  REGULARIDADE_FISCAL_TRABALHISTA: [
    "CERTIDAO_FEDERAL",
    "CERTIDAO_ESTADUAL",
    "CERTIDAO_MUNICIPAL",
    "FGTS",
    "CNDT"
  ],
  QUALIFICACAO_ECONOMICO_FINANCEIRA: ["FALENCIA_CONCORDATA", "BALANCO_PATRIMONIAL"],
  QUALIFICACAO_TECNICA: ["ATESTADO_CAPACIDADE_TECNICA"],
  DECLARACOES: ["DECLARACAO"],
  OUTROS: ["UNKNOWN"]
};

export const REQUIREMENT_RULES: RequirementRule[] = [
  {
    key: "contrato_social",
    category: "HABILITACAO_JURIDICA",
    title: "Contrato social ou ato constitutivo atualizado",
    description:
      "Apresentar ato constitutivo, estatuto ou contrato social compatível com o objeto licitado.",
    editalSignals: [
      "contrato social",
      "ato constitutivo",
      "estatuto social",
      "estatuto em vigor",
      "requerimento de empresario",
      "registro comercial"
    ],
    documentSignals: [
      "contrato social",
      "ato constitutivo",
      "estatuto social",
      "alteracao contratual",
      "junta comercial"
    ],
    expectedCategories: ["CONTRATO_SOCIAL"]
  },
  {
    key: "cartao_cnpj",
    category: "HABILITACAO_JURIDICA",
    title: "Comprovante de inscrição no CNPJ",
    description:
      "Apresentar comprovante atualizado de inscrição e situação cadastral no CNPJ.",
    editalSignals: [
      "cartao cnpj",
      "comprovante de inscricao",
      "situacao cadastral",
      "inscricao no cnpj"
    ],
    documentSignals: [
      "cartao cnpj",
      "comprovante de inscricao",
      "situacao cadastral",
      "cadastro nacional da pessoa juridica"
    ],
    expectedCategories: ["CARTAO_CNPJ"]
  },
  {
    key: "certidao_federal",
    category: "REGULARIDADE_FISCAL_TRABALHISTA",
    title: "Certidão conjunta de débitos federais",
    description:
      "Comprovar regularidade perante a Receita Federal e a dívida ativa da União.",
    editalSignals: [
      "certidao conjunta",
      "tributos federais",
      "divida ativa da uniao",
      "receita federal",
      "pgfn"
    ],
    documentSignals: [
      "receita federal",
      "divida ativa da uniao",
      "pgfn",
      "tributos federais",
      "certidao conjunta"
    ],
    expectedCategories: ["CERTIDAO_FEDERAL"]
  },
  {
    key: "certidao_estadual",
    category: "REGULARIDADE_FISCAL_TRABALHISTA",
    title: "Certidão estadual",
    description: "Comprovar regularidade fiscal perante a fazenda estadual.",
    editalSignals: ["certidao estadual", "fazenda estadual", "tributos estaduais", "sefaz"],
    documentSignals: ["certidao estadual", "fazenda estadual", "tributos estaduais", "sefaz"],
    expectedCategories: ["CERTIDAO_ESTADUAL"]
  },
  {
    key: "certidao_municipal",
    category: "REGULARIDADE_FISCAL_TRABALHISTA",
    title: "Certidão municipal",
    description: "Comprovar regularidade fiscal perante a fazenda municipal.",
    editalSignals: [
      "certidao municipal",
      "fazenda municipal",
      "tributos municipais",
      "prefeitura"
    ],
    documentSignals: [
      "certidao municipal",
      "fazenda municipal",
      "tributos municipais",
      "prefeitura"
    ],
    expectedCategories: ["CERTIDAO_MUNICIPAL"]
  },
  {
    key: "fgts",
    category: "REGULARIDADE_FISCAL_TRABALHISTA",
    title: "Certificado de regularidade do FGTS",
    description: "Documento emitido pela Caixa com validade na data da sessão.",
    editalSignals: [
      "fgts",
      "certificado de regularidade do fgts",
      "regularidade do fgts",
      "crf"
    ],
    documentSignals: [
      "fgts",
      "certificado de regularidade",
      "regularidade do empregador",
      "caixa economica federal",
      "crf"
    ],
    expectedCategories: ["FGTS"]
  },
  {
    key: "cndt",
    category: "REGULARIDADE_FISCAL_TRABALHISTA",
    title: "Certidão negativa de débitos trabalhistas",
    description: "CNDT válida na data da disputa.",
    editalSignals: [
      "cndt",
      "debitos trabalhistas",
      "certidao negativa de debitos trabalhistas",
      "justica do trabalho"
    ],
    documentSignals: [
      "cndt",
      "debitos trabalhistas",
      "certidao negativa de debitos trabalhistas",
      "justica do trabalho"
    ],
    expectedCategories: ["CNDT"]
  },
  {
    key: "falencia",
    category: "QUALIFICACAO_ECONOMICO_FINANCEIRA",
    title: "Certidão negativa de falência ou recuperação judicial",
    description:
      "Certidão emitida pelo distribuidor da sede da pessoa jurídica, observada a validade prevista no edital.",
    editalSignals: [
      "certidao negativa de falencia",
      "falencia",
      "recuperacao judicial",
      "recuperacao extrajudicial",
      "concordata"
    ],
    documentSignals: [
      "falencia",
      "recuperacao judicial",
      "recuperacao extrajudicial",
      "concordata",
      "distribuidor"
    ],
    expectedCategories: ["FALENCIA_CONCORDATA"]
  },
  {
    key: "balanco",
    category: "QUALIFICACAO_ECONOMICO_FINANCEIRA",
    title: "Balanço patrimonial do último exercício",
    description:
      "Balanço patrimonial e demonstrações contábeis já exigíveis.",
    editalSignals: [
      "balanco patrimonial",
      "demonstracoes contabeis",
      "liquidez geral",
      "liquidez corrente",
      "solvencia geral"
    ],
    documentSignals: [
      "balanco patrimonial",
      "demonstracoes contabeis",
      "termo de abertura",
      "termo de encerramento",
      "liquidez corrente",
      "solvencia geral"
    ],
    expectedCategories: ["BALANCO_PATRIMONIAL"]
  },
  {
    key: "atestado_tecnico",
    category: "QUALIFICACAO_TECNICA",
    title: "Atestado de capacidade técnica",
    description:
      "Atestado emitido por pessoa jurídica de direito público ou privado com escopo compatível com o objeto.",
    editalSignals: [
      "atestado de capacidade tecnica",
      "capacidade tecnica",
      "aptidao",
      "experiencia anterior",
      "acervo tecnico"
    ],
    documentSignals: [
      "atestado",
      "capacidade tecnica",
      "aptidao",
      "objeto semelhante",
      "acervo tecnico"
    ],
    expectedCategories: ["ATESTADO_CAPACIDADE_TECNICA"]
  },
  {
    key: "declaracao_fato_impeditivo",
    category: "DECLARACOES",
    title: "Declaração de inexistência de fato impeditivo",
    description: "Declaração assinada pelo representante legal da empresa.",
    editalSignals: [
      "fato impeditivo",
      "inexistencia de fato impeditivo",
      "fatos impeditivos"
    ],
    documentSignals: ["fato impeditivo", "impeditivo", "declaro", "declaracao"],
    expectedCategories: ["DECLARACAO"]
  },
  {
    key: "declaracao_trabalho_menor",
    category: "DECLARACOES",
    title: "Declaração relativa ao trabalho de menor",
    description:
      "Declaração de cumprimento do art. 7º, XXXIII, da Constituição.",
    editalSignals: ["trabalho de menor", "art 7", "xxxiii", "menor de idade"],
    documentSignals: [
      "trabalho de menor",
      "art 7",
      "xxxiii",
      "menor de dezoito",
      "menor de 18"
    ],
    expectedCategories: ["DECLARACAO"]
  }
];

export const DOCUMENT_CATEGORY_RULES: DocumentCategoryRule[] = [
  {
    category: "CARTAO_CNPJ",
    fileNameSignals: ["cnpj", "cartao", "cadastro"],
    textSignals: [
      "comprovante de inscricao",
      "situacao cadastral",
      "cadastro nacional da pessoa juridica",
      "cnpj"
    ]
  },
  {
    category: "CERTIDAO_FEDERAL",
    fileNameSignals: ["federal", "receita", "pgfn", "uniao"],
    textSignals: [
      "receita federal",
      "procuradoria geral da fazenda nacional",
      "pgfn",
      "divida ativa da uniao",
      "tributos federais",
      "certidao conjunta"
    ]
  },
  {
    category: "CERTIDAO_ESTADUAL",
    fileNameSignals: ["estadual", "sefaz", "estado"],
    textSignals: ["fazenda estadual", "tributos estaduais", "sefaz", "certidao estadual"]
  },
  {
    category: "CERTIDAO_MUNICIPAL",
    fileNameSignals: ["municipal", "prefeitura", "municipio"],
    textSignals: [
      "fazenda municipal",
      "tributos municipais",
      "prefeitura",
      "certidao municipal"
    ]
  },
  {
    category: "FGTS",
    fileNameSignals: ["fgts", "crf"],
    textSignals: [
      "fgts",
      "certificado de regularidade",
      "regularidade do empregador",
      "caixa economica federal",
      "crf"
    ]
  },
  {
    category: "CNDT",
    fileNameSignals: ["cndt", "trabalh"],
    textSignals: [
      "cndt",
      "certidao negativa de debitos trabalhistas",
      "justica do trabalho",
      "debitos inadimplidos"
    ]
  },
  {
    category: "FALENCIA_CONCORDATA",
    fileNameSignals: ["falencia", "recuperacao", "concordata"],
    textSignals: [
      "falencia",
      "recuperacao judicial",
      "recuperacao extrajudicial",
      "concordata",
      "distribuidor"
    ]
  },
  {
    category: "ATESTADO_CAPACIDADE_TECNICA",
    fileNameSignals: ["atestado", "capacidade", "tecnica"],
    textSignals: ["atestado", "capacidade tecnica", "aptidao", "objeto semelhante"]
  },
  {
    category: "DECLARACAO",
    fileNameSignals: ["declaracao", "decl"],
    textSignals: [
      "declaracao",
      "declaro",
      "fato impeditivo",
      "art 7",
      "xxxiii",
      "requisitos de habilitacao"
    ]
  },
  {
    category: "CONTRATO_SOCIAL",
    fileNameSignals: ["contrato", "estatuto", "constitutivo"],
    textSignals: [
      "contrato social",
      "ato constitutivo",
      "estatuto social",
      "alteracao contratual",
      "junta comercial"
    ]
  },
  {
    category: "BALANCO_PATRIMONIAL",
    fileNameSignals: ["balanco", "demonstrac", "contabil"],
    textSignals: [
      "balanco patrimonial",
      "demonstracoes contabeis",
      "termo de abertura",
      "termo de encerramento",
      "liquidez corrente"
    ]
  },
  {
    category: "EDITAL",
    fileNameSignals: ["edital", "pregao", "concorrencia", "licitacao"],
    textSignals: [
      "edital",
      "pregao eletronico",
      "concorrencia",
      "objeto da licitacao",
      "condicoes de participacao"
    ]
  },
  {
    category: "TERMO_REFERENCIA",
    fileNameSignals: ["termo", "referencia", "tr"],
    textSignals: [
      "termo de referencia",
      "especificacoes tecnicas",
      "criterios de aceitacao",
      "quantitativo estimado"
    ]
  },
  {
    category: "PROPOSTA_CATALOGO",
    fileNameSignals: ["proposta", "catalogo", "catlogo", "comercial"],
    textSignals: [
      "proposta comercial",
      "catalogo",
      "especificacao do item",
      "marca ofertada",
      "modelo ofertado"
    ]
  }
];
