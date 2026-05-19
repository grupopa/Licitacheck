/**
 * CNAE Scoring Service
 *
 * Complementa o radar-opportunity-fit-service com matching por código CNAE numérico.
 * Enquanto o fit service faz matching por tokens de texto da descrição do CNAE,
 * este serviço faz matching direto por código, incluindo:
 *
 * 1. Match exato de código CNAE (7 dígitos)
 * 2. Match por grupo (5 dígitos — mesma divisão/grupo)
 * 3. Match por divisão (2 dígitos — mesmo setor)
 * 4. Tabela de afinidade entre CNAEs relacionados
 *
 * Inspirado no scoring por CNAE do projeto licitaai (gabrieldamasse-01).
 */

// ─── Tipos ──────────────────────────────────────────────────────────────────

export type CnaeProfile = {
  primaryCode: string; // ex: "6201501" (7 dígitos sem pontuação)
  secondaryCodes: string[]; // CNAEs secundários
};

export type CnaeMatchInput = {
  /** Códigos CNAE mencionados no edital/objeto (extraídos ou inferidos) */
  editalCnaeCodes: string[];
  /** Texto do objeto para inferência de CNAE */
  objectText: string;
};

export type CnaeMatchResult = {
  score: number; // 0-100
  tier: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  matches: CnaeMatch[];
  reasons: string[];
};

export type CnaeMatch = {
  companyCnae: string;
  editalCnae: string;
  matchType: "EXACT" | "GROUP" | "DIVISION" | "AFFINITY";
  weight: number;
  description: string;
};

// ─── Tabela de afinidade entre divisões CNAE ────────────────────────────────
// Divisões que frequentemente competem nas mesmas licitações

const CNAE_AFFINITY_MAP: Record<string, string[]> = {
  // TI e Telecomunicações
  "62": ["63", "61", "95", "58"], // Desenvolvimento de software ↔ Processamento de dados, Telecom, Reparação, Edição
  "63": ["62", "61", "58"], // Processamento de dados ↔ Software, Telecom, Edição
  "61": ["62", "63"], // Telecomunicações ↔ Software, Dados

  // Comércio atacadista
  "46": ["47", "45"], // Atacado ↔ Varejo, Veículos
  "47": ["46", "45"], // Varejo ↔ Atacado, Veículos

  // Construção
  "41": ["42", "43"], // Edificações ↔ Infraestrutura, Serviços especializados
  "42": ["41", "43"], // Infraestrutura ↔ Edificações, Serviços especializados
  "43": ["41", "42"], // Serviços especializados ↔ Edificações, Infraestrutura

  // Saúde
  "86": ["87", "21", "32"], // Saúde humana ↔ Assistência social, Farmacêutico, Equipamentos médicos
  "21": ["86", "46", "47"], // Farmacêutico ↔ Saúde, Comércio

  // Educação
  "85": ["58", "62", "63"], // Educação ↔ Edição, Software, Dados

  // Limpeza e facilities
  "81": ["82", "43"], // Limpeza ↔ Serviços administrativos, Construção especializada
  "82": ["81", "80"], // Serviços administrativos ↔ Limpeza, Vigilância
  "80": ["82", "81"], // Vigilância ↔ Administrativos, Limpeza

  // Alimentação
  "56": ["10", "46", "47"], // Alimentação ↔ Indústria alimentícia, Comércio
  "10": ["56", "46"], // Indústria alimentícia ↔ Alimentação, Atacado

  // Transporte
  "49": ["50", "51", "52"], // Transporte terrestre ↔ Aquaviário, Aéreo, Armazenagem
  "52": ["49", "50", "51"], // Armazenagem ↔ Transportes
};

// ─── Inferência de CNAE a partir do texto do objeto ─────────────────────────

