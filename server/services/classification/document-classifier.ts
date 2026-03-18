import type { DocumentCategory } from "@prisma/client";

import { countSignalHits, normalizeSearchText } from "@/lib/text";
import {
  DOCUMENT_CATEGORY_RULES,
  type DocumentCategoryRule
} from "@/server/services/procurement/procurement-rules";
import type { DocumentClassificationResult } from "@/types/domain";

type RankedCategory = {
  rule: DocumentCategoryRule;
  score: number;
  fileNameHits: number;
  textHits: number;
};

type DateMention = {
  date: Date;
  context: string;
};

const VALIDITY_SENSITIVE_CATEGORIES = new Set<DocumentCategory>([
  "CERTIDAO_FEDERAL",
  "CERTIDAO_ESTADUAL",
  "CERTIDAO_MUNICIPAL",
  "FGTS",
  "CNDT"
]);

const datePattern = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
const expiryContextSignals = [
  "valida ate",
  "validade ate",
  "data de validade",
  "vencimento",
  "vence em",
  "expira em",
  "vigencia ate",
  "vigente ate"
];
const issueContextSignals = [
  "emitida em",
  "emitido em",
  "expedida em",
  "expedido em",
  "data de emissao",
  "emissao",
  "gerada em",
  "emitida",
  "expedida"
];

export function classifyDocument(input: {
  fileName: string;
  extractedText?: string | null;
}): DocumentClassificationResult {
  const normalizedFileName = normalizeSearchText(input.fileName);
  const normalizedText = normalizeSearchText(input.extractedText ?? "");
  const rankedCategories = rankCategories(normalizedFileName, normalizedText);
  const topMatch = rankedCategories[0];

  if (!topMatch || topMatch.score < 1.1) {
    return {
      category: "UNKNOWN",
      confidence: 0.3,
      notes: ["Documento não identificado com confiança suficiente."]
    };
  }

  const secondMatch = rankedCategories[1];
  const ambiguityPenalty =
    secondMatch && topMatch.score - secondMatch.score < 0.45 ? 0.12 : 0;
  const confidence = Math.min(
    0.42 + topMatch.score * 0.1 - ambiguityPenalty + (normalizedText ? 0.04 : 0),
    0.98
  );

  const { issueDate, expiryDate, dateNotes } = inferDates(
    normalizedText,
    topMatch.rule.category
  );

  const notes = [
    `Classificação heurística baseada em ${topMatch.fileNameHits} indício(s) no nome e ${topMatch.textHits} no texto.`,
    ...dateNotes
  ];

  if (ambiguityPenalty > 0 && secondMatch) {
    notes.push(
      `Há semelhança parcial com a categoria ${formatCategoryLabel(secondMatch.rule.category)}; recomenda-se conferência se o conteúdo estiver incompleto.`
    );
  }

  return {
    category: topMatch.rule.category,
    confidence,
    notes,
    issueDate,
    expiryDate
  };
}

function rankCategories(normalizedFileName: string, normalizedText: string) {
  return DOCUMENT_CATEGORY_RULES.map((rule) => {
    const fileNameHits = countSignalHits(normalizedFileName, rule.fileNameSignals);
    const textHits = countSignalHits(normalizedText, rule.textSignals);
    const score = fileNameHits * 1.2 + textHits * 1.6;

    return {
      rule,
      score,
      fileNameHits,
      textHits
    } satisfies RankedCategory;
  }).sort((left, right) => right.score - left.score);
}

function inferDates(normalizedText: string, category: DocumentCategory) {
  const mentions = extractDateMentions(normalizedText);
  const issueDate = inferIssueDate(mentions, normalizedText, category);
  const expiryDate = inferExpiryDate(mentions, normalizedText, category);
  const dateNotes: string[] = [];

  if (issueDate) {
    dateNotes.push("Data aparente de emissão identificada automaticamente.");
  }

  if (expiryDate) {
    dateNotes.push("Data aparente de validade identificada automaticamente.");
  }

  return {
    issueDate,
    expiryDate,
    dateNotes
  };
}

function extractDateMentions(normalizedText: string) {
  const mentions: DateMention[] = [];

  for (const match of normalizedText.matchAll(datePattern)) {
    const [, day, month, year] = match;
    const date = new Date(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T00:00:00.000Z`);

    if (Number.isNaN(date.getTime()) || typeof match.index !== "number") {
      continue;
    }

    mentions.push({
      date,
      context: normalizedText.slice(Math.max(0, match.index - 36), match.index + match[0].length + 36)
    });
  }

  return mentions;
}

function inferIssueDate(
  mentions: DateMention[],
  normalizedText: string,
  category: DocumentCategory
) {
  const contextualMatch = mentions.find((mention) =>
    issueContextSignals.some((signal) => mention.context.includes(signal))
  );

  if (contextualMatch) {
    return contextualMatch.date;
  }

  if (
    mentions.length === 1 &&
    (category === "FALENCIA_CONCORDATA" ||
      /emitid|expedid|emissao|gerad/.test(normalizedText))
  ) {
    return mentions[0].date;
  }

  if (mentions.length >= 2) {
    return [...mentions].sort((left, right) => left.date.getTime() - right.date.getTime())[0]
      .date;
  }

  return undefined;
}

function inferExpiryDate(
  mentions: DateMention[],
  normalizedText: string,
  category: DocumentCategory
) {
  const contextualMatch = mentions.find((mention) =>
    expiryContextSignals.some((signal) => mention.context.includes(signal))
  );

  if (contextualMatch) {
    return contextualMatch.date;
  }

  if (
    mentions.length === 1 &&
    (VALIDITY_SENSITIVE_CATEGORIES.has(category) ||
      /valid|venc|vigenc|expira/.test(normalizedText))
  ) {
    return mentions[0].date;
  }

  if (mentions.length >= 2 && VALIDITY_SENSITIVE_CATEGORIES.has(category)) {
    return [...mentions].sort((left, right) => right.date.getTime() - left.date.getTime())[0]
      .date;
  }

  return undefined;
}

function formatCategoryLabel(category: DocumentCategory) {
  return category.toLowerCase().replaceAll("_", " ");
}
