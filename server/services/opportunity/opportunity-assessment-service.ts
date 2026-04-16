import type {
  ExtractedRequirement,
  OpportunityCompetitionLevel,
  OpportunityExecutiveStatus
} from "@prisma/client";

import { normalizeSearchText } from "@/lib/text";
import { createOpportunityProviderRegistry } from "@/server/providers/opportunity-provider-registry";
import type {
  OpportunityItemInput,
  OpportunityProviderRegistry,
  OpportunityStructuredItem,
  PricingInsightResult
} from "@/server/providers/interfaces/opportunity-providers";
import {
  analyzeProcurementObject,
  buildOpportunitySectionAnalyses,
  type OpportunityObjectDiagnostics,
  type OpportunitySectionAnalysis
} from "@/server/services/opportunity/opportunity-document-intelligence";
import {
  buildOpportunityCoreTokens,
  buildOpportunityMarketTokens
} from "@/server/services/opportunity/opportunity-market-normalizer";

type OpportunityFinding = {
  title: string;
  description: string;
  severity: "attention" | "critical";
  suggestedAction: string;
  legalBasis: string;
};

type OpportunityItemKind = "ITEM" | "LOTE" | "GRUPO" | "TRECHO";

type OpportunityItemSnapshot = {
  itemLabel: string;
  itemKind: OpportunityItemKind;
  itemCode: string | null;
  itemDescription: string;
  source: "DOCUMENT_TEXT" | "PNCP_STRUCTURED";
  sourceReference: string | null;
  quantity: number | null;
  unit: string | null;
  confidence: number;
  notes: string[];
};

type OpportunityAssessmentResult = {
  procurementObject: string;
  procurementContext: string | null;
  objectDiagnostics: OpportunityObjectDiagnostics;
  sectionAnalyses: OpportunitySectionAnalysis[];
  competitionLevel: OpportunityCompetitionLevel;
  competitionSummary: string;
  executiveStatus: OpportunityExecutiveStatus;
  commercialScore: number;
  commercialRecommendation: string;
  pricingPositioningSummary: string;
  marketSourceSummary: string;
  estimatedTotalValueCents: number | null;
  items: OpportunityItemSnapshot[];
  pricingInsights: PricingInsightResult[];
  clarificationPoints: OpportunityFinding[];
  impugnationPoints: OpportunityFinding[];
  strategyActions: string[];
  requiredDocumentHighlights: string[];
  technicalQualificationNote: string | null;
  summary: string;
};

type ItemBlock = {
  header: string | null;
  lines: string[];
};

type QuantityData = {
  quantity: number;
  unit: string | null;
  note: string;
};

type ParsedItemHeader = {
  itemKind: OpportunityItemKind;
  itemCode: string;
  rest: string;
};

const ITEM_CONTEXT_SIGNALS = [
  "item",
  "lote",
  "grupo",
  "quantidade",
  "descricao",
  "objeto",
  "aquisicao",
  "fornecimento",
  "licenca",
  "servico",
  "registro de precos"
];

const ITEM_HEADER_PATTERN =
  /^(?<type>item|lote|grupo)\s*(?:n[.ºo]\s*)?(?<code>\d{1,4}[a-z]?)\s*[:.\-–)]?\s*(?<rest>.*)$/i;

const SECTION_BREAK_PATTERN =
  /^(?:anexo|apendice|observacao|justificativa|criterio|classificacao|habilitacao|sancoes)\b/i;

const TABLE_HEADER_PATTERN =
  /^item\s+descri(?:c|ç)(?:a|ã)o\s+quant(?:idade)?\s+unid/i;

const TABLE_SECTION_TERMINATOR_PATTERN =
  /^(?:valor total global|anexo\b|processo administrativo\b|preg[aã]o eletr[oô]nico\b|registro de pre[cç]o\b|planilha or[cç]amentaria\b|planilhas?\s+descritiva)/i;

const TABLE_ITEM_CODE_PATTERN = /^(?<code>\d{1,3})$/;

const TABLE_ITEM_PREFIX_PATTERN = /^(?<code>\d{1,3})\s+(?<description>.+)$/;

const TABLE_INLINE_ITEM_PATTERN =
  /^(?<code>\d{1,3})\s+(?<description>.+?)\s+(?<quantity>\d{1,9}(?:[.,]\d{1,2})?)\s+(?<unit>[a-zA-ZÀ-ÿ/]+(?:\s+[a-zA-ZÀ-ÿ/]+){0,2})\s+r\$\s*\d/i;

const TABLE_QUANTITY_LINE_PATTERN =
  /^(?<quantity>\d{1,9}(?:[.,]\d{1,2})?)\s+(?<unit>[a-zA-ZÀ-ÿ/]+(?:\s+[a-zA-ZÀ-ÿ/]+){0,2})\s+r\$\s*\d/i;

const TABLE_OF_CONTENTS_PATTERN = /\.{4,}\s*\d+\s*$/;

const QUANTITY_PATTERNS: RegExp[] = [
  /(?:quantidade(?:\s+estimada)?|qtd(?:e)?\.?|quant\.)\s*[:=-]?\s*(\d{1,9}(?:[.,]\d{1,2})?)\s*([a-zcaeiou/.-]{1,24})?/i,
  /(?:total|consumo)\s*(?:estimado)?\s*[:=-]?\s*(\d{1,9}(?:[.,]\d{1,2})?)\s*([a-zcaeiou/.-]{1,24})?/i,
  /(\d{1,9}(?:[.,]\d{1,2})?)\s*(unidades?|un\.?|kits?|licencas?|meses?|horas?|postos?|equipamentos?|itens?|servicos?|caixas?|resmas?|toners?|usuarios?|tablets?|notebooks?|impressoras?|metros?|metros quadrados|m2|m²|lotes?)/i
];

const ITEM_LOOKUP_STOPWORDS = new Set([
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
  "referencia",
  "atendimento",
  "avancado",
  "manutencao"
]);

const LEGAL_CLAUSE_SIGNALS = [
  "sem prejuizo",
  "penalidades",
  "cabiveis",
  "podera autorizar",
  "troca de modelo",
  "troca de marca",
  "aplicacao de multa",
  "descumprimento",
  "advertencia",
  "suspensao",
  "rescisao",
  "a contratada",
  "a contratante",
  "a administracao",
  "o orgao",
  "fica sujeita",
  "ficara sujeito",
  "sera aplicada"
];

const COMPETITION_WEIGHT: Record<OpportunityCompetitionLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  MANUAL_REVIEW: 2
};

const COMPETITION_LABELS: Record<OpportunityCompetitionLevel, string> = {
  LOW: "competitividade historicamente mais controlada",
  MEDIUM: "competitividade historicamente moderada",
  HIGH: "competitividade historicamente intensa",
  MANUAL_REVIEW: "base historica insuficiente"
};

function compactSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function truncate(text: string, size = 180) {
  return text.length > size ? `${text.slice(0, size - 3).trim()}...` : text;
}

function toNumber(value: string) {
  return Number(value.replace(/\./g, "").replace(",", "."));
}

function looksLikeSectionBreak(line: string) {
  const normalized = normalizeSearchText(line);

  if (!normalized) {
    return true;
  }

  if (SECTION_BREAK_PATTERN.test(normalized)) {
    return true;
  }

  if (/^\d+(?:\.\d+){1,3}\s+/.test(normalized)) {
    return true;
  }

  return line === line.toUpperCase() && normalized.split(" ").length <= 8;
}

