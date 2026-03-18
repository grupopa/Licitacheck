import type { RequirementCategory } from "@prisma/client";

import { countSignalHits, normalizeSearchText } from "@/lib/text";
import {
  REQUIREMENT_RULES,
  SECTION_CATEGORY_HINTS
} from "@/server/services/procurement/procurement-rules";

type ExtractedRequirementDraft = {
  category: RequirementCategory;
  title: string;
  description: string;
  sourceSection?: string;
  sourceExcerpt?: string;
  confidence: number;
};

type TextSegment = {
  original: string;
  normalized: string;
  sectionRef?: string;
  categoryHint?: RequirementCategory;
};

const REQUIREMENT_CONTEXT_SIGNALS = [
  "devera",
  "devera ser apresentado",
  "apresentar",
  "apresentacao",
  "comprovar",
  "prova de",
  "certidao",
  "declaracao",
  "atestado",
  "balanco",
  "contrato social",
  "fgts",
  "cndt",
  "cnpj"
];

const DIRECT_RULE_SIGNALS = REQUIREMENT_RULES.flatMap((rule) => rule.editalSignals);

export function extractRequirementsFromText(text: string) {
  const segments = buildTextSegments(text);
  const drafts = new Map<string, ExtractedRequirementDraft>();

  for (const segment of segments) {
    for (const rule of REQUIREMENT_RULES) {
      const aliasHits = countSignalHits(segment.normalized, rule.editalSignals);

      if (aliasHits === 0) {
        continue;
      }

      const confidence = Math.min(
        0.72 +
          aliasHits * 0.08 +
          (segment.categoryHint === rule.category ? 0.08 : 0) +
          (segment.sectionRef ? 0.03 : 0) +
          (looksLikeRequirementClause(segment.normalized) ? 0.04 : 0),
        0.97
      );

      const draft: ExtractedRequirementDraft = {
        category: rule.category,
        title: rule.title,
        description: rule.description,
        sourceSection: segment.sectionRef,
        sourceExcerpt: truncateExcerpt(segment.original),
        confidence
      };

      mergeDraft(drafts, draft);
    }
  }

  if (drafts.size === 0 && text.trim()) {
    drafts.set("OUTROS:fallback", {
      category: "OUTROS",
      title: "Item extraído com revisão manual necessária",
      description:
        "O texto do edital foi localizado, mas as heurísticas não identificaram requisitos específicos com confiança suficiente.",
      sourceExcerpt: truncateExcerpt(text.replace(/\s+/g, " ").trim()),
      confidence: 0.45
    });
  }

  return [...drafts.values()];
}

function buildTextSegments(text: string) {
  const lines = text
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const segments = new Map<string, TextSegment>();
  let currentCategoryHint: RequirementCategory | undefined;
  let currentSectionRef: string | undefined;

  for (const line of lines) {
    const normalizedLine = normalizeSearchText(line);
    const lineCategoryHint = inferCategoryFromText(normalizedLine);
    const lineSectionRef = findSectionReference(line);

    if (lineCategoryHint) {
      currentCategoryHint = lineCategoryHint;
    }

    if (lineSectionRef) {
      currentSectionRef = lineSectionRef;
    }

    for (const clause of splitLineIntoClauses(line)) {
      const normalizedClause = normalizeSearchText(clause);

      if (!normalizedClause || !hasRequirementContext(normalizedClause)) {
        continue;
      }

      segments.set(normalizedClause, {
        original: clause,
        normalized: normalizedClause,
        sectionRef: findSectionReference(clause) ?? currentSectionRef,
        categoryHint: inferCategoryFromText(normalizedClause) ?? currentCategoryHint
      });
    }
  }

  return [...segments.values()];
}

function splitLineIntoClauses(line: string) {
  return line
    .replace(/[•▪]/g, ";")
    .split(/\s*;\s*/)
    .flatMap((part) =>
      part.split(
        /(?<=\.)\s+(?=(?:\d+(?:\.\d+)+|devera|apresentar|comprovar|prova de|certidao|declaracao|atestado|balanco|contrato social|cartao cnpj|fgts|cndt))/i
      )
    )
    .map((clause) => clause.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function hasRequirementContext(normalizedClause: string) {
  return (
    countSignalHits(normalizedClause, DIRECT_RULE_SIGNALS) > 0 ||
    (REQUIREMENT_CONTEXT_SIGNALS.some((signal) => normalizedClause.includes(signal)) &&
      /certidao|declaracao|atestado|balanco|contrato|fgts|cndt|cnpj|falencia|recuperacao/.test(
        normalizedClause
      ))
  );
}

function looksLikeRequirementClause(normalizedClause: string) {
  return REQUIREMENT_CONTEXT_SIGNALS.some((signal) => normalizedClause.includes(signal));
}

function inferCategoryFromText(normalizedText: string) {
  return SECTION_CATEGORY_HINTS.find((item) =>
    item.signals.some((signal) => normalizedText.includes(signal))
  )?.category;
}

function findSectionReference(text: string) {
  const match = text.match(/\b(\d+(?:\.\d+){1,4})\b/);
  return match?.[1];
}

function truncateExcerpt(excerpt: string) {
  return excerpt.slice(0, 220).trim();
}

function mergeDraft(
  drafts: Map<string, ExtractedRequirementDraft>,
  draft: ExtractedRequirementDraft
) {
  const key = `${draft.category}:${draft.title}`;
  const existing = drafts.get(key);

  if (!existing || draft.confidence > existing.confidence) {
    drafts.set(key, draft);
  }
}
