import { logger } from "@/server/infra/logging/logger";
import { buildBusinessIntelligence } from "@/server/services/business-intelligence/commercial-decision-engine";
import type {
  TenderDecisionFeedback,
  TenderHistoryEntry,
  UserCommercialProfile
} from "@/server/services/business-intelligence/types";
import { extractItems } from "@/server/services/parser/extract-items";
import { extractRequirements } from "@/server/services/parser/extract-requirements";
import type {
  ParsedDocument,
  ParsedFieldKey,
  TextDocumentStructure
} from "@/server/services/parser/types";
import { extractStructuredEdital } from "@/server/services/structured-extraction/extractor";
import { adaptStructuredExtractionToLegacyFields } from "@/server/services/structured-extraction/legacy-adapter";
import {
  buildStructuredExtractionOutput,
  buildStructuredMarkdownReport,
  type ExtractionDocumentContext
} from "@/server/services/structured-extraction/output";
import type { StructuredMetadataHints } from "@/server/services/structured-extraction/types";

const parserLogger = logger.child({
  scope: "document-parser"
});

const CORE_FIELDS: ParsedFieldKey[] = [
  "organ",
  "notice_number",
  "process_number",
  "modality",
  "main_object",
  "proposal_start",
  "session_datetime",
  "proposal_deadline",
  "estimated_total_value",
  "judgment_criteria",
  "dispute_mode",
  "platform",
  "exclusive_me_epp",
  "divided_items"
];

const OPTIONAL_FIELDS = new Set<ParsedFieldKey>([
  "proposal_start",
  "dispute_mode",
  "platform",
  "exclusive_me_epp",
  "divided_items"
]);
const REQUIRED_FIELDS = CORE_FIELDS.filter((field) => !OPTIONAL_FIELDS.has(field));

export function parseDocumentStructure(input: {
  documentId: string;
  structure: TextDocumentStructure;
  parsedAt?: Date;
  documentContext?: ExtractionDocumentContext;
  pageDiagnostics?: unknown[];
  ocrPagesCount?: number;
  userProfile?: UserCommercialProfile | null;
  history?: TenderHistoryEntry[] | null;
  feedbackHistory?: TenderDecisionFeedback[] | null;
  metadataHints?: StructuredMetadataHints | null;
}): ParsedDocument {
  const structured = extractStructuredEdital({
    documentId: input.documentId,
    structure: input.structure,
    metadataHints: input.metadataHints ?? null
  });
  const reconciled = adaptStructuredExtractionToLegacyFields({
    structured,
    keys: CORE_FIELDS
  });
  const items = extractItems(input.structure);
  const requirements = extractRequirements(input.structure);
  const extractionJson = buildStructuredExtractionOutput({
    documentId: input.documentId,
    structure: input.structure,
    structured,
    items,
    requirements,
    context: input.documentContext,
    pageDiagnostics: input.pageDiagnostics,
    ocrPagesCount: input.ocrPagesCount
  });
  const markdownReport = buildStructuredMarkdownReport(extractionJson);
  const businessIntelligence = buildBusinessIntelligence({
    structured,
    requirements,
    userProfile: input.userProfile,
    history: input.history,
    feedbackHistory: input.feedbackHistory
  });
  const warnings: string[] = [
    ...structured.diagnostics.warnings,
    ...structured.diagnostics.conflicts
  ];

  for (const field of REQUIRED_FIELDS) {
    const parsedField = reconciled.fields[field];

    if (!parsedField || parsedField.status === "missing") {
      warnings.push(`Campo ${field} nao foi encontrado deterministicamente.`);
    } else if (parsedField.status === "ambiguous") {
      warnings.push(`Campo ${field} possui candidatos ambiguos e exige revisao.`);
    }
  }

  parserLogger.info("Parsed document structure frozen.", {
    documentId: input.documentId,
    provider: input.structure.provider,
    candidateCount: structured.diagnostics.evidenceLog.reduce(
      (total, item) => total + item.candidates.length,
      0
    ),
    ambiguityCount: reconciled.ambiguities.length,
    itemCount: items.length,
    structuredStatus: structured.extractionStatus
  });

  return {
    documentId: input.documentId,
    provider: input.structure.provider,
    providerRequestId: input.structure.providerRequestId,
    parsedAt: (input.parsedAt ?? new Date()).toISOString(),
    documentStructureVersion: "2026-04-21.structured-rag.v1",
    textQuality: input.structure.quality.textQuality,
    requiresOcr: input.structure.quality.requiresOcr,
    fields: reconciled.fields,
    items,
    requirements,
    warnings,
    ambiguities: reconciled.ambiguities,
    audit: reconciled.audit,
    structuredExtraction: structured,
    extractionJson,
    markdownReport,
    uiSummary: structured.uiSummary,
    businessIntelligence,
    commercialUiSummary: businessIntelligence.uiSummary,
    structure: input.structure
  };
}

export type {
  ExtractedFieldCandidate,
  ParsedDocument,
  ParsedField,
  ParsedItem,
  ParsedRequirement
} from "@/server/services/parser/types";