function cleanObjectText(value: string) {
  return compactSpaces(value).slice(0, 360);
}

function buildCanonicalItemKey(item: {
  itemKind: OpportunityItemKind;
  itemCode: string | null;
  itemDescription: string;
}) {
  const normalizedDescription = normalizeSearchText(item.itemDescription).replace(/[^a-z0-9]+/g, "");

  if (item.itemCode) {
    return `${item.itemKind}:${item.itemCode}:${normalizedDescription}`;
  }

  return `${item.itemKind}:na:${normalizedDescription}`;
}

function splitMeaningfulLines(text: string) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function looksLikeTableOfContentsEntry(line: string) {
  return TABLE_OF_CONTENTS_PATTERN.test(compactSpaces(line));
}

function extractQuantityData(text: string): QuantityData | null {
  for (const pattern of QUANTITY_PATTERNS) {
    const match = text.match(pattern);

    if (!match?.[1]) {
      continue;
    }

    const quantity = toNumber(match[1]);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      continue;
    }

    const unit = compactSpaces(match[2] ?? "").toLowerCase() || null;
    const normalized = normalizeSearchText(match[0]);
    const note = normalized.includes("quantidade")
      ? "Quantidade localizada em clausula nominal do edital ou termo."
      : "Quantidade localizada em linha de item ou lote.";

    return {
      quantity,
      unit,
      note
    };
  }

  return null;
}

function sanitizeItemLabel(text: string) {
  return compactSpaces(
    text
      .replace(ITEM_HEADER_PATTERN, "$<rest>")
      .replace(/(?:quantidade(?:\s+estimada)?|qtd(?:e)?\.?|quant\.)\s*[:=-]?.*$/i, "")
      .replace(/(?:total|consumo)\s*(?:estimado)?\s*[:=-]?.*$/i, "")
      .replace(/\s*[-–]\s*\d{1,9}(?:[.,]\d{1,2})?\s*[a-zcaeiou/.-]{1,24}$/i, "")
  );
}

function parseItemHeader(header: string | null): ParsedItemHeader | null {
  if (!header) {
    return null;
  }

  const match = header.match(ITEM_HEADER_PATTERN);

  if (!match?.groups?.type || !match.groups.code) {
    return null;
  }

  const normalizedType = normalizeSearchText(match.groups.type);
  const itemKind: OpportunityItemKind =
    normalizedType === "lote"
      ? "LOTE"
      : normalizedType === "grupo"
        ? "GRUPO"
        : "ITEM";

  return {
    itemKind,
    itemCode: compactSpaces(match.groups.code),
    rest: compactSpaces(match.groups.rest ?? "")
  };
}

function formatItemKindLabel(itemKind: OpportunityItemKind) {
  return itemKind === "LOTE"
    ? "Lote"
    : itemKind === "GRUPO"
      ? "Grupo"
      : itemKind === "ITEM"
        ? "Item"
        : "Trecho";
}

function buildItemDisplayLabel(
  itemKind: OpportunityItemKind,
  itemCode: string | null,
  itemDescription: string
) {
  if (!itemCode || itemKind === "TRECHO") {
    return itemDescription;
  }

  return `${formatItemKindLabel(itemKind)} ${itemCode} - ${itemDescription}`;
}

function looksLikeSubitemClauseStart(text: string) {
  return /^\d{1,3}\s*(?:,|;|:|\.|-)\s*/i.test(compactSpaces(text));
}

function looksLikeLegalClauseLabel(text: string) {
  const normalized = normalizeSearchText(text);

  if (!normalized) {
    return false;
  }

  if (
    looksLikeSubitemClauseStart(normalized) &&
    /(sem prejuizo|penalidades|cabiveis|o\b|a\b|podera|devera|ficara|sera|sujeita)/i.test(
      normalized
    )
  ) {
    return true;
  }

  return LEGAL_CLAUSE_SIGNALS.some((signal) => normalized.includes(signal));
}

function looksLikeTabularPriceLine(line: string) {
  const normalized = line.replace(/\s+/g, " ").trim();
  const numericChunks = normalized.match(/\d+[.,]?\d*/g)?.length ?? 0;
  const currencyChunks = normalized.match(/r\$\s*\d/gi)?.length ?? 0;
  const alphaChunks =
    normalized.match(/[a-zA-ZÀ-ÿ]{3,}/g)?.filter((value) => value.length >= 3).length ?? 0;

  return (currencyChunks > 0 && numericChunks >= 4 && alphaChunks <= 2) || /^\d+\s+[a-z]{0,4}\s+\d+/i.test(normalized);
}

function looksLikeTabularHeader(line: string) {
  return TABLE_HEADER_PATTERN.test(normalizeSearchText(line));
}

function looksLikeTabularSectionTerminator(line: string) {
  const normalized = normalizeSearchText(line);

  if (!normalized) {
    return false;
  }

  if (/^--\s*\d+\s+of\s+\d+\s*--$/i.test(normalized)) {
    return true;
  }

  return TABLE_SECTION_TERMINATOR_PATTERN.test(normalized);
}

function normalizeDocumentUnit(value: string | null) {
  if (!value) {
    return null;
  }

  const normalized = normalizeSearchText(value);

  if (normalized.startsWith("serv")) {
    return "servico";
  }

  if (normalized.startsWith("un")) {
    return "unidade";
  }

  return normalized || null;
}

function isOperationalTimeClause(line: string) {
  const normalized = normalizeSearchText(line);

  return (
    /(suporte|atendimento|garantia|implantacao|manutencao)/i.test(normalized) &&
    /\b(\d{1,3})\s*(horas?|dias?|meses?)\b/i.test(normalized)
  );
}

function hasDescriptiveItemContent(text: string) {
  const tokens = buildOpportunityCoreTokens(text).filter(
    (token) => !ITEM_LOOKUP_STOPWORDS.has(token)
  );

  return new Set(tokens).size >= 2;
}

function normalizeHeaderLabel(header: string | null, title: string) {
  if (!header) {
    return title;
  }

  const headerInfo = header.match(ITEM_HEADER_PATTERN);

  if (!headerInfo?.groups) {
    return title;
  }

  const prefix = `${headerInfo.groups.type} ${headerInfo.groups.code}`.trim();
  const rest = compactSpaces(headerInfo.groups.rest ?? "");

  if (!rest) {
    return `${prefix} - ${title}`;
  }

  if (title.toLowerCase().includes(rest.toLowerCase())) {
    return `${prefix} - ${title}`;
  }

  return `${prefix} - ${title}`;
}

function isMeaningfulStandaloneLine(line: string) {
  const normalized = normalizeSearchText(line);

  if (normalized.length < 18) {
    return false;
  }

  if (looksLikeSectionBreak(line)) {
    return false;
  }

  if (/^(prazo|vigencia|execucao|cronograma|entrega)\b/i.test(normalized)) {
    return false;
  }

  if (looksLikeTabularPriceLine(line) || isOperationalTimeClause(line)) {
    return false;
  }

  const quantityData = extractQuantityData(line);
  const hasItemSignal = ITEM_CONTEXT_SIGNALS.some((signal) =>
    normalized.includes(normalizeSearchText(signal))
  );

  if (!quantityData) {
    return false;
  }

  if (/(atestado|certidao|cndt|fgts|balanco|habilitacao|declaracao)/i.test(normalized)) {
    return false;
  }

  return (hasItemSignal || normalized.split(" ").length >= 4) && hasDescriptiveItemContent(line);
}

