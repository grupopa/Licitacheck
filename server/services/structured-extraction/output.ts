import { createHash } from "crypto";

import { normalizeSearchText } from "@/lib/text";
import type {
  ParsedItem,
  ParsedRequirement,
  TextDocumentStructure
} from "@/server/services/parser/types";
import { segmentSemanticBlocks } from "@/server/services/structured-extraction/segmenter";
import type {
  BusinessAlert,
  StructuredExtractionResult,
  StructuredField,
  StructuredFieldKey
} from "@/server/services/structured-extraction/types";

export type ExtractionDocumentContext = {
  filename?: string;
  sha256?: string;
  isEncrypted?: boolean;
  extractionMode?: string;
  sourcePortal?: string | null;
};

type OutputField = {
  value: unknown;
  page: number | null;
  snippet: string;
  score: number;
  method: string;
  confidence: number;
  warnings: string[];
};

function short(value: string, max = 420) {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function methodForField(field: StructuredField, key: StructuredFieldKey) {
  return field.evidence?.method ?? field.evidence?.label ?? `structured:${key}`;
}

function outputField(
  fields: StructuredExtractionResult["fields"],
  key: StructuredFieldKey,
  warnings: string[] = []
): OutputField {
  const field = fields[key];

  return {
    value: field.value || null,
    page: field.page,
    snippet: short(field.sourceText),
    score: field.score ?? 0,
    method: methodForField(field, key),
    confidence: field.confidence,
    warnings
  };
}

function classifyRequirements(requirements: {
  fiscal: ParsedRequirement[];
  technical: ParsedRequirement[];
  economic: ParsedRequirement[];
  legal: ParsedRequirement[];
  other: ParsedRequirement[];
}) {
  const all = Object.values(requirements).flat();
  const restrictivePatterns = [
    "crea",
    "crq",
    "anvisa",
    "mapa",
    "inmetro",
    "iso",
    "fabricante",
    "parceria",
    "alvara sanitario",
    "licenca sanitaria",
    "atestado",
    "balanco",
    "indices",
    "visita tecnica"
  ];

  return {
    juridica: requirements.legal,
    fiscal: requirements.fiscal,
    trabalhista: all.filter((item) => /cndt|trabalhista/i.test(normalizeSearchText(item.description))),
    economicoFinanceira: requirements.economic,
    qualificacaoTecnica: requirements.technical,
    additionalRestrictiveRequirements: all.filter((item) => {
      const normalized = normalizeSearchText(item.description);
      return restrictivePatterns.some((pattern) => normalized.includes(pattern));
    })
  };
}

function buildSections(structure: TextDocumentStructure) {
  if (structure.intelligence?.sections?.length) {
    return structure.intelligence.sections.map((section) => ({
      title: section.title,
      startPage: section.startPage,
      endPage: section.endPage ?? section.startPage,
      content: short(section.textPreview, 5000)
    }));
  }

  const blocks = segmentSemanticBlocks(structure);
  const sectionHeadings = [
    "objeto",
    "do objeto",
    "termo de referencia",
    "habilitacao",
    "qualificacao tecnica",
    "prazo",
    "entrega",
    "sessao publica",
    "recebimento das propostas",
    "julgamento",
    "impugnacao",
    "esclarecimentos"
  ];
  const sections: Array<{
    title: string;
    startPage: number;
    endPage: number;
    content: string;
  }> = [];
  let current: (typeof sections)[number] | null = null;

  for (const block of blocks) {
    const heading = normalizeSearchText(block.heading ?? block.rawText);
    const isSectionHeading = sectionHeadings.some((candidate) => heading.includes(candidate));

    if (isSectionHeading && block.rawText.length <= 180) {
      if (current) {
        sections.push(current);
      }
      current = {
        title: block.rawText,
        startPage: block.page,
        endPage: block.page,
        content: ""
      };
      continue;
    }

    if (current) {
      current.endPage = block.page;
      current.content = short(`${current.content}\n${block.rawText}`, 5000);
    }
  }

  if (current) {
    sections.push(current);
  }

  return sections;
}

function riskFlagFromAlert(alert: BusinessAlert) {
  const normalized = normalizeSearchText(`${alert.title} ${alert.message}`);

  if (/sessao|data/.test(normalized)) return "ambiguous_dates";
  if (/tecnica|crea|atestado|licenca|alvara/.test(normalized)) return "hidden_restrictive_requirement";
  if (/prazo/.test(normalized)) return "impossible_deadline";
  return "low_confidence_extraction";
}

function buildRiskFlags(input: {
  structured: StructuredExtractionResult;
  structure: TextDocumentStructure;
  isEncrypted: boolean;
  ocrPagesCount: number;
}) {
  const flags = new Set<string>();

  if (!input.structured.fields.sessao_inicio.value) {
    flags.add("session_date_missing");
  }

  if (input.structured.diagnostics.fieldConflicts.sessao_inicio?.length) {
    flags.add("ambiguous_dates");
  }

  if (input.isEncrypted) {
    flags.add("protected_pdf");
  }

  if (input.ocrPagesCount / Math.max(1, input.structure.pages.length) >= 0.4) {
    flags.add("OCR_heavy_document");
  }

  if (input.structured.confidence < 0.55) {
    flags.add("low_confidence_extraction");
  }

  for (const field of input.structured.diagnostics.missingFields) {
    if (["objeto", "orgao", "numero_compra", "sessao_inicio"].includes(field)) {
      flags.add("missing_critical_field");
    }
  }

  for (const alert of input.structured.diagnostics.alerts) {
    flags.add(riskFlagFromAlert(alert));
  }

  const fullText = normalizeSearchText(input.structure.normalizedText);
  if (/\b(marca exclusiva|fabricante exclusivo|similar nao sera aceito|carta do fabricante)\b/.test(fullText)) {
    flags.add("brand_lock_signal");
  }

  return [...flags];
}

export function buildStructuredExtractionOutput(input: {
  documentId: string;
  structure: TextDocumentStructure;
  structured: StructuredExtractionResult;
  items: ParsedItem[];
  requirements: {
    fiscal: ParsedRequirement[];
    technical: ParsedRequirement[];
    economic: ParsedRequirement[];
    legal: ParsedRequirement[];
    other: ParsedRequirement[];
  };
  context?: ExtractionDocumentContext;
  pageDiagnostics?: unknown[];
  ocrPagesCount?: number;
}) {
  const fields = input.structured.fields;
  const isEncrypted = Boolean(input.context?.isEncrypted);
  const ocrPagesCount = input.ocrPagesCount ?? 0;
  const sections = buildSections(input.structure);
  const intelligence = input.structure.intelligence;
  const riskFlags = buildRiskFlags({
    structured: input.structured,
    structure: input.structure,
    isEncrypted,
    ocrPagesCount
  });

  return {
    document: {
      id: input.documentId,
      filename: input.context?.filename ?? "",
      sha256:
        input.context?.sha256 ??
        createHash("sha256").update(input.structure.normalizedText).digest("hex"),
      pageCount: input.structure.pages.length,
      isEncrypted,
      extractionMode: input.context?.extractionMode ?? input.structure.provider,
      sourcePortal: input.context?.sourcePortal ?? null
    },
    quality: {
      nativePages: input.structure.pages.length - ocrPagesCount,
      ocrPages: ocrPagesCount,
      failedPages: Array.isArray(input.pageDiagnostics)
        ? input.pageDiagnostics.filter((page) =>
            Boolean(page && typeof page === "object" && (page as { extractionStatus?: unknown }).extractionStatus === "failed")
          ).length
        : 0,
      overallConfidence: input.structured.confidence,
      documentIntelligenceScore: intelligence?.quality.score ?? null,
      documentIntelligenceLevel: intelligence?.quality.level ?? null,
      warnings: [
        ...input.structured.diagnostics.warnings,
        ...(intelligence?.quality.warnings ?? [])
      ]
    },
    identification: {
      orgao: outputField(fields, "orgao"),
      modalidade: outputField(fields, "tipo_procedimento"),
      numeroEdital: outputField(fields, "numero_compra"),
      processoAdministrativo: outputField(fields, "numero_processo"),
      uasg: outputField(fields, "uasg"),
      sourcePortal: input.context?.sourcePortal ?? outputField(fields, "plataforma"),
      objetoResumido: outputField(fields, "objeto"),
      objetoDetalhado: outputField(fields, "objeto")
    },
    dates: {
      publication: outputField(fields, "data_publicacao"),
      proposal_start: outputField(fields, "propostas_inicio"),
      proposal_end: outputField(fields, "propostas_fim"),
      public_session: outputField(fields, "sessao_inicio"),
      dispute: outputField(fields, "lances_inicio"),
      opening: outputField(fields, "abertura_inicio"),
      clarification_deadline: outputField(fields, "esclarecimentos_prazo"),
      impugnation_deadline: outputField(fields, "impugnacao_prazo"),
      candidates: input.structured.diagnostics.candidateDates,
      documentIntelligence: intelligence?.dates ?? null
    },
    delivery: {
      prazoEntrega: outputField(fields, "prazo_execucao"),
      localEntrega: outputField(fields, "local_execucao"),
      executionLocation: outputField(fields, "local_execucao"),
      acceptanceConditions: outputField(fields, "observacoes_relevantes"),
      installationRequirement: outputField(fields, "observacoes_relevantes"),
      warrantyRequirement: outputField(fields, "observacoes_relevantes"),
      technicalVisitRequirement: outputField(fields, "habilitacao_resumo")
    },
    submission: {
      method: outputField(fields, "submission_method"),
      url: outputField(fields, "submission_url"),
      email: outputField(fields, "submission_email")
    },
    habilitation: classifyRequirements(input.requirements),
    items: input.items,
    itemsPreview: intelligence?.itemsPreview ?? null,
    riskFlags,
    sections,
    documentIntelligence: intelligence
      ? {
          quality: intelligence.quality,
          dates: intelligence.dates,
          sections: intelligence.sections,
          itemsPreview: intelligence.itemsPreview,
          removedRepeatedLinesCount: intelligence.removedRepeatedLines.length
        }
      : null,
    pages: input.pageDiagnostics ?? input.structure.pages.map((page) => ({
      pageNumber: page.pageNumber,
      nativeTextLength: page.text.length,
      normalizedTextLength: page.text.length,
      hasMeaningfulText: page.text.trim().length > 0,
      likelyScanned: false,
      usedOCR: false,
      extractionStatus: "native",
      warnings: []
    }))
  };
}

export function buildStructuredMarkdownReport(output: ReturnType<typeof buildStructuredExtractionOutput>) {
  const fieldValue = (field: OutputField | null) =>
    field?.value ? String(field.value) : "Não localizado com segurança";
  const ocrPages = output.pages
    .filter((page) => Boolean((page as { usedOCR?: unknown }).usedOCR))
    .map((page) => (page as { pageNumber?: unknown }).pageNumber)
    .filter(Boolean)
    .join(", ");

  return [
    "# Resumo executivo",
    `Órgão: ${fieldValue(output.identification.orgao as OutputField)}`,
    `Objeto: ${fieldValue(output.identification.objetoResumido as OutputField)}`,
    `Confiança geral: ${Math.round(output.quality.overallConfidence * 100)}%`,
    "",
    "## Datas críticas",
    `Início de propostas: ${fieldValue(output.dates.proposal_start)}`,
    `Fim de propostas: ${fieldValue(output.dates.proposal_end)}`,
    `Sessão pública: ${fieldValue(output.dates.public_session)}`,
    `Disputa: ${fieldValue(output.dates.dispute)}`,
    "",
    "## Objeto",
    fieldValue(output.identification.objetoDetalhado as OutputField),
    "",
    "## Entrega/execução",
    `Prazo: ${fieldValue(output.delivery.prazoEntrega)}`,
    `Local: ${fieldValue(output.delivery.localEntrega)}`,
    "",
    "## Habilitação",
    `Jurídica: ${output.habilitation.juridica.length}`,
    `Fiscal: ${output.habilitation.fiscal.length}`,
    `Trabalhista: ${output.habilitation.trabalhista.length}`,
    `Econômico-financeira: ${output.habilitation.economicoFinanceira.length}`,
    `Qualificação técnica: ${output.habilitation.qualificacaoTecnica.length}`,
    "",
    "## Exigências adicionais",
    ...output.habilitation.additionalRestrictiveRequirements
      .slice(0, 8)
      .map((requirement) => `- p.${requirement.sourcePage ?? "?"}: ${requirement.title}`),
    "",
    "## Riscos / alertas",
    ...(output.riskFlags.length > 0 ? output.riskFlags.map((flag) => `- ${flag}`) : ["- Nenhum alerta crítico determinístico."]),
    "",
    "## Observações de extração",
    `Páginas: ${output.document.pageCount}`,
    `Páginas com OCR: ${ocrPages || "nenhuma"}`,
    `Avisos: ${output.quality.warnings.join("; ") || "nenhum"}`
  ].join("\n");
}
