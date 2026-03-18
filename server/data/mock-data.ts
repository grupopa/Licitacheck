import type {
  ComplianceStatus,
  DocumentBucket,
  DocumentCategory,
  ExtractionStatus,
  OverallRisk,
  RequirementCategory,
  RequirementStatus,
  SourceStatus,
  SourceType
} from "@prisma/client";

export type MockProviderRecord = {
  cnpj: string;
  companyName: string;
  tradeName?: string;
  legalNature: string;
  primaryActivity: string;
  registrationStatus: string;
  address: string;
  riskSummary: string;
  redFlags: string[];
  publicSourceChecks: Array<{
    source: SourceType;
    status: SourceStatus;
    summary: string;
    findings: string[];
    details: Record<string, unknown>;
  }>;
};

export type SeedRequirement = {
  category: RequirementCategory;
  title: string;
  description: string;
  confidence: number;
  sourceSection: string;
  sourceExcerpt: string;
  manualEdited?: boolean;
  status?: RequirementStatus;
};

export type SeedDocument = {
  originalName: string;
  storagePath: string;
  mimeType: string;
  bucket: DocumentBucket;
  category: DocumentCategory;
  extractionStatus: ExtractionStatus;
  classificationConfidence: number;
  extractedText?: string;
  parsedIssueDate?: string;
  parsedExpiryDate?: string;
  unreadable?: boolean;
  fileSizeBytes: number;
  notes?: string;
};

export type SeedMatch = {
  requirementTitle: string;
  status: ComplianceStatus;
  matchedDocumentNames: string[];
  explanation: string;
  confidenceScore: number;
  warnings: string[];
};

export type SeedAnalysis = {
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: string;
  competitorCnpj: string;
  notes: string;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: OverallRisk;
  requirements: SeedRequirement[];
  documents: SeedDocument[];
  matches: SeedMatch[];
  reportSummary: string;
};