function buildTabularItem(
  itemCode: string,
  rawDescription: string,
  quantity: number | null,
  unit: string | null,
  note: string
): OpportunityItemSnapshot | null {
  const itemDescription = truncate(
    compactSpaces(rawDescription.replace(/\s*[:;,-]\s*$/g, "")),
    220
  );

  if (normalizeSearchText(itemDescription).length < 12) {
    return null;
  }

  if (!hasDescriptiveItemContent(itemDescription)) {
    return null;
  }

  return {
    itemLabel: buildItemDisplayLabel("ITEM", itemCode, itemDescription),
    itemKind: "ITEM",
    itemCode,
    itemDescription,
    source: "DOCUMENT_TEXT",
    sourceReference: null,
    quantity,
    unit: normalizeDocumentUnit(unit),
    confidence: quantity ? 0.96 : 0.86,
    notes: [note]
  };
}

function parseInlineTabularItem(line: string): OpportunityItemSnapshot | null {
  const match = compactSpaces(line).match(TABLE_INLINE_ITEM_PATTERN);

  if (!match?.groups?.code || !match.groups.description || !match.groups.quantity) {
    return null;
  }

  const quantity = toNumber(match.groups.quantity);

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return null;
  }

  return buildTabularItem(
    compactSpaces(match.groups.code),
    match.groups.description,
    quantity,
    match.groups.unit ?? null,
    "Item extraido de planilha tabular do edital ou termo de referencia."
  );
}

function buildItemsFromTabularSections(text: string) {
  const lines = splitMeaningfulLines(text);
  const items: OpportunityItemSnapshot[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    if (!looksLikeTabularHeader(line)) {
      continue;
    }

    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const currentLine = lines[cursor] ?? "";

      if (!currentLine) {
        continue;
      }

      if (looksLikeTabularHeader(currentLine) || looksLikeTabularSectionTerminator(currentLine)) {
        break;
      }

      const inlineItem = parseInlineTabularItem(currentLine);

      if (inlineItem) {
        items.push(inlineItem);
        continue;
      }

      const prefixMatch = compactSpaces(currentLine).match(TABLE_ITEM_PREFIX_PATTERN);

      if (
        prefixMatch?.groups?.code &&
        prefixMatch.groups.description &&
        cursor + 1 < lines.length
      ) {
        const combinedCandidate = compactSpaces(
          `${currentLine} ${lines[cursor + 1] ?? ""}`
        );
        const combinedItem = parseInlineTabularItem(combinedCandidate);

        if (combinedItem) {
          items.push(combinedItem);
          cursor += 1;
          continue;
        }
      }

      const codeMatch = currentLine.match(TABLE_ITEM_CODE_PATTERN);

      if (!codeMatch?.groups?.code) {
        continue;
      }

      const itemCode = compactSpaces(codeMatch.groups.code);
      const descriptionLines: string[] = [];
      let quantity: number | null = null;
      let unit: string | null = null;
      let consumedUntil = cursor;

      for (let lookahead = cursor + 1; lookahead < lines.length; lookahead += 1) {
        const nextLine = lines[lookahead] ?? "";

        if (!nextLine) {
          consumedUntil = lookahead;
          continue;
        }

        if (looksLikeTabularHeader(nextLine) || looksLikeTabularSectionTerminator(nextLine)) {
          break;
        }

        if (parseInlineTabularItem(nextLine)) {
          break;
        }

        const quantityMatch = compactSpaces(nextLine).match(TABLE_QUANTITY_LINE_PATTERN);

        if (quantityMatch?.groups?.quantity) {
          const parsedQuantity = toNumber(quantityMatch.groups.quantity);

          if (Number.isFinite(parsedQuantity) && parsedQuantity > 0) {
            quantity = parsedQuantity;
            unit = quantityMatch.groups.unit ?? null;
          }

          consumedUntil = lookahead;
          break;
        }

        if (TABLE_ITEM_CODE_PATTERN.test(nextLine) && descriptionLines.length === 0) {
          break;
        }

        if (!looksLikeTableOfContentsEntry(nextLine)) {
          descriptionLines.push(nextLine);
        }
        consumedUntil = lookahead;
      }

      const item = buildTabularItem(
        itemCode,
        descriptionLines.join(" "),
        quantity,
        unit,
        quantity
          ? "Item extraido de planilha tabular com quantitativo e unidade estruturados."
          : "Item extraido de planilha tabular; quantitativo ainda depende de revisao manual."
      );

      if (item) {
        items.push(item);
      }

      cursor = Math.max(cursor, consumedUntil);
    }
  }

  const uniqueItems = new Map<string, OpportunityItemSnapshot>();

  for (const item of items) {
    const key = buildCanonicalItemKey(item);

    if (!uniqueItems.has(key)) {
      uniqueItems.set(key, item);
    }
  }

  return [...uniqueItems.values()].slice(0, 24);
}

function collectItemBlocks(text: string) {
  const lines = splitMeaningfulLines(text);

  const blocks: ItemBlock[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    if (ITEM_HEADER_PATTERN.test(line)) {
      const blockLines = [line];
      let consumedUntil = index;

      for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
        const nextLine = lines[cursor] ?? "";

        if (ITEM_HEADER_PATTERN.test(nextLine) || looksLikeSectionBreak(nextLine)) {
          break;
        }

        if (nextLine.length <= 4) {
          break;
        }

        blockLines.push(nextLine);
        consumedUntil = cursor;

        if (blockLines.length >= 4) {
          break;
        }
      }

      blocks.push({
        header: line,
        lines: blockLines
      });
      index = consumedUntil;
      continue;
    }

    if (isMeaningfulStandaloneLine(line)) {
      const blockLines = [line];
      let consumedUntil = index;

      if (index + 1 < lines.length) {
        const nextLine = lines[index + 1] ?? "";

        if (
          nextLine &&
          !ITEM_HEADER_PATTERN.test(nextLine) &&
          !looksLikeSectionBreak(nextLine) &&
          nextLine.length > 10
        ) {
          blockLines.push(nextLine);
          consumedUntil = index + 1;
        }
      }

      blocks.push({
        header: null,
        lines: blockLines
      });
      index = consumedUntil;
    }
  }

  return blocks;
}

