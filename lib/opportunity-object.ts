import { stripHtmlToText } from "@/lib/text";

export type OpportunityObjectConfidence = "low" | "medium" | "high";
export type ItemDataSource = "PNCP" | "EDITAL" | "MANUAL" | "INFERIDO";

export type OpportunityMetadata = {
  modality?: string | null;
  publicBiddingLabel?: string | null;
  publicBiddingNumber?: string | null;
  publicBiddingYear?: string | null;
  categoryHint?: string | null;
};

export type NormalizedOpportunityObject = {
  raw: string;
  clean: string;
  summary: string;
  removedPrefix?: string;
  category?: string;
  subtype?: string;
  confidence: OpportunityObjectConfidence;
};

export type OpportunityItem = {
  itemNumber?: string | null;
  description: string;
  cleanDescription: string;
  quantity?: number | null;
  unit?: string | null;
  estimatedUnitValue?: number | null;
  estimatedTotalValue?: number | null;
  source: ItemDataSource;
  sourceMetadata?: unknown;
  quality: "HIGH" | "MEDIUM" | "LOW";
};

export type BusinessObjectSummary = {
  summary: string;
  category?: string;
  subtype?: string;
  keywords: string[];
  attentionPoints: string[];
  source: "PNCP" | "EDITAL" | "MANUAL" | "INFERIDO";
};

type ObjectClassification = {
  category?: string;
  subtype?: string;
};

const maxSummaryLength = 160;

export function normalizeOpportunityObject(
  input: string | null | undefined,
  metadata?: OpportunityMetadata
): NormalizedOpportunityObject {
  const raw = normalizeObjectWhitespace(input);
  const prefixResult = removeLeadingObjectPrefix(raw);
  const clean = prefixResult.clean || raw;
  const classification = classifyOpportunityObject(clean, metadata);
  const summary = buildObjectSummary(clean, classification);
  const confidence = resolveObjectConfidence({
    raw,
    clean,
    summary,
    removedPrefix: prefixResult.removedPrefix,
    classification
  });

  return {
    raw,
    clean,
    summary,
    removedPrefix: prefixResult.removedPrefix,
    category: classification.category,
    subtype: classification.subtype,
    confidence
  };
}