export const providerRecords: Record<string, MockProviderRecord> = {
  "12345678000195": {
    cnpj: "12.345.678/0001-95",
    companyName: "Alfa Solucoes Hospitalares Ltda",
    tradeName: "Alfa Hospitalar",
    legalNature: "Sociedade Empresária Limitada",
    primaryActivity:
      "Comércio atacadista de instrumentos e materiais para uso médico, cirúrgico e hospitalar",
    registrationStatus: "Ativa",
    address: "Rua das Acácias, 450, Curitiba/PR",
    riskSummary:
      "Há sinais de atenção em sanções pretéritas e documentação técnica que requer revisão manual.",
    redFlags: [
      "Registro de penalidade concluída no CEIS/CNEP com histórico recente.",
      "Atestado técnico apresentado em licitação anterior com escopo reduzido.",
      "SICAF com pendência documental sinalizada para atualização."
    ],
    publicSourceChecks: [
      {
        source: "PNCP",
        status: "ALERT",
        summary:
          "Histórico recente de contratos em saúde, com um registro de advertência contratual.",
        findings: [
          "Contrato emergencial homologado em 2025 para fornecimento de kits cirúrgicos.",
          "Ocorrência administrativa sem impedimento de licitar registrada no histórico do contrato."
        ],
        details: {
          contracts: 7,
          recentOccurrences: 1
        }
      },
      {
        source: "CEIS_CNEP",
        status: "ALERT",
        summary:
          "Há anotação encerrada de penalidade administrativa. Recomenda-se verificar o alcance temporal.",
        findings: [
          "Advertência aplicada por atraso na entrega em 2024.",
          "Sem impedimento ativo identificado no momento da consulta."
        ],
        details: {
          activeRestrictions: false,
          historicalEntries: 1
        }
      },
      {
        source: "TCU",
        status: "CLEAR",
        summary: "Nenhum impedimento ativo encontrado nas bases simuladas do TCU.",
        findings: ["Consulta simulada sem registro impeditivo."],
        details: {
          active: false
        }
      },
      {
        source: "SICAF",
        status: "MANUAL_REVIEW",
        summary:
          "SICAF indica documentação próxima do vencimento e requer conferência manual.",
        findings: [
          "Certidão estadual marcada para atualização em menos de 15 dias.",
          "Balanço patrimonial ainda sem anotação de conferência complementar."
        ],
        details: {
          cadastralStatus: "Parcial",
          pendingItems: 2
        }
      }
    ]
  },
  "98765432000198": {
    cnpj: "98.765.432/0001-98",
    companyName: "Beta Engenharia Integrada S.A.",
    tradeName: "Beta Engenharia",
    legalNature: "Sociedade Anônima Fechada",
    primaryActivity: "Construção de edifícios e obras de engenharia civil",
    registrationStatus: "Ativa",
    address: "Avenida do Contorno, 1500, Belo Horizonte/MG",
    riskSummary:
      "Perfil geral favorável, com maior exposição em prova de capacidade técnica.",
    redFlags: [
      "Atestado técnico principal menciona objeto similar, porém com quantitativo inferior ao edital."
    ],
    publicSourceChecks: [
      {
        source: "PNCP",
        status: "CLEAR",
        summary:
          "Histórico regular de contratações públicas nas bases simuladas do PNCP.",
        findings: ["Cinco contratos recentes com adimplemento sem ocorrências críticas."],
        details: {
          contracts: 5,
          alerts: 0
        }
      },
      {
        source: "CEIS_CNEP",
        status: "CLEAR",
        summary: "Nenhuma sanção ou restrição encontrada no mock CEIS/CNEP.",
        findings: ["Sem registros impeditivos ativos ou históricos relevantes."],
        details: {
          activeRestrictions: false,
          historicalEntries: 0
        }
      },
      {
        source: "TCU",
        status: "CLEAR",
        summary: "Base simulada do TCU sem apontamentos impeditivos.",
        findings: ["Não foram localizadas inidoneidades ativas."],
        details: {
          active: false
        }
      },
      {
        source: "SICAF",
        status: "ALERT",
        summary: "Cadastro regular, porém com observação de atualização técnica pendente.",
        findings: ["Necessária conferência manual do atestado técnico principal."],
        details: {
          cadastralStatus: "Regular com observação"
        }
      }
    ]
  },
  "11222333000181": {
    cnpj: "11.222.333/0001-81",
    companyName: "Gamma Tecnologia em Educacao Ltda",
    tradeName: "Gamma EduTech",
    legalNature: "Sociedade Empresária Limitada",
    primaryActivity:
      "Desenvolvimento e licenciamento de programas de computador customizáveis",
    registrationStatus: "Ativa",
    address: "Rua Pernambuco, 88, Recife/PE",
    riskSummary:
      "Há aparente insuficiência documental em regularidade fiscal e declarações obrigatórias.",
    redFlags: [
      "CNDT ausente no conjunto documental inicial.",
      "Certidão municipal com texto ilegível no mock de extração.",
      "Declaração de inexistência de fato impeditivo não foi identificada."
    ],
    publicSourceChecks: [
      {
        source: "PNCP",
        status: "ALERT",
        summary:
          "Há contratação pública recente com objeto semelhante e ressalva sobre execução parcial.",
        findings: ["Registro de glosa parcial em contrato de licenciamento educacional."],
        details: {
          contracts: 4,
          alerts: 1
        }
      },
      {
        source: "CEIS_CNEP",
        status: "CLEAR",
        summary: "Sem sanções impeditivas ativas identificadas no mock.",
        findings: ["Consulta simulada sem restrições vigentes."],
        details: {
          activeRestrictions: false
        }
      },
      {
        source: "TCU",
        status: "CLEAR",
        summary: "Nenhuma ocorrência impeditiva simulada no TCU.",
        findings: ["Base mock sem restrições."],
        details: {
          active: false
        }
      },
      {
        source: "SICAF",
        status: "MANUAL_REVIEW",
        summary:
          "Cadastro requer atualização de certidões fiscais e declaração complementar.",
        findings: [
          "Certidão municipal sem validação automática.",
          "Declaração de enquadramento não localizada na carga inicial."
        ],
        details: {
          cadastralStatus: "Parcial"
        }
      }
    ]
  }
};