function buildItemsFromText(text: string) {
  const tabularItems = buildItemsFromTabularSections(text);

  if (tabularItems.length > 0) {
    return tabularItems;
  }

  const blocks = collectItemBlocks(text);
  const items: OpportunityItemSnapshot[] = [];

  for (const block of blocks) {
    const combined = compactSpaces(block.lines.join(" "));
    const quantityData = extractQuantityData(combined);
    const titleSource = sanitizeItemLabel(combined);
    const headerInfo = parseItemHeader(block.header);
    const clauseProbe = headerInfo?.rest || titleSource;

    if (normalizeSearchText(titleSource).length < 12) {
      continue;
    }

    if (looksLikeTabularPriceLine(titleSource) || !hasDescriptiveItemContent(titleSource)) {
      continue;
    }

    if (looksLikeLegalClauseLabel(clauseProbe)) {
      continue;
    }

    const itemDescription = truncate(titleSource, 150);
    const itemKind = headerInfo?.itemKind ?? "TRECHO";
    const itemCode = headerInfo?.itemCode ?? null;
    const label =
      block.header && headerInfo
        ? buildItemDisplayLabel(itemKind, itemCode, itemDescription)
        : normalizeHeaderLabel(block.header, itemDescription);
    const notes = [
      block.header
        ? `${formatItemKindLabel(itemKind)} identificado por cabecalho estruturado.`
        : "Trecho de item identificado por linha operacional."
    ];

    if (quantityData) {
      notes.push(quantityData.note);
    } else {
      notes.push("Quantidade ainda depende de leitura humana no trecho atual.");
    }

    items.push({
      itemLabel: label,
      itemKind,
      itemCode,
      itemDescription,
      source: "DOCUMENT_TEXT",
      sourceReference: null,
      quantity: quantityData?.quantity ?? null,
      unit: quantityData?.unit ?? null,
      confidence: quantityData ? (block.header ? 0.9 : 0.74) : block.header ? 0.76 : 0.58,
      notes
    });
  }

  const uniqueItems = new Map<string, OpportunityItemSnapshot>();

  for (const item of items) {
    const key = buildCanonicalItemKey(item);

    if (!uniqueItems.has(key)) {
      uniqueItems.set(key, item);
    }
  }

  return [...uniqueItems.values()].slice(0, 12);
}

function mapStructuredItemsToSnapshots(items: OpportunityStructuredItem[]): OpportunityItemSnapshot[] {
  return items.map((item) => {
    const label =
      item.itemKind !== "TRECHO" && item.itemCode
        ? buildItemDisplayLabel(item.itemKind, item.itemCode, item.itemDescription)
        : item.itemDescription;

    return {
      itemLabel: label,
      itemKind: item.itemKind,
      itemCode: item.itemCode,
      itemDescription: item.itemDescription,
      source: item.source,
      sourceReference: item.sourceReference,
      quantity: item.quantity,
      unit: item.unit,
      confidence: item.confidence,
      notes: item.notes
    };
  });
}

function extractProcurementObject(text: string) {
  const normalized = text.replace(/\r/g, "");
  const lines = splitMeaningfulLines(normalized);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    if (!/^1\.1\.\s+o objeto/i.test(normalizeSearchText(line))) {
      continue;
    }

    const collected = [line.replace(/^1\.1\.\s*/i, "")];

    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const nextLine = lines[cursor] ?? "";

      if (
        /^\d+(?:\.\d+){1,3}\s+/.test(nextLine) ||
        looksLikeTableOfContentsEntry(nextLine) ||
        looksLikeTabularHeader(nextLine)
      ) {
        break;
      }

      collected.push(nextLine);

      if (nextLine.endsWith(".") || collected.length >= 5) {
        break;
      }
    }

    const candidate = cleanObjectText(collected.join(" "));

    if (!looksLikeTableOfContentsEntry(candidate) && !looksLikeTabularPriceLine(candidate)) {
      return candidate;
    }
  }

  const objectMatch = normalized.match(
    /(?:objeto|objeto da licitacao|objeto da contratacao)[:\s-]+([\s\S]{40,360}?)(?:\n{2,}|1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.)/i
  );

  if (objectMatch?.[1]) {
    const candidate = cleanObjectText(objectMatch[1]);

    if (!looksLikeTableOfContentsEntry(candidate) && !looksLikeTabularPriceLine(candidate)) {
      return candidate;
    }
  }

  const firstMeaningfulLine = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .find(
      (line) =>
        normalizeSearchText(line).length >= 30 &&
        !looksLikeTableOfContentsEntry(line) &&
        !looksLikeTabularPriceLine(line)
    );

  return firstMeaningfulLine
    ? cleanObjectText(firstMeaningfulLine)
    : "Objeto nao estruturado com confianca suficiente.";
}

function extractProcurementContext(text: string) {
  const normalized = text.replace(/\r/g, "");
  const match = normalized.match(
    /(?:execucao|vigencia|prazo de entrega|local de entrega|cronograma|implantacao)[:\s-]+([\s\S]{20,220}?)(?:\n{2,}|1\.|2\.|3\.|4\.|5\.)/i
  );

  return match?.[1] ? cleanObjectText(match[1]) : null;
}

function mapItemsForProvider(items: OpportunityItemSnapshot[]): OpportunityItemInput[] {
  return items
    .filter((item) => isEligibleForMarketLookup(item))
    .map((item) => ({
      title: item.itemDescription,
      normalizedTitle: normalizeSearchText(item.itemDescription),
      quantity: item.quantity,
      unit: item.unit,
      keywords: buildOpportunityMarketTokens(item.itemDescription)
    }));
}

function isEligibleForMarketLookup(item: OpportunityItemSnapshot) {
  const normalized = normalizeSearchText(item.itemDescription);

  if (looksLikeTabularPriceLine(item.itemDescription)) {
    return false;
  }

  if (isOperationalTimeClause(item.itemDescription) && item.confidence < 0.86) {
    return false;
  }

  if (!hasDescriptiveItemContent(item.itemDescription)) {
    return false;
  }

  if (/^(suporte|servico|prestacao)\b/i.test(normalized) && item.confidence < 0.86) {
    return false;
  }

  return true;
}

function buildClarificationPoints(
  text: string,
  items: OpportunityItemSnapshot[],
  requirements: ExtractedRequirement[]
) {
  const normalized = normalizeSearchText(text);
  const findings: OpportunityFinding[] = [];

  if (
    /(marca|fabricante|modelo|part number|referencia)/i.test(normalized) &&
    !/(equivalente|similar|ou superior)/i.test(normalized)
  ) {
    findings.push({
      title: "Especificacao com possivel fechamento de marca ou modelo",
      description:
        "O texto menciona marca, fabricante, modelo ou referencia sem sinal claro de equivalencia tecnica.",
      severity: "attention",
      suggestedAction:
        "Protocolar pedido de esclarecimento pedindo criterio objetivo de equivalencia.",
      legalBasis:
        "Avaliar competitividade, isonomia e vedacao de restricao indevida a disputa na Lei 14.133/2021."
    });
  }

  if (items.some((item) => item.quantity === null)) {
    findings.push({
      title: "Quantitativo ou unidade incompletos em parte do escopo",
      description:
        "Ao menos um item foi localizado sem quantidade ou unidade confiaveis, o que afeta composicao de preco e logistica.",
      severity: "attention",
      suggestedAction:
        "Solicitar esclarecimento do quantitativo, da unidade de medida e da memoria de calculo do consumo estimado.",
      legalBasis:
        "A clareza do objeto e do quantitativo e relevante para formulacao de proposta objetiva e comparavel."
    });
  }

  const deliveryDays = normalized.match(
    /(?:entrega|implantacao|instalacao).{0,40}?ate (\d{1,2}) dias/
  );

  if (deliveryDays && Number(deliveryDays[1]) <= 7) {
    findings.push({
      title: "Prazo operacional curto",
      description: `O edital sinaliza prazo de ate ${deliveryDays[1]} dias em trecho operacional.`,
      severity: "attention",
      suggestedAction:
        "Validar logistica, disponibilidade de estoque e eventual pedido de esclarecimento sobre cronograma e aceite.",
      legalBasis:
        "A exequibilidade do prazo impacta competitividade e risco de execucao contratual."
    });
  }

  if (/(visita tecnica obrigatoria|vistoria obrigatoria|visita obrigatoria)/i.test(normalized)) {
    findings.push({
      title: "Visita tecnica obrigatoria",
      description:
        "Ha indicio de visita ou vistoria obrigatoria, exigencia que precisa ser lida com cuidado quanto a necessidade e operacionalizacao.",
      severity: "attention",
      suggestedAction:
        "Solicitar esclarecimento sobre justificativa, agenda e possibilidade de declaracao substitutiva quando cabivel.",
      legalBasis:
        "Requisitos presenciais devem ser proporcionais ao objeto e nao podem restringir a disputa sem motivacao tecnica."
    });
  }

  if (requirements.some((item) => normalizeSearchText(item.title).includes("atestado"))) {
    findings.push({
      title: "Qualificacao tecnica exige atencao antecipada",
      description:
        "Foi identificado atestado de capacidade tecnica ou exigencia semelhante, ponto que costuma ser sensivel na estrategia de participacao.",
      severity: "attention",
      suggestedAction:
        "Conferir aderencia de atestados, quantitativos, CATs e documentos complementares antes de decidir a entrada.",
      legalBasis:
        "A compatibilidade tecnica do acervo costuma definir habilitacao e competitividade do participante."
    });
  }

  return findings;
}