const CNAE_KEYWORD_MAP: Array<{ pattern: RegExp; codes: string[]; label: string }> = [
  // TI
  { pattern: /\b(software|sistema|desenvolvimento|aplicativo|app|plataforma digital)\b/i, codes: ["6201", "6202", "6203"], label: "Tecnologia da Informação" },
  { pattern: /\b(suporte tecnico|manutencao de sistema|help desk|service desk)\b/i, codes: ["6209", "6204"], label: "Suporte de TI" },
  { pattern: /\b(hospedagem|hosting|cloud|nuvem|datacenter|data center)\b/i, codes: ["6311", "6319"], label: "Hospedagem e Cloud" },
  { pattern: /\b(rede|cabeamento|fibra optica|infraestrutura de rede)\b/i, codes: ["6110", "6120"], label: "Telecomunicações" },

  // Construção
  { pattern: /\b(obra|construcao|edificacao|reforma|ampliacao)\b/i, codes: ["4120", "4399"], label: "Construção Civil" },
  { pattern: /\b(pavimentacao|asfalto|terraplenagem|drenagem)\b/i, codes: ["4211", "4213"], label: "Infraestrutura" },
  { pattern: /\b(eletrica|instalacao eletrica|quadro eletrico)\b/i, codes: ["4321"], label: "Instalações Elétricas" },
  { pattern: /\b(hidraulica|instalacao hidraulica|encanamento)\b/i, codes: ["4322"], label: "Instalações Hidráulicas" },

  // Limpeza e Facilities
  { pattern: /\b(limpeza|conservacao|asseio|higienizacao|zeladoria)\b/i, codes: ["8121", "8122"], label: "Limpeza e Conservação" },
  { pattern: /\b(vigilancia|seguranca patrimonial|monitoramento|portaria)\b/i, codes: ["8011", "8012"], label: "Vigilância e Segurança" },
  { pattern: /\b(jardinagem|paisagismo|manutencao de areas verdes)\b/i, codes: ["8130"], label: "Paisagismo" },

  // Saúde
  { pattern: /\b(medicamento|farmaceutico|remedio|insumo hospitalar)\b/i, codes: ["2121", "2123", "4644"], label: "Produtos Farmacêuticos" },
  { pattern: /\b(equipamento medico|equipamento hospitalar|material hospitalar)\b/i, codes: ["3250", "4645"], label: "Equipamentos Médicos" },

  // Alimentação
  { pattern: /\b(alimentacao|refeicao|merenda|catering|restaurante)\b/i, codes: ["5611", "5612", "5620"], label: "Alimentação" },

  // Transporte
  { pattern: /\b(transporte|frete|logistica|mudanca|remocao)\b/i, codes: ["4930", "4940", "5212"], label: "Transporte e Logística" },
  { pattern: /\b(veiculo|automovel|carro|caminhao|onibus|frota)\b/i, codes: ["4511", "4512", "7711"], label: "Veículos" },

  // Material de escritório e informática
  { pattern: /\b(material de escritorio|papelaria|expediente)\b/i, codes: ["4761", "4647"], label: "Material de Escritório" },
  { pattern: /\b(computador|notebook|impressora|equipamento de informatica|microcomputador)\b/i, codes: ["4651", "4652"], label: "Equipamentos de Informática" },

  // Combustível
  { pattern: /\b(combustivel|gasolina|diesel|etanol|abastecimento)\b/i, codes: ["4681", "4732"], label: "Combustíveis" },
];

function normalizeCnaeCode(code: string): string {
  return code.replace(/[\.\-\/\s]/g, "");
}

function getDivision(code: string): string {
  return normalizeCnaeCode(code).slice(0, 2);
}

function getGroup(code: string): string {
  return normalizeCnaeCode(code).slice(0, 4);
}

// ─── Engine principal ───────────────────────────────────────────────────────

export function inferCnaeFromText(objectText: string): string[] {
  const normalizedText = objectText
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const inferred: string[] = [];

  for (const entry of CNAE_KEYWORD_MAP) {
    if (entry.pattern.test(normalizedText)) {
      inferred.push(...entry.codes);
    }
  }

  return [...new Set(inferred)];
}

