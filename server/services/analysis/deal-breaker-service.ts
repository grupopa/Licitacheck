/**
 * Deal-breaker detector for extracted requirements.
 *
 * Combines two signals:
 *  1. Pattern-based rules: detects uncommon/restrictive requirements regardless of profile.
 *  2. Profile-aware rules: flags mismatches between the user's CNAE/keywords and what
 *     the requirement demands.
 *
 * Output risk levels:
 *  IMPEDITIVO — likely disqualifying given the company's profile.
 *  ATENCAO    — unusual or restrictive; requires manual verification.
 */

export type DealBreakerRisk = "IMPEDITIVO" | "ATENCAO";

export type DealBreakerFlag = {
  requirementId: string;
  title: string;
  category: string;
  risk: DealBreakerRisk;
  reason: string;
};

type RequirementInput = {
  id: string;
  title: string;
  description: string;
  category: string;
  isRequired: boolean;
};

type UserProfileInput = {
  primaryCnaeCode?: string | null;
  secondaryCnaeCodes?: string[] | null;
  areasOfExpertise?: string[] | null;
  avoidedKeywords?: string[] | null;
  keywordHints?: string[] | null;
};

// CNAE prefixes that are NOT related to engineering/construction — used to detect
// CREA/CAU mismatches when the company operates in software, trade, services, etc.
const NON_ENGINEERING_CNAE_PREFIXES = [
  "47", // Comércio varejista
  "46", // Comércio atacadista
  "62", // TI e desenvolvimento de software
  "63", // Serviços de informação
  "69", // Atividades jurídicas e contábeis
  "70", // Consultoria
  "73", // Publicidade
  "74", // Outras profissionais
  "81", // Serviços para edifícios / limpeza
  "82", // Serviços de escritório
  "85", // Educação
  "86", // Saúde humana
  "87", // Atendimento residencial
  "88", // Serviços sociais
  "49", // Transporte terrestre
  "52", // Armazenagem e atividades auxiliares
];

// CNAE prefixes for health/pharma — Anvisa mismatch when company is NOT in these
const HEALTH_CNAE_PREFIXES = ["86", "21", "47.7", "26.6"];

type PatternRule = {
  keywords: string[];
  risk: DealBreakerRisk;
  reason: string;
};

const PATTERN_RULES: PatternRule[] = [
  {
    keywords: ["crea ", "crea/", "registro no crea", "registro crea"],
    risk: "ATENCAO",
    reason: "Exige registro no CREA (Conselho de Engenharia). Verificar se a empresa ou responsável técnico possui habilitação."
  },
  {
    keywords: ["cau ", "cau/", "registro no cau", "registro cau"],
    risk: "ATENCAO",
    reason: "Exige registro no CAU (Conselho de Arquitetura). Verificar se há arquiteto responsável habilitado."
  },
  {
    keywords: ["anvisa", "alvará sanitário", "licença sanitária", "vigilância sanitária"],
    risk: "ATENCAO",
    reason: "Exige autorização ou registro na Anvisa/vigilância sanitária. Verificar se a empresa possui as licenças necessárias."
  },
  {
    keywords: ["carta do fabricante", "autorização do fabricante", "distribuidor autorizado", "revendedor autorizado"],
    risk: "ATENCAO",
    reason: "Exige carta ou autorização do fabricante. Empresas revendedoras devem confirmar vínculo formal."
  },
  {
    keywords: ["assistência técnica autorizada", "assistência autorizada", "centro de assistência"],
    risk: "ATENCAO",
    reason: "Exige rede de assistência técnica autorizada. Verificar capacidade de atendimento pós-venda."
  },
  {
    keywords: ["vistoria técnica", "visita técnica obrigatória", "inspeção prévia obrigatória"],
    risk: "ATENCAO",
    reason: "Exige vistoria técnica presencial prévia. Providenciar agendamento antes do prazo de propostas."
  },
  {
    keywords: ["iso 9001", "iso 14001", "iso 27001", "iso/iec", "certificação iso"],
    risk: "ATENCAO",
    reason: "Exige certificação ISO. Verificar se a empresa possui certificação válida ou equivalente aceita."
  },
  {
    keywords: ["capital social mínimo", "capital social igual", "capital social de"],
    risk: "ATENCAO",
    reason: "Exige capital social mínimo. Verificar se o valor registrado na Junta Comercial atende ao requisito."
  },
  {
    keywords: ["patrimônio líquido mínimo", "patrimônio líquido igual", "patrimônio líquido de"],
    risk: "ATENCAO",
    reason: "Exige patrimônio líquido mínimo. Verificar se o balanço patrimonial apresentado satisfaz o critério."
  },
  {
    keywords: ["atestado de capacidade técnica", "atestado técnico", "declaração de capacidade"],
    risk: "ATENCAO",
    reason: "Exige atestado de capacidade técnica. Confirmar se a empresa possui atestados com quantitativo compatível."
  },
  {
    keywords: ["equipe técnica", "quadro técnico", "responsável técnico", "engenheiro responsável"],
    risk: "ATENCAO",
    reason: "Exige comprovação de equipe técnica qualificada. Verificar vínculos empregatícios e registros."
  },
  {
    keywords: ["amostra obrigatória", "envio de amostra", "apresentação de amostra"],
    risk: "ATENCAO",
    reason: "Exige envio de amostra do produto. Providenciar com antecedência para envio dentro do prazo."
  },
  {
    keywords: ["catálogo técnico", "ficha técnica do produto", "datasheet", "especificação técnica do fabricante"],
    risk: "ATENCAO",
    reason: "Exige catálogo ou ficha técnica oficial do fabricante."
  },
  {
    keywords: ["instalação e", "fornecimento e instalação", "instalação incluída", "instalação no local"],
    risk: "ATENCAO",
    reason: "Exige fornecimento com instalação. Verificar capacidade operacional e logística."
  },
  {
    keywords: ["treinamento obrigatório", "capacitação obrigatória", "treinamento de usuários"],
    risk: "ATENCAO",
    reason: "Exige prestação de serviço de treinamento. Verificar capacidade técnica da equipe."
  }
];

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