function buildImpugnationPoints(text: string) {
  const normalized = normalizeSearchText(text);
  const findings: OpportunityFinding[] = [];

  if (
    /(marca|fabricante|modelo|part number|referencia)/i.test(normalized) &&
    !/(equivalente|similar|ou superior)/i.test(normalized)
  ) {
    findings.push({
      title: "Possivel restricao indevida de competitividade por marca ou modelo",
      description:
        "A redacao aparenta direcionar para marca, modelo ou referencia especifica sem abertura clara para equivalencia.",
      severity: "critical",
      suggestedAction:
        "Comparar a redacao completa e, se a restricao persistir sem motivacao tecnica suficiente, avaliar pedido de impugnacao.",
      legalBasis:
        "Lei 14.133/2021, com foco em competitividade, isonomia e especificacao tecnica sem direcionamento indevido."
    });
  }

  if (/(visita tecnica obrigatoria|vistoria obrigatoria|visita obrigatoria)/i.test(normalized)) {
    findings.push({
      title: "Obrigatoriedade de visita tecnica com potencial restritivo",
      description:
        "Quando a visita e obrigatoria sem justificativa tecnica robusta, pode haver argumento para questionamento formal.",
      severity: "critical",
      suggestedAction:
        "Avaliar o contexto do objeto e a motivacao do requisito antes de decidir por impugnacao.",
      legalBasis:
        "Requisitos presenciais devem ser necessarios, proporcionais e objetivamente motivados."
    });
  }

  const atestadoPercent = normalized.match(/atestado.{0,80}?(\d{2,3})\s?%/);

  if (atestadoPercent && Number(atestadoPercent[1]) >= 50) {
    findings.push({
      title: "Quantitativo minimo elevado para atestado tecnico",
      description: `O texto sugere exigencia de aproximadamente ${atestadoPercent[1]}% do objeto em comprovacao tecnica.`,
      severity: "critical",
      suggestedAction:
        "Comparar o quantitativo exigido com a materialidade do objeto e avaliar se cabe esclarecimento ou impugnacao.",
      legalBasis:
        "Exigencias tecnicas devem permanecer proporcionais e ligadas a necessidade real da contratacao."
    });
  }

  if (/(amostra).{0,60}(habilitacao|classificacao)/i.test(normalized)) {
    findings.push({
      title: "Amostra ligada a etapa sensivel da disputa",
      description:
        "A amostra apareceu associada a habilitacao ou classificacao, o que pode merecer revisao da fase e da objetividade do julgamento.",
      severity: "critical",
      suggestedAction:
        "Pedir esclarecimento sobre momento da amostra, criterios de avaliacao e possibilidade de subjetividade indevida.",
      legalBasis: "Criterios de julgamento e aceitacao precisam ser objetivos e previamente definidos."
    });
  }

  return findings;
}

function buildRequiredDocumentHighlights(requirements: ExtractedRequirement[]) {
  return requirements
    .filter((requirement) => requirement.isRequired)
    .map((requirement) => requirement.title)
    .slice(0, 8);
}

function buildTechnicalQualificationNote(requirements: ExtractedRequirement[]) {
  const technicalRequirements = requirements.filter(
    (requirement) =>
      requirement.category === "QUALIFICACAO_TECNICA" ||
      normalizeSearchText(requirement.title).includes("atestado")
  );

  if (technicalRequirements.length === 0) {
    return "Nao foram localizados sinais fortes de qualificacao tecnica alem da habilitacao padrao. Ainda assim, convem revisar o edital completo antes da decisao comercial.";
  }

  return `A qualificacao tecnica merece atencao: ${technicalRequirements
    .slice(0, 3)
    .map((requirement) => requirement.title)
    .join("; ")}.`;
}

function buildMarketSourceSummary(pricingInsights: PricingInsightResult[]) {
  if (pricingInsights.length === 0) {
    return "Ainda nao ha base de mercado suficiente para consolidar historico de preco ou concorrencia.";
  }

  const realPncpInsights = pricingInsights.filter((insight) => insight.source === "pncp_api");
  const fallbackInsights = pricingInsights.length - realPncpInsights.length;
  const referenceCount = realPncpInsights.reduce(
    (total, insight) => total + insight.referenceCount,
    0
  );
  const homologatedReferenceCount = realPncpInsights.reduce(
    (total, insight) => total + insight.homologatedReferenceCount,
    0
  );
  const ataReferenceCount = realPncpInsights.reduce(
    (total, insight) => total + insight.ataReferenceCount,
    0
  );
  const contractReferenceCount = realPncpInsights.reduce(
    (total, insight) => total + insight.contractReferenceCount,
    0
  );
  const familyLabels = [...new Set(realPncpInsights.map((insight) => insight.familyLabel))];

  if (realPncpInsights.length === 0) {
    return "A leitura comercial ainda depende majoritariamente de base comparativa local. Vale complementar com pesquisas reais no PNCP e referencias do mercado antes da decisao final.";
  }

  const sampleLabel =
    referenceCount > 0
      ? `${referenceCount} amostra(s) reais consolidadas`
      : "amostras reais ainda pouco densas";
  const homologationLabel =
    homologatedReferenceCount > 0
      ? `${homologatedReferenceCount} homologacao(oes) ou resultados publicados`
      : "massa homologada ainda pouco densa";
  const sourceLabel =
    ataReferenceCount > 0 && contractReferenceCount > 0
      ? `${contractReferenceCount} contratacao(oes) e ${ataReferenceCount} ata(s)`
      : ataReferenceCount > 0
        ? `${ataReferenceCount} ata(s)`
        : `${contractReferenceCount} contratacao(oes)`;
  const complementLabel =
    fallbackInsights > 0
      ? ` ${fallbackInsights} item(ns) ainda dependem de fallback local.`
      : "";

  return `A leitura de mercado ja usa referencias reais recentes do PNCP, com ${sampleLabel} em ${realPncpInsights.length} item(ns), cobrindo familias como ${familyLabels.slice(0, 3).join(", ").toLowerCase()} e comparando ${sourceLabel}. A profundidade atual inclui ${homologationLabel}.${complementLabel}`;
}

