import { logger } from "@/server/logging/logger";
import { extractCoreFieldCandidates } from "@/server/services/parser/extract-core-fields";
import { extractItems } from "@/server/services/parser/extract-items";
import { extractRequirements } from "@/server/services/parser/extract-requirements";
import { reconcileFieldCandidates } from "@/server/services/parser/reconcile";
import type {
  ParsedDocument,
  ParsedFieldKey,
  TextDocumentStructure
} from "@/server/services/parser/types";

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
}): ParsedDocument {
  const candidates = extractCoreFieldCandidates(input.structure);
  const reconciled = reconcileFieldCandidates({
    candidates,
    requiredFields: CORE_FIELDS
  });
  const items = extractItems(input.structure);
  const requirements = extractRequirements(input.structure);
  const warnings: string[] = [...input.structure.quality.warnings];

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
    candidateCount: candidates.length,
    ambiguityCount: reconciled.ambiguities.length,
    itemCount: items.length
  });

  return {
    documentId: input.documentId,
    provider: input.structure.provider,
    providerRequestId: input.structure.providerRequestId,
    parsedAt: (input.parsedAt ?? new Date()).toISOString(),
    documentStructureVersion: "2026-04-20.normal-pdf-ranking.v3",
    textQuality: input.structure.quality.textQuality,
    requiresOcr: input.structure.quality.requiresOcr,
    fields: reconciled.fields,
    items,
    requirements,
    warnings,
    ambiguities: reconciled.ambiguities,
    audit: reconciled.audit,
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