function applyPatternRules(requirement: RequirementInput): DealBreakerFlag | null {
  const searchable = normalizeText(`${requirement.title} ${requirement.description}`);

  for (const rule of PATTERN_RULES) {
    if (matchesAnyKeyword(searchable, rule.keywords)) {
      return {
        requirementId: requirement.id,
        title: requirement.title,
        category: requirement.category,
        risk: rule.risk,
        reason: rule.reason
      };
    }
  }

  return null;
}

function buildCnaePrefix(code: string | null | undefined): string {
  return (code ?? "").replace(/\D/g, "").slice(0, 2);
}

function isNonEngineeringCompany(cnaeCode: string | null | undefined): boolean {
  const prefix = buildCnaePrefix(cnaeCode);
  return NON_ENGINEERING_CNAE_PREFIXES.includes(prefix);
}

function isNonHealthCompany(cnaeCode: string | null | undefined): boolean {
  const prefix = buildCnaePrefix(cnaeCode);
  return !HEALTH_CNAE_PREFIXES.some((hp) => prefix.startsWith(hp.replace(/\D/g, "").slice(0, 2)));
}

function applyProfileRules(
  requirement: RequirementInput,
  profile: UserProfileInput
): DealBreakerFlag | null {
  const searchable = normalizeText(`${requirement.title} ${requirement.description}`);
  const primaryCnae = profile.primaryCnaeCode ?? null;

  // Avoided keywords from user profile → IMPEDITIVO
  const avoidedKeywords = (profile.avoidedKeywords ?? []).map(normalizeText).filter(Boolean);
  for (const avoided of avoidedKeywords) {
    if (avoided.length >= 4 && searchable.includes(avoided)) {
      return {
        requirementId: requirement.id,
        title: requirement.title,
        category: requirement.category,
        risk: "IMPEDITIVO",
        reason: `O cliente marcou "${avoided}" como critério de exclusão. Esta exigência conflita diretamente com o perfil cadastrado.`
      };
    }
  }

  // CREA/CAU requirement but company is not in engineering/construction → IMPEDITIVO
  const requiresCrea = matchesAnyKeyword(searchable, ["crea", "cau "]);
  if (requiresCrea && primaryCnae && isNonEngineeringCompany(primaryCnae)) {
    return {
      requirementId: requirement.id,
      title: requirement.title,
      category: requirement.category,
      risk: "IMPEDITIVO",
      reason: `A empresa tem CNAE ${primaryCnae} (fora da área de engenharia/arquitetura), mas esta exigência requer registro no CREA ou CAU. Dificilmente será atendida sem responsável técnico habilitado vinculado.`
    };
  }

  // Anvisa requirement but company is not in health/pharma → IMPEDITIVO
  const requiresAnvisa = matchesAnyKeyword(searchable, ["anvisa", "registro anvisa", "regularizacao anvisa"]);
  if (requiresAnvisa && primaryCnae && isNonHealthCompany(primaryCnae)) {
    return {
      requirementId: requirement.id,
      title: requirement.title,
      category: requirement.category,
      risk: "IMPEDITIVO",
      reason: `A empresa tem CNAE ${primaryCnae} (fora da área de saúde/farmácia), mas esta exigência requer regularização na Anvisa. Verificar se a empresa possui autorização de funcionamento.`
    };
  }

  return null;
}

/**
 * Detects deal-breaker flags from extracted requirements.
 *
 * @param requirements - Extracted requirements from the edital analysis
 * @param userProfile  - User's business profile (optional — enables profile-aware rules)
 * @returns Array of deal-breaker flags, deduped by requirementId
 */
export function detectDealBreakers(
  requirements: RequirementInput[],
  userProfile: UserProfileInput | null
): DealBreakerFlag[] {
  const flagById = new Map<string, DealBreakerFlag>();

  for (const requirement of requirements) {
    if (!requirement.isRequired) {
      continue;
    }

    // Profile-aware rules take precedence (may escalate risk to IMPEDITIVO)
    if (userProfile) {
      const profileFlag = applyProfileRules(requirement, userProfile);
      if (profileFlag) {
        flagById.set(requirement.id, profileFlag);
        continue;
      }
    }

    // Pattern-based rules (profile-independent)
    const patternFlag = applyPatternRules(requirement);
    if (patternFlag) {
      flagById.set(requirement.id, patternFlag);
    }
  }

  return Array.from(flagById.values());
}