function buildPricingPositioningSummary(pricingInsights: PricingInsightResult[]) {
  const preferredInsight =
    pricingInsights
      .filter((insight) => insight.source === "pncp_api")
      .sort((left, right) => {
        if (right.referenceCount !== left.referenceCount) {
          return right.referenceCount - left.referenceCount;
        }

        return right.confidence - left.confidence;
      })[0] ?? pricingInsights[0];

  if (!preferredInsight) {
    return "Ainda nao ha faixa comparavel suficiente para posicionar preco com seguranca.";
  }

  if (
    preferredInsight.priceRangeMinCents == null &&
    preferredInsight.priceRangeMaxCents == null &&
    preferredInsight.averageUnitPriceCents == null
  ) {
    return `Ainda nao foi possivel consolidar faixa de preco confiavel para ${preferredInsight.itemTitle.toLowerCase()}.`;
  }

  const currencyLabel =
    preferredInsight.priceRangeMinCents != null &&
    preferredInsight.priceRangeMaxCents != null
      ? `entre R$ ${(preferredInsight.priceRangeMinCents / 100).toFixed(2).replace(".", ",")} e R$ ${(preferredInsight.priceRangeMaxCents / 100).toFixed(2).replace(".", ",")}`
      : `em torno de R$ ${((preferredInsight.averageUnitPriceCents ?? 0) / 100).toFixed(2).replace(".", ",")}`;
  const supplierLabel =
    preferredInsight.averagePublishedSuppliers != null
      ? `${preferredInsight.averagePublishedSuppliers.toFixed(1)} fornecedor(es) publicados por amostra`
      : "base ainda sem densidade de fornecedores publicada";
  const homologationLabel =
    preferredInsight.homologatedReferenceCount > 0
      ? `${preferredInsight.homologatedReferenceCount} homologacao(oes) ou resultado(s) publicados`
      : "sem bloco homologado consistente";

  return `A melhor ancora atual para ${preferredInsight.itemTitle.toLowerCase()} esta na familia ${preferredInsight.familyLabel.toLowerCase()}, com faixa unitaria ${currencyLabel}, ${preferredInsight.referenceCount} referencia(s), ${supplierLabel} e ${homologationLabel}. Use essa base como ancora comercial inicial e recalcule margem, frete, prazo e risco especifico do certame antes de travar a proposta.`;
}

function dedupeStringList(values: string[], maxItems = 10, maxLength = 220) {
  return [...new Set(values.map((item) => truncate(compactSpaces(item), maxLength)).filter(Boolean))].slice(
    0,
    maxItems
  );
}

function buildObjectClarificationPoint(
  objectDiagnostics: OpportunityObjectDiagnostics
): OpportunityFinding | null {
  if (objectDiagnostics.readabilityLevel !== "LOW") {
    return null;
  }

  return {
    title: "Objeto com escopo pouco delimitado para precificacao",
    description: objectDiagnostics.summary,
    severity: "attention",
    suggestedAction:
      objectDiagnostics.recommendedActions[0] ??
      "Solicitar esclarecimento para detalhar escopo, itens e quantitativos antes da proposta.",
    legalBasis:
      "O objeto precisa permitir formulacao objetiva de proposta, comparabilidade entre licitantes e leitura comercial minimamente precisa."
  };
}

function buildCommercialScore(input: {
  competitionLevel: OpportunityCompetitionLevel;
  clarificationPoints: OpportunityFinding[];
  impugnationPoints: OpportunityFinding[];
  requirements: ExtractedRequirement[];
  pricingInsights: PricingInsightResult[];
  items: OpportunityItemSnapshot[];
  objectDiagnostics: OpportunityObjectDiagnostics;
}) {
  let score = 72;

  switch (input.competitionLevel) {
    case "HIGH":
      score -= 12;
      break;
    case "MEDIUM":
      score -= 4;
      break;
    case "LOW":
      score += 6;
      break;
    case "MANUAL_REVIEW":
      score -= 6;
      break;
  }

  score -= Math.min(28, input.impugnationPoints.length * 14);
  score -= Math.min(18, input.clarificationPoints.length * 6);
  score -= Math.min(12, input.items.filter((item) => item.quantity == null).length * 5);

  const technicalRequirements = input.requirements.filter(
    (requirement) =>
      requirement.category === "QUALIFICACAO_TECNICA" ||
      normalizeSearchText(requirement.title).includes("atestado")
  );

  if (technicalRequirements.length > 0) {
    score -= Math.min(12, 4 + technicalRequirements.length * 2);
  }

  const realPncpInsights = input.pricingInsights.filter((insight) => insight.source === "pncp_api");

  if (realPncpInsights.length > 0) {
    score += 8;
  } else {
    score -= 6;
  }

  if (realPncpInsights.some((insight) => insight.referenceCount >= 3)) {
    score += 4;
  }

  if (realPncpInsights.some((insight) => insight.homologatedReferenceCount >= 2)) {
    score += 4;
  }

  if (input.pricingInsights.some((insight) => insight.averageUnitPriceCents != null)) {
    score += 2;
  }

  if (input.objectDiagnostics.readabilityLevel === "HIGH") {
    score += 4;
  } else if (input.objectDiagnostics.readabilityLevel === "LOW") {
    score -= 8;
  } else if (input.objectDiagnostics.clarityScore < 58) {
    score -= 2;
  }

  score -= Math.min(8, input.objectDiagnostics.risks.length * 2);

  return Math.max(18, Math.min(96, Math.round(score)));
}

function buildExecutiveStatus(input: {
  commercialScore: number;
  competitionLevel: OpportunityCompetitionLevel;
  clarificationPoints: OpportunityFinding[];
  impugnationPoints: OpportunityFinding[];
  pricingInsights: PricingInsightResult[];
  items: OpportunityItemSnapshot[];
  requirements: ExtractedRequirement[];
}): OpportunityExecutiveStatus {
  const realPncpInsights = input.pricingInsights.filter((insight) => insight.source === "pncp_api");
  const missingQuantities = input.items.filter((item) => item.quantity == null).length;
  const technicalBarrierCount = input.requirements.filter(
    (requirement) =>
      requirement.category === "QUALIFICACAO_TECNICA" ||
      normalizeSearchText(requirement.title).includes("atestado")
  ).length;

  if (
    input.commercialScore >= 78 &&
    input.impugnationPoints.length === 0 &&
    input.clarificationPoints.length <= 1 &&
    realPncpInsights.some((insight) => insight.referenceCount >= 2)
  ) {
    return "PRIORIZAR";
  }

  if (
    input.commercialScore < 50 ||
    input.impugnationPoints.length >= 2 ||
    (technicalBarrierCount >= 2 && missingQuantities > 0) ||
    (realPncpInsights.length === 0 && input.clarificationPoints.length >= 2)
  ) {
    return "NAO_PRIORIZAR";
  }

  return "ENTRAR_COM_CAUTELA";
}