function normalizeObjectWhitespace(value: string | null | undefined) {
  return stripHtmlToText(value ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .replace(/^[`"'“”‘’]+|[`"'“”‘’]+$/g, "")
    .trim();
}

function removeLeadingObjectPrefix(value: string) {
  let current = value.trim();
  const removed: string[] = [];

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = stripOneLeadingPrefix(current);

    if (!next || next.clean === current) {
      break;
    }

    removed.push(next.prefix.trim());
    current = next.clean.trim();
  }

  return {
    clean: current,
    removedPrefix: removed.length > 0 ? removed.join(" ") : undefined
  };
}

function stripOneLeadingPrefix(value: string) {
  const patterns = [
    /^(?<prefix>item\s*\d{1,4}(?:\s*[./-]\s*\d{1,4})?\s*[-–—:|]\s+)(?<rest>[\p{L}].+)$/iu,
    /^(?<prefix>(?:preg[aã]o(?:\s+eletr[oô]nico|\s+presencial)?|pe|p\.e\.|concorr[eê]ncia|dispensa(?:\s+eletr[oô]nica)?|processo(?:\s+administrativo)?|chamamento|credenciamento|tomada\s+de\s+pre[cç]os)\s*(?:n[ºo°.]?|n[uú]mero|num\.?)?\s*\d{1,8}(?:[./-]\d{1,4})?\s*[-–—:|]\s+)(?<rest>[\p{L}].+)$/iu,
    /^(?<prefix>\d{1,8}(?:[./-]\d{2,4})?\s*[-–—:|]\s+)(?<rest>[\p{L}].+)$/u
  ];

  for (const pattern of patterns) {
    const match = value.match(pattern);
    const prefix = match?.groups?.prefix;
    const rest = match?.groups?.rest;

    if (!prefix || !rest || !isLikelyObjectStart(rest)) {
      continue;
    }

    return {
      prefix,
      clean: rest.replace(/^\s+/, "")
    };
  }

  return null;
}

function isLikelyObjectStart(value: string) {
  const normalized = normalizeForRules(value);

  if (!normalized) {
    return false;
  }

  if (/^\d/.test(normalized)) {
    return false;
  }

  return true;
}

function classifyOpportunityObject(
  value: string,
  metadata?: OpportunityMetadata
): ObjectClassification {
  const normalized = normalizeForRules([value, metadata?.categoryHint, metadata?.modality].filter(Boolean).join(" "));

  if (/\b(saas|software|sistema|plataforma|licen[cc]a|licenciamento|informatizada)\b/.test(normalized)) {
    if (/\b(gestao publica|municipal|prefeitura|governo)\b/.test(normalized)) {
      return {
        category: "Tecnologia da informação",
        subtype: normalized.includes("saas")
          ? "Software SaaS de gestão pública"
          : "Sistema de gestão pública"
      };
    }

    return {
      category: "Tecnologia da informação",
      subtype: normalized.includes("saas") ? "Software SaaS" : "Software e licenciamento"
    };
  }

  if (/\b(engenharia|projeto|levantamento|sondagem|percolacao|estudo tecnico)\b/.test(normalized)) {
    return {
      category: "Serviços técnicos",
      subtype: /\b(ambiental|percolacao|sondagem)\b/.test(normalized)
        ? "Consultoria ambiental e projetos técnicos"
        : "Engenharia e projetos"
    };
  }

  if (/\b(notebook|monitor|scanner|computador|informatica|equipamento de ti)\b/.test(normalized)) {
    return {
      category: "Tecnologia da informação",
      subtype: "Equipamentos de informática"
    };
  }

  if (/\b(obra|reforma|construcao|pavimentacao)\b/.test(normalized)) {
    return {
      category: "Obras e engenharia",
      subtype: "Obra ou serviço de engenharia"
    };
  }

  if (/\b(medicamento|hospital|saude|odontologico|insumo hospitalar)\b/.test(normalized)) {
    return {
      category: "Saúde",
      subtype: "Produtos ou serviços de saúde"
    };
  }

  if (/\b(merenda|alimentacao|generos alimenticios|refeicao)\b/.test(normalized)) {
    return {
      category: "Alimentação",
      subtype: "Gêneros alimentícios"
    };
  }

  if (/\b(limpeza|vigilancia|terceirizacao|mao de obra|servicos continuados)\b/.test(normalized)) {
    return {
      category: "Serviços continuados",
      subtype: "Serviços terceirizados"
    };
  }

  return {};
}

function buildObjectSummary(value: string, classification: ObjectClassification) {
  const normalized = normalizeForRules(value);

  if (
    /\b(saas|software|sistema|plataforma|informatizada)\b/.test(normalized) &&
    /\b(gestao publica|municipal|prefeitura)\b/.test(normalized)
  ) {
    const subject = normalized.includes("saas")
      ? "Software SaaS de gestão pública municipal"
      : "Sistema de gestão pública municipal";
    const features = [
      /\b(implantacao|parametrizacao)\b/.test(normalized) ? "implantação" : null,
      /\b(migracao|conversao de dados)\b/.test(normalized) ? "migração de dados" : null,
      /\btreinamento\b/.test(normalized) ? "treinamento" : null,
      /\bsuporte\b/.test(normalized) ? "suporte" : null,
      /\bmanutencao\b/.test(normalized) ? "manutenção" : null
    ].filter((item): item is string => Boolean(item));

    return limitAtWord(features.length > 0 ? `${subject}, com ${joinPtBr(features)}.` : `${subject}.`, maxSummaryLength);
  }

  if (/\b(sondagem|percolacao|estudos?)\b/.test(normalized) && /\b(projeto|levantamento)\b/.test(normalized)) {
    if (/\bambiental|percolacao\b/.test(normalized)) {
      return "Consultoria ambiental para estudos, sondagens, testes de percolação e projetos técnicos.";
    }

    if (/\bengenharia\b/.test(normalized)) {
      return "Serviços técnicos de engenharia para estudos, levantamentos e elaboração de projetos.";
    }
  }

  if (/\baquisicao\b/.test(normalized) && /\b(notebook|monitor|informatica|scanner)\b/.test(normalized)) {
    return limitAtWord(normalizeReadableSentence(stripGenericProcurementPreamble(value)), maxSummaryLength);
  }

  const generic = normalizeReadableSentence(stripGenericProcurementPreamble(value));
  const candidate = generic.length >= 24 ? generic : normalizeReadableSentence(value);
  const withCategory =
    classification.subtype && candidate.length < 36
      ? `${classification.subtype}: ${candidate}`
      : candidate;

  return limitAtWord(withCategory, maxSummaryLength);
}

function stripGenericProcurementPreamble(value: string) {
  return value
    .replace(/^\s*(?:objeto\s*[:\-–—]\s*)/i, "")
    .replace(/^\s*contrata[cç][aã]o\s+de\s+empresa\s+especializada\s+(?:para\s+)?(?:a\s+)?/i, "")
    .replace(/^\s*contrata[cç][aã]o\s+(?:de\s+empresa\s+)?(?:para\s+)?(?:a\s+)?/i, "")
    .replace(/^\s*(?:eventual\s+e\s+futura\s+|futura\s+e\s+eventual\s+|eventual\s+)?/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeReadableSentence(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();

  if (!normalized) {
    return "Objeto não informado.";
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function limitAtWord(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  const slice = normalized.slice(0, maxLength - 1);
  const lastSpace = slice.lastIndexOf(" ");

  if (lastSpace > 80) {
    return `${slice.slice(0, lastSpace).trimEnd()}...`;
  }

  return `${slice.trimEnd()}...`;
}

function joinPtBr(values: string[]) {
  if (values.length <= 1) {
    return values.join("");
  }

  if (values.length === 2) {
    return `${values[0]} e ${values[1]}`;
  }

  return `${values.slice(0, -1).join(", ")} e ${values[values.length - 1]}`;
}

function resolveObjectConfidence(input: {
  raw: string;
  clean: string;
  summary: string;
  removedPrefix?: string;
  classification: ObjectClassification;
}): OpportunityObjectConfidence {
  if (!input.clean || input.clean.length < 8) {
    return "low";
  }

  if (input.classification.category || input.removedPrefix || input.summary.length < input.clean.length) {
    return "high";
  }

  return "medium";
}

function normalizeForRules(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ç/g, "c")
    .replace(/[^a-zA-Z0-9/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// New item extraction functions
export function extractItemsFromPncp(opportunity: {
  items?: Array<{
    itemNumber?: string | null;
    description?: string | null;
    quantity?: number | null;
    unit?: string | null;
    estimatedUnitValue?: number | null;
    estimatedTotalValue?: number | null;
  }>;
}): OpportunityItem[] {
  if (!opportunity.items || opportunity.items.length === 0) {
    return [];
  }

  return opportunity.items
    .filter(item => item.description && item.description.trim().length > 0)
    .map(item => ({
      itemNumber: item.itemNumber,
      description: item.description || "",
      cleanDescription: normalizeItemDescription(item.description || ""),
      quantity: item.quantity,
      unit: item.unit,
      estimatedUnitValue: item.estimatedUnitValue,
      estimatedTotalValue: item.estimatedTotalValue,
      source: "PNCP" as ItemDataSource,
      quality: assessItemQuality(item)
    }));
}

export function normalizeItemDescription(description: string): string {
  const normalized = stripHtmlToText(description)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();

  // Remove common generic prefixes
  const cleaned = normalized
    .replace(/^\s*(?:item\s*\d{1,4}\s*[-–—:|]\s*)/i, "")
    .replace(/^\s*(?:lote\s*\d{1,4}\s*[-–—:|]\s*)/i, "")
    .replace(/^\s*(?:servico\s*[-–—:|]\s*)/i, "")
    .replace(/^\s*(?:produto\s*[-–—:|]\s*)/i, "")
    .replace(/^\s*(?:material\s*[-–—:|]\s*)/i, "")
    .replace(/^\s*objeto\s*[:\-–—]\s*/i, "")
    .trim();

  // Remove garbage tokens
  const withoutGarbage = detectGarbageObjectTokens(cleaned);

  return normalizeReadableSentence(withoutGarbage);
}

export function detectGarbageObjectTokens(text: string): string {
  if (!text) return text;

  // Remove standalone numbers that appear to be codes
  let cleaned = text.replace(/\b\d{1,3}(?:\.\d{3})*\b(?!\s*(?:reais|R\$|\$|unidade|kg|metro|litro))/g, "");

  // Remove repeated patterns that suggest formatting artifacts
  cleaned = cleaned.replace(/(?:item\s*\d{1,4}\s*[-–—:|]\s*)+/gi, "");
  cleaned = cleaned.replace(/(?:lote\s*\d{1,4}\s*[-–—:|]\s*)+/gi, "");

  // Clean up extra whitespace
  cleaned = cleaned.replace(/\s+/g, " ").trim();

  return cleaned;
}

export function generateBusinessObjectSummary(
  opportunity: {
    objectRaw?: string | null;
    objectClean?: string | null;
    items?: OpportunityItem[];
  },
  metadata?: OpportunityMetadata
): BusinessObjectSummary {
  const object = opportunity.objectClean || opportunity.objectRaw || "";
  const items = opportunity.items || [];

  const normalized = normalizeForRules([object, metadata?.categoryHint, metadata?.modality].filter(Boolean).join(" "));

  // Extract keywords from object and items
  const keywords = extractKeywords(object, items);

  // Generate attention points
  const attentionPoints = generateAttentionPoints(object, items, metadata);

  return {
    summary: buildObjectSummary(object, classifyOpportunityObject(object, metadata)),
    category: classifyOpportunityObject(object, metadata).category,
    subtype: classifyOpportunityObject(object, metadata).subtype,
    keywords,
    attentionPoints,
    source: opportunity.objectClean ? "PNCP" : "INFERIDO"
  };
}

function extractKeywords(object: string, items: OpportunityItem[]): string[] {
  const allText = [object, ...items.map(item => item.description)].join(" ").toLowerCase();
  const normalized = normalizeForRules(allText);

  const keywordPatterns = [
    /\b(computador|notebook|desktop|laptop)\b/g,
    /\b(serviço|consultoria|manutenção|instalação)\b/g,
    /\b(obra|construção|reforma|pavimentação)\b/g,
    /\b(medicamento|saúde|hospital|remédio)\b/g,
    /\b(material|equipamento|ferramenta|utensílio)\b/g,
    /\b(software|sistema|plataforma|tecnologia)\b/g,
    /\b(veículo|carro|motocicleta|transporte)\b/g,
    /\b(alimentação|merenda|comida|refeição)\b/g,
    /\b(limpeza|higiene|vigilância)\b/g,
    /\b(móvel|moveleiro|escritório)\b/g
  ];

  const keywords: string[] = [];
  keywordPatterns.forEach(pattern => {
    const matches = normalized.match(pattern);
    if (matches) {
      keywords.push(...matches.slice(0, 3)); // Limit to 3 keywords per category
    }
  });

  return [...new Set(keywords.slice(0, 8))]; // Remove duplicates and limit to 8 total
}

function generateAttentionPoints(object: string, items: OpportunityItem[], metadata?: OpportunityMetadata): string[] {
  const points: string[] = [];
  const normalized = normalizeForRules(object);

  // Check for high-risk patterns
  if (/\b(emergencial|urgente|imediata)\b/i.test(object)) {
    points.push("Licitação emergencial - verificar prazos apertados");
  }

  if (/\b(garantia|caução|seguro)\b/i.test(object)) {
    points.push("Exige garantia ou caução - verificar disponibilidade");
  }

  if (/\b(prazo\s+entrega|entrega\s+rápida)\b/i.test(object)) {
    points.push("Prazo de entrega curto - verificar estoque");
  }

  if (/\b(teste|homologação|validação)\b/i.test(object)) {
    points.push("Exige teste/homologação - verificar capacidade técnica");
  }

  if (/\b(marca\s+específica|modelo\s+específico)\b/i.test(object)) {
    points.push("Especifica marca/modelo específico - verificar compatibilidade");
  }

  // Check item-specific concerns
  const highValueItems = items.filter(item => item.estimatedUnitValue && item.estimatedUnitValue > 50000);
  if (highValueItems.length > 0) {
    points.push(`Itens de alto valor: ${highValueItems.length} item(s) acima de R$ 50.000`);
  }

  const serviceItems = items.filter(item => item.cleanDescription.toLowerCase().includes('serviço'));
  if (serviceItems.length > items.length * 0.7) {
    points.push("Licitação majoritária de serviços - verificar habilitação");
  }

  return points.slice(0, 6); // Limit to 6 attention points
}

function assessItemQuality(item: {
  description?: string | null;
  quantity?: number | null;
  unit?: string | null;
  estimatedUnitValue?: number | null;
}): "HIGH" | "MEDIUM" | "LOW" {
  if (!item.description || item.description.trim().length < 10) {
    return "LOW";
  }

  let score = 0;

  // Description quality
  if (item.description && item.description.trim().length >= 20) score += 1;
  if (item.description && !/^\d+$/.test(item.description.trim())) score += 1;

  // Quantity and unit
  if (item.quantity && item.quantity > 0) score += 1;
  if (item.unit && item.unit.trim().length > 0) score += 1;

  // Value information
  if (item.estimatedUnitValue && item.estimatedUnitValue > 0) score += 1;

  if (score >= 3) return "HIGH";
  if (score >= 2) return "MEDIUM";
  return "LOW";
}