export const seedAnalyses: SeedAnalysis[] = [
  {
    caseName: "Impugnação de habilitação para kits cirúrgicos",
    agency: "Secretaria Municipal de Saúde de Curitiba",
    editalNumber: "PE 042/2026",
    sessionDate: "2026-03-28T14:00:00.000Z",
    competitorCnpj: "12.345.678/0001-95",
    notes:
      "Empresa vencedora apresentou documentação técnica e fiscal com indícios de inconsistência. Priorizar revisão do histórico sancionatório.",
    status: "PENDING_REVIEW",
    overallRisk: "HIGH",
    requirements: [
      {
        category: "HABILITACAO_JURIDICA",
        title: "Contrato social ou ato constitutivo atualizado",
        description:
          "Apresentar ato constitutivo em vigor, devidamente registrado, com objeto compatível com a contratação.",
        confidence: 0.94,
        sourceSection: "8.2.1",
        sourceExcerpt:
          "Deverá ser apresentado contrato social consolidado ou estatuto em vigor."
      },
      {
        category: "REGULARIDADE_FISCAL_TRABALHISTA",
        title: "Certidão conjunta de débitos federais",
        description:
          "Comprovação de regularidade fiscal perante a Receita Federal e Procuradoria-Geral da Fazenda Nacional.",
        confidence: 0.91,
        sourceSection: "8.2.2",
        sourceExcerpt:
          "Certidão conjunta de débitos relativos a tributos federais e dívida ativa da União."
      },
      {
        category: "REGULARIDADE_FISCAL_TRABALHISTA",
        title: "Certificado de regularidade do FGTS",
        description: "Documento válido na data da sessão pública.",
        confidence: 0.88,
        sourceSection: "8.2.2",
        sourceExcerpt:
          "Prova de regularidade com o FGTS, emitida pela Caixa Econômica Federal."
      },
      {
        category: "QUALIFICACAO_ECONOMICO_FINANCEIRA",
        title: "Certidão negativa de falência ou recuperação judicial",
        description: "Certidão emitida pelo distribuidor da sede da pessoa jurídica.",
        confidence: 0.9,
        sourceSection: "8.2.3",
        sourceExcerpt:
          "Certidão negativa de falência expedida há no máximo 90 dias."
      },
      {
        category: "QUALIFICACAO_TECNICA",
        title:
          "Atestado de capacidade técnica compatível com fornecimento hospitalar",
        description:
          "Atestado emitido por pessoa jurídica de direito público ou privado comprovando fornecimento compatível em quantidade e complexidade.",
        confidence: 0.86,
        sourceSection: "8.2.4",
        sourceExcerpt:
          "Atestado que demonstre aptidão para fornecimento de materiais médicos similares."
      },
      {
        category: "DECLARACOES",
        title: "Declaração de inexistência de fato impeditivo",
        description: "Declaração assinada pelo representante legal da licitante.",
        confidence: 0.82,
        sourceSection: "8.2.5",
        sourceExcerpt:
          "Declaração de que inexistem fatos impeditivos para participar da licitação."
      }
    ],
    documents: [
      {
        originalName: "edital_pe_042_2026.pdf",
        storagePath: "seed/edital_pe_042_2026.pdf",
        mimeType: "application/pdf",
        bucket: "EDITAL",
        category: "EDITAL",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.99,
        extractedText:
          "8.2.1 contrato social consolidado. 8.2.2 certidão federal e FGTS. 8.2.3 falência. 8.2.4 atestado técnico. 8.2.5 declaração de fato impeditivo.",
        fileSizeBytes: 198540
      },
      {
        originalName: "cartao_cnpj_alfa.pdf",
        storagePath: "seed/cartao_cnpj_alfa.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "CARTAO_CNPJ",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.95,
        extractedText:
          "Comprovante de inscrição e de situação cadastral CNPJ 12.345.678/0001-95.",
        fileSizeBytes: 43422
      },
      {
        originalName: "certidao_federal_alfa.pdf",
        storagePath: "seed/certidao_federal_alfa.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "CERTIDAO_FEDERAL",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.92,
        extractedText:
          "Certidão conjunta positiva com efeitos de negativa. Válida até 25/04/2026.",
        parsedExpiryDate: "2026-04-25T00:00:00.000Z",
        fileSizeBytes: 58421
      },
      {
        originalName: "fgts_alfa_marco.pdf",
        storagePath: "seed/fgts_alfa_marco.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "FGTS",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.9,
        extractedText: "Certificado de Regularidade do FGTS válido até 15/03/2026.",
        parsedExpiryDate: "2026-03-15T00:00:00.000Z",
        fileSizeBytes: 49219
      },
      {
        originalName: "falencia_alfa.pdf",
        storagePath: "seed/falencia_alfa.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "FALENCIA_CONCORDATA",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.87,
        extractedText: "Certidão negativa de falência emitida em 05/03/2026.",
        parsedIssueDate: "2026-03-05T00:00:00.000Z",
        fileSizeBytes: 31200
      },
      {
        originalName: "atestado_hospitalar_alfa.pdf",
        storagePath: "seed/atestado_hospitalar_alfa.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "ATESTADO_CAPACIDADE_TECNICA",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.68,
        extractedText:
          "Atestado de fornecimento de materiais hospitalares em quantitativo reduzido.",
        fileSizeBytes: 87111,
        notes: "Escopo aparenta ser inferior ao quantitativo exigido."
      }
    ],
    matches: [
      {
        requirementTitle: "Contrato social ou ato constitutivo atualizado",
        status: "NON_COMPLIANT",
        matchedDocumentNames: [],
        explanation:
          "Possível inconsistência: não foi localizado contrato social entre os arquivos enviados.",
        confidenceScore: 0.94,
        warnings: [
          "Requirement found in edital but no matching document uploaded."
        ]
      },
      {
        requirementTitle: "Certidão conjunta de débitos federais",
        status: "COMPLIANT",
        matchedDocumentNames: ["certidao_federal_alfa.pdf"],
        explanation:
          "Documento compatível encontrado com validade aparente posterior à sessão.",
        confidenceScore: 0.9,
        warnings: []
      },
      {
        requirementTitle: "Certificado de regularidade do FGTS",
        status: "NON_COMPLIANT",
        matchedDocumentNames: ["fgts_alfa_marco.pdf"],
        explanation:
          "Aparente não conformidade: certificado FGTS com data de validade anterior à sessão pública.",
        confidenceScore: 0.92,
        warnings: ["Possible expired document relative to session date."]
      },
      {
        requirementTitle: "Certidão negativa de falência ou recuperação judicial",
        status: "COMPLIANT",
        matchedDocumentNames: ["falencia_alfa.pdf"],
        explanation:
          "Certidão identificada com emissão recente e sem alerta automático adicional.",
        confidenceScore: 0.84,
        warnings: []
      },
      {
        requirementTitle:
          "Atestado de capacidade técnica compatível com fornecimento hospitalar",
        status: "MANUAL_REVIEW",
        matchedDocumentNames: ["atestado_hospitalar_alfa.pdf"],
        explanation:
          "Requer revisão manual: o atestado foi classificado com confiança moderada e o texto sugere quantitativo inferior ao exigido.",
        confidenceScore: 0.67,
        warnings: [
          "Low confidence classification.",
          "Weak technical proof indicators detected."
        ]
      },
      {
        requirementTitle: "Declaração de inexistência de fato impeditivo",
        status: "NON_COMPLIANT",
        matchedDocumentNames: [],
        explanation:
          "Possível inconsistência: a declaração exigida no edital não foi identificada na carga atual.",
        confidenceScore: 0.88,
        warnings: [
          "Requirement found in edital but no matching document uploaded."
        ]
      }
    ],
    reportSummary:
      "Caso com risco elevado, concentrado em ausência documental, vencimento aparente de FGTS e fragilidade do atestado técnico."
  },
  {
    caseName: "Revisão de habilitação para obra de reforma escolar",
    agency: "Fundação Estadual de Educação de Minas Gerais",
    editalNumber: "CP 017/2026",
    sessionDate: "2026-04-04T13:30:00.000Z",
    competitorCnpj: "98.765.432/0001-98",
    notes:
      "Vencedora com bom histórico público, porém atestado técnico merece comparação detalhada com quantitativos do edital.",
    status: "OPEN",
    overallRisk: "MEDIUM",
    requirements: [
      {
        category: "HABILITACAO_JURIDICA",
        title: "Comprovante de inscrição no CNPJ",
        description: "Comprovante atualizado de inscrição e situação cadastral.",
        confidence: 0.9,
        sourceSection: "10.1",
        sourceExcerpt: "Apresentar cartão CNPJ atualizado."
      },
      {
        category: "REGULARIDADE_FISCAL_TRABALHISTA",
        title: "Certidão negativa de débitos trabalhistas",
        description: "CNDT válida na data da disputa.",
        confidence: 0.89,
        sourceSection: "10.2",
        sourceExcerpt:
          "Prova de inexistência de débitos inadimplidos perante a Justiça do Trabalho."
      },
      {
        category: "QUALIFICACAO_ECONOMICO_FINANCEIRA",
        title: "Balanço patrimonial do último exercício",
        description:
          "Balanço patrimonial já exigível e demonstrações contábeis.",
        confidence: 0.85,
        sourceSection: "10.3",
        sourceExcerpt:
          "Balanço patrimonial e demonstrações contábeis do último exercício social."
      },
      {
        category: "QUALIFICACAO_TECNICA",
        title: "Atestado técnico com quantitativos mínimos de reforma predial",
        description:
          "Atestado com objeto compatível e quantitativos mínimos definidos no anexo técnico.",
        confidence: 0.92,
        sourceSection: "10.4",
        sourceExcerpt:
          "Atestado de capacidade técnica compatível com obra de reforma predial de médio porte."
      }
    ],
    documents: [
      {
        originalName: "edital_cp_017_2026.pdf",
        storagePath: "seed/edital_cp_017_2026.pdf",
        mimeType: "application/pdf",
        bucket: "EDITAL",
        category: "EDITAL",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.99,
        extractedText:
          "10.1 cartão CNPJ. 10.2 CNDT. 10.3 balanço patrimonial. 10.4 atestado técnico com quantitativos mínimos.",
        fileSizeBytes: 287001
      },
      {
        originalName: "cnpj_beta.pdf",
        storagePath: "seed/cnpj_beta.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "CARTAO_CNPJ",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.96,
        extractedText:
          "Comprovante de inscrição e situação cadastral 98.765.432/0001-98.",
        fileSizeBytes: 43321
      },
      {
        originalName: "cndt_beta.pdf",
        storagePath: "seed/cndt_beta.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "CNDT",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.95,
        extractedText: "CNDT válida até 29/04/2026.",
        parsedExpiryDate: "2026-04-29T00:00:00.000Z",
        fileSizeBytes: 29144
      },
      {
        originalName: "balanco_2025_beta.pdf",
        storagePath: "seed/balanco_2025_beta.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "BALANCO_PATRIMONIAL",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.91,
        extractedText:
          "Balanço patrimonial exercício 2025 com termos de abertura e encerramento.",
        fileSizeBytes: 187522
      },
      {
        originalName: "atestado_obra_beta.pdf",
        storagePath: "seed/atestado_obra_beta.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "ATESTADO_CAPACIDADE_TECNICA",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.71,
        extractedText:
          "Atestado de reforma escolar com 4.100 m². Edital exige 5.000 m².",
        fileSizeBytes: 74550
      }
    ],
    matches: [
      {
        requirementTitle: "Comprovante de inscrição no CNPJ",
        status: "COMPLIANT",
        matchedDocumentNames: ["cnpj_beta.pdf"],
        explanation:
          "Cartão CNPJ localizado e classificado com confiança alta.",
        confidenceScore: 0.96,
        warnings: []
      },
      {
        requirementTitle: "Certidão negativa de débitos trabalhistas",
        status: "COMPLIANT",
        matchedDocumentNames: ["cndt_beta.pdf"],
        explanation:
          "CNDT identificada com validade aparente superior à data da sessão.",
        confidenceScore: 0.93,
        warnings: []
      },
      {
        requirementTitle: "Balanço patrimonial do último exercício",
        status: "COMPLIANT",
        matchedDocumentNames: ["balanco_2025_beta.pdf"],
        explanation: "Balanço patrimonial identificado com texto compatível.",
        confidenceScore: 0.9,
        warnings: []
      },
      {
        requirementTitle: "Atestado técnico com quantitativos mínimos de reforma predial",
        status: "MANUAL_REVIEW",
        matchedDocumentNames: ["atestado_obra_beta.pdf"],
        explanation:
          "Requer revisão manual: o atestado foi localizado, mas o texto sugere quantitativo inferior ao mínimo previsto.",
        confidenceScore: 0.73,
        warnings: ["Weak technical proof indicators detected."]
      }
    ],
    reportSummary:
      "Caso com risco médio, concentrado na compatibilidade do atestado técnico com os quantitativos mínimos."
  },
  {
    caseName: "Checagem de documentação para plataforma educacional",
    agency: "Prefeitura do Recife - Secretaria de Educação",
    editalNumber: "PE 099/2026",
    sessionDate: "2026-03-25T15:00:00.000Z",
    competitorCnpj: "11.222.333/0001-81",
    notes:
      "Há lacunas aparentes em certidões fiscais e declarações. Objetivo é consolidar fundamentos para eventual recurso administrativo.",
    status: "PENDING_REVIEW",
    overallRisk: "HIGH",
    requirements: [
      {
        category: "REGULARIDADE_FISCAL_TRABALHISTA",
        title: "Certidão municipal da sede da licitante",
        description: "Comprovar regularidade perante o município da sede.",
        confidence: 0.84,
        sourceSection: "9.3",
        sourceExcerpt: "Certidão municipal válida na data da sessão."
      },
      {
        category: "REGULARIDADE_FISCAL_TRABALHISTA",
        title: "Certidão negativa de débitos trabalhistas",
        description: "CNDT válida na data do certame.",
        confidence: 0.89,
        sourceSection: "9.3",
        sourceExcerpt: "Apresentar CNDT."
      },
      {
        category: "DECLARACOES",
        title: "Declaração de cumprimento do art. 7º, XXXIII, da Constituição",
        description: "Declaração assinada pelo representante legal.",
        confidence: 0.81,
        sourceSection: "9.4",
        sourceExcerpt: "Declaração relativa ao trabalho de menor."
      },
      {
        category: "QUALIFICACAO_TECNICA",
        title: "Atestado técnico de fornecimento de plataforma educacional",
        description:
          "Atestado compatível com solução SaaS educacional e base mínima de usuários.",
        confidence: 0.87,
        sourceSection: "9.5",
        sourceExcerpt:
          "Atestado técnico com experiência em plataforma educacional para rede pública."
      }
    ],
    documents: [
      {
        originalName: "edital_pe_099_2026.pdf",
        storagePath: "seed/edital_pe_099_2026.pdf",
        mimeType: "application/pdf",
        bucket: "EDITAL",
        category: "EDITAL",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.99,
        extractedText:
          "9.3 certidão municipal e CNDT. 9.4 declaração de trabalho de menor. 9.5 atestado técnico para plataforma educacional.",
        fileSizeBytes: 178200
      },
      {
        originalName: "certidao_municipal_gamma.pdf",
        storagePath: "seed/certidao_municipal_gamma.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "CERTIDAO_MUNICIPAL",
        extractionStatus: "FAILED",
        classificationConfidence: 0.64,
        unreadable: true,
        fileSizeBytes: 30125,
        notes: "Arquivo com baixa legibilidade no processo de extração."
      },
      {
        originalName: "atestado_edtech_gamma.pdf",
        storagePath: "seed/atestado_edtech_gamma.pdf",
        mimeType: "application/pdf",
        bucket: "QUALIFICACAO",
        category: "ATESTADO_CAPACIDADE_TECNICA",
        extractionStatus: "EXTRACTED",
        classificationConfidence: 0.88,
        extractedText: "Atestado de solução educacional SaaS para 12.000 alunos.",
        fileSizeBytes: 65502
      }
    ],
    matches: [
      {
        requirementTitle: "Certidão municipal da sede da licitante",
        status: "MANUAL_REVIEW",
        matchedDocumentNames: ["certidao_municipal_gamma.pdf"],
        explanation:
          "Documento localizado, porém a extração falhou e a legibilidade aparente é insuficiente para validação automática.",
        confidenceScore: 0.61,
        warnings: ["Unreadable file.", "Low confidence classification."]
      },
      {
        requirementTitle: "Certidão negativa de débitos trabalhistas",
        status: "NON_COMPLIANT",
        matchedDocumentNames: [],
        explanation:
          "Possível inconsistência: a CNDT exigida não foi identificada entre os arquivos enviados.",
        confidenceScore: 0.9,
        warnings: [
          "Requirement found in edital but no matching document uploaded."
        ]
      },
      {
        requirementTitle:
          "Declaração de cumprimento do art. 7º, XXXIII, da Constituição",
        status: "NON_COMPLIANT",
        matchedDocumentNames: [],
        explanation:
          "Aparente não conformidade: declaração obrigatória não localizada na documentação atual.",
        confidenceScore: 0.86,
        warnings: ["Missing required document."]
      },
      {
        requirementTitle:
          "Atestado técnico de fornecimento de plataforma educacional",
        status: "COMPLIANT",
        matchedDocumentNames: ["atestado_edtech_gamma.pdf"],
        explanation:
          "Atestado técnico identificado com aderência textual ao objeto principal.",
        confidenceScore: 0.89,
        warnings: []
      }
    ],
    reportSummary:
      "Caso com risco alto por lacunas fiscais e declarações ausentes, além de certidão municipal ilegível."
  }
];