function buildCommercialRecommendation(input: {
  executiveStatus: OpportunityExecutiveStatus;
  commercialScore: number;
  competitionLevel: OpportunityCompetitionLevel;
  clarificationPoints: OpportunityFinding[];
  impugnationPoints: OpportunityFinding[];
}) {
  const competitionCue =
    input.competitionLevel === "HIGH"
      ? "em ambiente competitivo pressionado"
      : input.competitionLevel === "MEDIUM"
        ? "com disputa moderada"
        : input.competitionLevel === "LOW"
          ? "com janela comercial relativamente mais controlada"
          : "ainda com base de mercado incompleta";

  if (input.executiveStatus === "PRIORIZAR") {
    return `Priorizar entrada ${competitionCue}. A licitacao parece comercialmente aderente, com boa base de mercado para posicionar preco e organizar habilitacao antes da sessao.`;
  }

  if (input.executiveStatus === "ENTRAR_COM_CAUTELA") {
    return `Entrar com cautela ${competitionCue}. Vale avancar se o time fechar preco, cronograma e documentacao critica cedo, sem deixar os pontos de esclarecimento crescerem.`;
  }

  if (input.impugnationPoints.length > 0 || input.clarificationPoints.length > 0) {
    return "Nao priorizar neste momento. O edital concentra pontos sensiveis de esclarecimento ou impugnacao e pode consumir energia comercial antes mesmo da proposta.";
  }

  return `Nao priorizar ${competitionCue}. A licitacao ainda carece de base de mercado ou apresenta risco operacional acima do desejavel para mobilizacao imediata.`;
}

function summarizeCompetition(insights: PricingInsightResult[]) {
  if (insights.length === 0) {
    return {
      competitionLevel: "MANUAL_REVIEW" as OpportunityCompetitionLevel,
      competitionSummary:
        "A leitura de mercado ainda nao encontrou amostras suficientes no PNCP ou na base local. Recomenda-se complementar com atas, contratacoes similares e cotacoes atuais."
    };
  }

  const weighted = insights.reduce(
    (accumulator, insight) => {
      accumulator.total += COMPETITION_WEIGHT[insight.competitionLevel];
      accumulator.referenceCount += insight.referenceCount;

      if ((insight.averagePublishedSuppliers ?? 0) > accumulator.maxPublishedSuppliers) {
        accumulator.maxPublishedSuppliers = insight.averagePublishedSuppliers ?? 0;
      }

      if (insight.source === "pncp_api") {
        accumulator.realPncpItems += 1;
      }

      accumulator.homologatedReferenceCount += insight.homologatedReferenceCount;

      return accumulator;
    },
    {
      total: 0,
      referenceCount: 0,
      maxPublishedSuppliers: 0,
      realPncpItems: 0,
      homologatedReferenceCount: 0
    }
  );

  const averageWeight = weighted.total / insights.length;
  const competitionLevel: OpportunityCompetitionLevel =
    averageWeight >= 2.6
      ? "HIGH"
      : averageWeight >= 1.6
        ? "MEDIUM"
        : averageWeight >= 1
          ? "LOW"
          : "MANUAL_REVIEW";

  const explainableFamilies = insights
    .filter((insight) => insight.competitionLevel !== "MANUAL_REVIEW")
    .slice(0, 2)
    .map((insight) => insight.familyLabel.toLowerCase());
  const sourceLabel =
    weighted.realPncpItems > 0 ? "com amostras reais recentes do PNCP" : "com base comparativa local";

  return {
    competitionLevel,
    competitionSummary:
      competitionLevel === "HIGH"
        ? `A licitacao indica ${COMPETITION_LABELS[competitionLevel]} ${sourceLabel}. As amostras mais aderentes somam ${weighted.referenceCount} referencia(s), com ${weighted.homologatedReferenceCount} bloco(s) homologado(s) ou com resultado publicado, e chegam a ${weighted.maxPublishedSuppliers.toFixed(1)} fornecedor(es) em familias como ${explainableFamilies.join(" e ")}.`
        : competitionLevel === "MEDIUM"
          ? `A licitacao indica ${COMPETITION_LABELS[competitionLevel]} ${sourceLabel}. Ha espaco para diferenciacao tecnica, mas o historico ainda mostra disputa consistente, com homologacoes e atas suficientes para pressionar preco em amostras proximas.`
          : competitionLevel === "LOW"
            ? `A licitacao indica ${COMPETITION_LABELS[competitionLevel]} ${sourceLabel}. O historico sugere nicho mais especializado ou amostra menor de fornecedores com resultado publicado.`
            : "Sem base historica suficiente para estimar a intensidade concorrencial com seguranca."
  };
}

function buildStrategyActions(input: {
  executiveStatus: OpportunityExecutiveStatus;
  competitionLevel: OpportunityCompetitionLevel;
  clarificationPoints: OpportunityFinding[];
  impugnationPoints: OpportunityFinding[];
  requirements: ExtractedRequirement[];
  pricingInsights: PricingInsightResult[];
}) {
  const actions = new Set<string>();
  const hasRealPncp = input.pricingInsights.some((insight) => insight.source === "pncp_api");

  actions.add(
    "Mapear cronograma da disputa, prazo de esclarecimento e data limite para preparar documentos e eventual questionamento com antecedencia."
  );

  if (input.executiveStatus === "PRIORIZAR") {
    actions.add(
      "Mobilizar proposta completa cedo, consolidando governanca interna, margem alvo e aprovacao comercial antes da abertura da disputa."
    );
  }

  if (input.executiveStatus === "NAO_PRIORIZAR") {
    actions.add(
      "Segurar investimento comercial pesado ate fechar os pontos criticos do edital e confirmar se a energia do time deve ficar neste certame."
    );
  }

  if (input.competitionLevel === "HIGH") {
    actions.add(
      "Travar faixa minima de margem e estrategia de lance cedo, porque o historico indica pressao concorrencial acima da media."
    );
  } else {
    actions.add(
      "Explorar diferenciacao tecnica e operacional na proposta, destacando aderencia objetiva ao termo de referencia."
    );
  }

  if (hasRealPncp) {
    actions.add(
      "Usar as referencias reais do PNCP apenas como ancora inicial e recalibrar preco com logistica, prazo e risco especificos deste edital."
    );
  }

  if (input.requirements.some((requirement) => requirement.category === "QUALIFICACAO_TECNICA")) {
    actions.add(
      "Separar atestados, CATs e comprovacoes tecnicas desde ja para confirmar elegibilidade antes de investir na proposta."
    );
  }

  if (input.clarificationPoints.length > 0) {
    actions.add(
      "Priorizar pedidos de esclarecimento sobre quantitativos, equivalencia tecnica, prazo e criterios subjetivos ainda nesta fase."
    );
  }

  if (input.impugnationPoints.length > 0) {
    actions.add(
      "Avaliar internamente, com apoio juridico ou comercial, se ha conveniencia em impugnar clausulas potencialmente restritivas antes do prazo fatal."
    );
  }

  return [...actions].slice(0, 6);
}

export class OpportunityAssessmentService {
  private providers: OpportunityProviderRegistry;

  constructor(providers: OpportunityProviderRegistry = createOpportunityProviderRegistry()) {
    this.providers = providers;
  }