export function computeCnaeScore(
  profile: CnaeProfile,
  input: CnaeMatchInput
): CnaeMatchResult {
  const matches: CnaeMatch[] = [];
  const reasons: string[] = [];

  // Combinar CNAEs explícitos do edital + inferidos do texto
  const editalCodes = [
    ...input.editalCnaeCodes.map(normalizeCnaeCode),
    ...inferCnaeFromText(input.objectText)
  ];

  const uniqueEditalCodes = [...new Set(editalCodes)];

  if (uniqueEditalCodes.length === 0) {
    return { score: 0, tier: "NONE", matches: [], reasons: ["Nenhum CNAE identificado no edital"] };
  }

  const companyCodes = [
    normalizeCnaeCode(profile.primaryCode),
    ...profile.secondaryCodes.map(normalizeCnaeCode)
  ];

  for (const editalCode of uniqueEditalCodes) {
    for (const companyCode of companyCodes) {
      const isPrimary = companyCode === normalizeCnaeCode(profile.primaryCode);
      const baseWeight = isPrimary ? 1.0 : 0.7;

      // Match exato (código completo)
      if (companyCode.startsWith(editalCode) || editalCode.startsWith(companyCode)) {
        matches.push({
          companyCnae: companyCode,
          editalCnae: editalCode,
          matchType: "EXACT",
          weight: 1.0 * baseWeight,
          description: `Match exato: ${isPrimary ? "CNAE principal" : "CNAE secundário"} ${companyCode}`
        });
        continue;
      }

      // Match por grupo (4 primeiros dígitos)
      if (getGroup(companyCode) === getGroup(editalCode)) {
        matches.push({
          companyCnae: companyCode,
          editalCnae: editalCode,
          matchType: "GROUP",
          weight: 0.7 * baseWeight,
          description: `Mesmo grupo CNAE: ${getGroup(companyCode)}`
        });
        continue;
      }

      // Match por divisão (2 primeiros dígitos)
      if (getDivision(companyCode) === getDivision(editalCode)) {
        matches.push({
          companyCnae: companyCode,
          editalCnae: editalCode,
          matchType: "DIVISION",
          weight: 0.4 * baseWeight,
          description: `Mesma divisão CNAE: ${getDivision(companyCode)}`
        });
        continue;
      }

      // Match por afinidade
      const companyDivision = getDivision(companyCode);
      const editalDivision = getDivision(editalCode);
      const affinities = CNAE_AFFINITY_MAP[companyDivision];

      if (affinities && affinities.includes(editalDivision)) {
        matches.push({
          companyCnae: companyCode,
          editalCnae: editalCode,
          matchType: "AFFINITY",
          weight: 0.25 * baseWeight,
          description: `Afinidade setorial: divisão ${companyDivision} ↔ ${editalDivision}`
        });
      }
    }
  }

  if (matches.length === 0) {
    return { score: 0, tier: "NONE", matches: [], reasons: ["Nenhuma compatibilidade CNAE encontrada"] };
  }

  // Deduplica — pega o melhor match por par (companyCnae, editalCnae)
  const bestMatches = new Map<string, CnaeMatch>();
  for (const match of matches) {
    const key = `${match.companyCnae}-${match.editalCnae}`;
    const existing = bestMatches.get(key);
    if (!existing || match.weight > existing.weight) {
      bestMatches.set(key, match);
    }
  }

  const dedupedMatches = [...bestMatches.values()].sort((a, b) => b.weight - a.weight);

  // Calcular score (0-100)
  const topWeight = dedupedMatches[0].weight;
  const avgWeight = dedupedMatches.reduce((sum, m) => sum + m.weight, 0) / dedupedMatches.length;
  const coverageBonus = Math.min(20, dedupedMatches.length * 5);

  const score = Math.min(100, Math.round(topWeight * 60 + avgWeight * 20 + coverageBonus));

  // Gerar reasons
  const exactMatches = dedupedMatches.filter((m) => m.matchType === "EXACT");
  const groupMatches = dedupedMatches.filter((m) => m.matchType === "GROUP");

  if (exactMatches.length > 0) {
    reasons.push(`CNAE exato compatível (${exactMatches.length} match${exactMatches.length > 1 ? "es" : ""})`);
  }
  if (groupMatches.length > 0) {
    reasons.push(`Mesmo grupo CNAE (${groupMatches.length} match${groupMatches.length > 1 ? "es" : ""})`);
  }
  if (dedupedMatches.some((m) => m.matchType === "AFFINITY")) {
    reasons.push("Afinidade setorial detectada");
  }

  const tier: CnaeMatchResult["tier"] =
    score >= 70 ? "HIGH" : score >= 40 ? "MEDIUM" : score > 0 ? "LOW" : "NONE";

  return {
    score,
    tier,
    matches: dedupedMatches.slice(0, 5),
    reasons
  };
}