  async assess(input: {
    editalText: string;
    termText: string;
    requirements: ExtractedRequirement[];
  }): Promise<OpportunityAssessmentResult> {
    const combinedText = [input.editalText, input.termText].filter(Boolean).join("\n");
    const procurementObject = extractProcurementObject(combinedText);
    const procurementContext = extractProcurementContext(combinedText);
    const pncpStructuredItems =
      await this.providers.opportunityStructuredItemsProvider.lookupStructuredItems({
        editalText: input.editalText,
        termText: input.termText,
        procurementObject
      });
    const items =
      pncpStructuredItems.length > 0
        ? mapStructuredItemsToSnapshots(pncpStructuredItems)
        : buildItemsFromText([input.termText, input.editalText].filter(Boolean).join("\n"));
    const providerItems = mapItemsForProvider(
      items.length > 0
        ? items
        : [
            {
              itemLabel: procurementObject,
              itemKind: "TRECHO",
              itemCode: null,
              itemDescription: procurementObject,
              source: "DOCUMENT_TEXT",
              sourceReference: null,
              quantity: null,
              unit: null,
              confidence: 0.4,
              notes: ["Objeto consolidado utilizado como fallback para leitura de mercado."]
            }
          ]
    );
    const marketLookupItems =
      providerItems.length > 0
        ? providerItems
        : mapItemsForProvider([
            {
              itemLabel: procurementObject,
              itemKind: "TRECHO",
              itemCode: null,
              itemDescription: procurementObject,
              source: "DOCUMENT_TEXT",
              sourceReference: null,
              quantity: null,
              unit: null,
              confidence: 0.42,
              notes: ["Objeto consolidado utilizado como fallback para leitura de mercado."]
            }
          ]);
    const objectDiagnostics = analyzeProcurementObject({
      procurementObject,
      combinedText,
      items: items.map((item) => ({
        itemLabel: item.itemLabel,
        itemDescription: item.itemDescription,
        quantity: item.quantity,
        unit: item.unit,
        confidence: item.confidence
      }))
    });
    const pricingInsights = await this.providers.opportunityIntelligenceProvider.lookupMarketData({
      procurementObject,
      items: marketLookupItems
    });
    const clarificationPoints = buildClarificationPoints(combinedText, items, input.requirements);
    const objectClarificationPoint = buildObjectClarificationPoint(objectDiagnostics);

    if (
      objectClarificationPoint &&
      !clarificationPoints.some((finding) => finding.title === objectClarificationPoint.title)
    ) {
      clarificationPoints.unshift(objectClarificationPoint);
    }

    const impugnationPoints = buildImpugnationPoints(combinedText);
    const competition = summarizeCompetition(pricingInsights);
    const requiredDocumentHighlights = buildRequiredDocumentHighlights(input.requirements);
    const technicalQualificationNote = buildTechnicalQualificationNote(input.requirements);
    const estimatedTotalValueCents = pricingInsights.reduce<number | null>((total, insight) => {
      if (insight.estimatedTotalPriceCents == null) {
        return total;
      }

      return (total ?? 0) + insight.estimatedTotalPriceCents;
    }, 0);
    const hasRealPncpSignals = pricingInsights.some((insight) => insight.source === "pncp_api");
    const commercialScore = buildCommercialScore({
      competitionLevel: competition.competitionLevel,
      clarificationPoints,
      impugnationPoints,
      requirements: input.requirements,
      pricingInsights,
      items,
      objectDiagnostics
    });
    const executiveStatus = buildExecutiveStatus({
      commercialScore,
      competitionLevel: competition.competitionLevel,
      clarificationPoints,
      impugnationPoints,
      pricingInsights,
      items,
      requirements: input.requirements
    });
    const strategyActions = buildStrategyActions({
      executiveStatus,
      competitionLevel: competition.competitionLevel,
      clarificationPoints,
      impugnationPoints,
      requirements: input.requirements,
      pricingInsights
    });
    const mergedStrategyActions = dedupeStringList([
      ...strategyActions,
      ...objectDiagnostics.recommendedActions
    ]);
    const commercialRecommendation = buildCommercialRecommendation({
      executiveStatus,
      commercialScore,
      competitionLevel: competition.competitionLevel,
      clarificationPoints,
      impugnationPoints
    });
    const pricingPositioningSummary = buildPricingPositioningSummary(pricingInsights);
    const marketSourceSummary = buildMarketSourceSummary(pricingInsights);
    const sectionAnalyses = buildOpportunitySectionAnalyses({
      combinedText,
      procurementObject,
      procurementContext,
      objectDiagnostics,
      items: items.map((item) => ({
        itemLabel: item.itemLabel,
        itemDescription: item.itemDescription,
        quantity: item.quantity,
        unit: item.unit,
        confidence: item.confidence
      })),
      requirements: input.requirements,
      clarificationPoints,
      impugnationPoints,
      competitionLevel: competition.competitionLevel,
      competitionSummary: competition.competitionSummary,
      pricingInsightsCount: pricingInsights.length
    });

    const summary = [
      `Leitura inicial do objeto: ${procurementObject}.`,
      `Legibilidade do objeto em nivel ${objectDiagnostics.readabilityLevel.toLowerCase()} (${objectDiagnostics.clarityScore}/100).`,
      `Status executivo ${executiveStatus === "PRIORIZAR" ? "priorizar" : executiveStatus === "ENTRAR_COM_CAUTELA" ? "entrar com cautela" : "nao priorizar"}.`,
      `Score comercial preliminar ${commercialScore}/100.`,
      commercialRecommendation,
      competition.competitionSummary,
      marketSourceSummary,
      pricingPositioningSummary,
      hasRealPncpSignals
        ? "A leitura comercial ja usa amostras reais recentes do PNCP para preco e concorrencia."
        : "A leitura comercial ainda depende de complementar a base historica com mais amostras reais.",
      pncpStructuredItems.length > 0
        ? `Os itens e quantitativos foram priorizados a partir da estrutura oficial do PNCP em ${pncpStructuredItems.length} item(ns).`
        : "Os itens e quantitativos atuais ainda dependem principalmente da leitura do edital e do termo enviados.",
      clarificationPoints.length > 0
        ? `${clarificationPoints.length} ponto(s) merecem pedido de esclarecimento.`
        : "Nao surgiram pontos fortes de esclarecimento alem da revisao operacional padrao.",
      impugnationPoints.length > 0
        ? `${impugnationPoints.length} ponto(s) podem merecer avaliacao de impugnacao com revisao juridica complementar.`
        : "Nao surgiram pontos criticos claros de impugnacao automatica no texto atual.",
      requiredDocumentHighlights.length > 0
        ? `A habilitacao exige, entre outros itens, ${requiredDocumentHighlights.slice(0, 4).join(", ")}.`
        : "A habilitacao ainda depende de revisao manual do texto extraido."
    ].join(" ");

    return {
      procurementObject,
      procurementContext,
      objectDiagnostics,
      sectionAnalyses,
      competitionLevel: competition.competitionLevel,
      competitionSummary: competition.competitionSummary,
      executiveStatus,
      commercialScore,
      commercialRecommendation,
      pricingPositioningSummary,
      marketSourceSummary,
      estimatedTotalValueCents:
        estimatedTotalValueCents && estimatedTotalValueCents > 0
          ? estimatedTotalValueCents
          : null,
      items,
      pricingInsights,
      clarificationPoints,
      impugnationPoints,
      strategyActions: mergedStrategyActions,
      requiredDocumentHighlights,
      technicalQualificationNote,
      summary
    };
  }
}

export const opportunityAssessmentService = new OpportunityAssessmentService();
export type { OpportunityAssessmentResult, OpportunityFinding, OpportunityItemSnapshot };
