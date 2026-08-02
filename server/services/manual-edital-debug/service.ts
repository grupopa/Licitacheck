import { createHash, randomUUID } from "crypto";

import type { Prisma } from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import { prisma } from "@/server/infra/database/db";
import { AppError, isAppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { runDecisionLlm } from "@/server/services/analysis/run-decision-llm";
import { parseDocumentStructure } from "@/server/services/parser/parse-document";
import type { ParsedDocument, ParsedRequirement } from "@/server/services/parser/types";
import { extractPdfTextPipeline } from "@/server/services/pdf-text";
import { persistRawText } from "@/server/services/pdf-text/persistence";
import { fileStorage } from "@/server/services/storage/file-storage";

import {
  buildDecisionTrace,
  buildFieldEvidence,
  detectDebugMismatches
} from "./inspection";
import type { DebugStage, ManualDebugMode, ManualEditalDebugResult } from "./types";

const debugLogger = logger.child({ scope: "manual-edital-debug" });

function nowIso() {
  return new Date().toISOString();
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function timed<T>(
  timings: Record<string, number>,
  stages: ManualEditalDebugResult["pipelineStages"],
  key: keyof ManualEditalDebugResult["pipelineStages"],
  fn: () => Promise<T>
) {
  const started = Date.now();
  stages[key] = {
    status: "pending",
    startedAt: nowIso()
  };
  debugLogger.info("Manual edital debug stage started.", { stage: key });

  try {
    const result = await fn();
    const durationMs = Date.now() - started;
    timings[String(key)] = durationMs;
    stages[key] = {
      ...stages[key],
      status: "success",
      completedAt: nowIso(),
      durationMs
    };
    debugLogger.info("Manual edital debug stage completed.", { stage: key, durationMs });
    return result;
  } catch (error) {
    const durationMs = Date.now() - started;
    timings[String(key)] = durationMs;
    stages[key] = {
      ...stages[key],
      status: "failed",
      completedAt: nowIso(),
      durationMs,
      error: errorMessage(error)
    };
    debugLogger.warn("Manual edital debug stage failed.", { stage: key, durationMs, error });
    throw error;
  }
}

function emptyStages(): ManualEditalDebugResult["pipelineStages"] {
  return {
    ingestion: { status: "pending" },
    nativeExtraction: { status: "pending" },
    ocr: { status: "pending" },
    normalization: { status: "pending" },
    segmentation: { status: "pending" },
    fieldExtraction: { status: "pending" },
    structuredOutput: { status: "pending" },
    analysisInput: { status: "pending" },
    analysisOutput: { status: "pending" },
    decision: { status: "pending" },
    persistence: { status: "pending" },
    uiPayload: { status: "pending" }
  };
}

function flattenRequirements(requirements: ParsedDocument["requirements"]) {
  return Object.entries(requirements).flatMap(([category, items]) =>
    items.map((item) => ({
      id: `debug-${randomUUID()}`,
      analysisId: "manual-debug",
      category,
      title: item.title,
      description: item.description,
      sourceSection: item.matchedLabel,
      sourceExcerpt: item.sourceTextSnippet,
      isRequired: true,
      confidence: item.confidence,
      manualEdited: false,
      status: "DETECTED",
      createdAt: new Date(),
      updatedAt: new Date()
    }))
  );
}

function readField(parsed: ParsedDocument, field: keyof ParsedDocument["fields"]) {
  const value = parsed.fields[field];
  return value?.status === "extracted" ? value.displayValue : null;
}

function readSessionDate(parsed: ParsedDocument) {
  const raw = readField(parsed, "session_datetime");
  if (typeof raw === "string") {
    const date = new Date(raw.replace(" ", "T"));
    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }
  return new Date();
}

function mapUiPayload(input: {
  parsed: ParsedDocument;
  decisionOutput: unknown;
  structuredOutput: unknown;
}) {
  const decision = input.decisionOutput as Record<string, unknown>;
  const finalDecision = {
    decision: decision.executiveStatus ?? "ANALISAR",
    summary: decision.summary ?? decision.commercialRecommendation ?? "Sem resumo de decisão.",
    basicInfo: {
      objeto: decision.procurementObject ?? readField(input.parsed, "main_object"),
      orgao: readField(input.parsed, "organ"),
      dataSessao: readField(input.parsed, "session_datetime"),
      valorEstimado: readField(input.parsed, "estimated_total_value")
    },
    sourceVersion: "manual-debug"
  };

  return {
    analysisPagePayload: {
      finalDecision,
      extractedFields: input.parsed.fields,
      structuredExtraction: input.structuredOutput,
      items: input.parsed.items,
      requirements: input.parsed.requirements
    },
    renderedValues: {
      main_object: finalDecision.basicInfo.objeto,
      organ: finalDecision.basicInfo.orgao,
      session_datetime: finalDecision.basicInfo.dataSessao,
      estimated_total_value: finalDecision.basicInfo.valorEstimado,
      modality: readField(input.parsed, "modality"),
      notice_number: readField(input.parsed, "notice_number"),
      proposal_deadline: readField(input.parsed, "proposal_deadline"),
      platform: readField(input.parsed, "platform"),
      dispute_mode: readField(input.parsed, "dispute_mode"),
      exclusive_me_epp: readField(input.parsed, "exclusive_me_epp")
    },
    mappingTrace: [
      {
        uiField: "finalDecision.basicInfo.objeto",
        origin: "decisionOutput.procurementObject -> parsed.fields.main_object"
      },
      {
        uiField: "finalDecision.basicInfo.dataSessao",
        origin: "parsed.fields.session_datetime"
      },
      {
        uiField: "analysisPagePayload.structuredExtraction",
        origin: "parsedDocument.extractionJson"
      }
    ]
  };
}

function persistedFieldMap(parsed: ParsedDocument, persisted: boolean) {
  if (!persisted) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(parsed.fields).map(([field, value]) => [
      field,
      value?.status === "extracted" ? value.displayValue : null
    ])
  );
}

function requirementCategory(category: string) {
  if (category === "technical") return "QUALIFICACAO_TECNICA";
  if (category === "economic") return "QUALIFICACAO_ECONOMICO_FINANCEIRA";
  if (category === "fiscal") return "REGULARIDADE_FISCAL_TRABALHISTA";
  if (category === "legal") return "HABILITACAO_JURIDICA";
  return "OUTROS";
}

async function persistDebugRun(input: {
  adminUserId: string;
  filename: string;
  title: string | null;
  buffer: Buffer;
  sha256: string;
  extraction: Awaited<ReturnType<typeof extractPdfTextPipeline>>;
  parsed: ParsedDocument;
  decisionOutput: unknown;
}) {
  const agency = String(readField(input.parsed, "organ") ?? "DEBUG MANUAL");
  const editalNumber = String(readField(input.parsed, "notice_number") ?? "manual-debug");
  const caseName = input.title || `Debug manual - ${input.filename}`;
  const analysis = await prisma.analysis.create({
    data: {
      userId: input.adminUserId,
      kind: "OPPORTUNITY_SCOUT",
      caseName,
      agency,
      editalNumber,
      sessionDate: readSessionDate(input.parsed),
      status: "PENDING_REVIEW",
      overallRisk: "MEDIUM",
      notes: `Manual Edital Debug sha256=${input.sha256}`
    }
  });
  const savedFile = await fileStorage.save({
    analysisId: analysis.id,
    originalName: input.filename,
    buffer: input.buffer
  });
  const uploadedDocument = await prisma.uploadedDocument.create({
    data: {
      analysisId: analysis.id,
      originalName: input.filename,
      storagePath: savedFile.storagePath,
      mimeType: "application/pdf",
      bucket: "EDITAL",
      category: "EDITAL",
      extractionStatus: "EXTRACTED",
      classificationConfidence: 1,
      extractedText: input.extraction.structure.normalizedText,
      unreadable: input.extraction.structure.quality.requiresOcr,
      fileSizeBytes: input.buffer.byteLength,
      notes: "Criado pelo Manual Edital Debug."
    }
  });
  await prisma.editalFile.create({
    data: {
      analysisId: analysis.id,
      uploadedDocumentId: uploadedDocument.id,
      originalName: input.filename,
      storagePath: savedFile.storagePath,
      mimeType: "application/pdf",
      fileSizeBytes: input.buffer.byteLength
    }
  });
  const rawExtraction = await persistRawText({
    analysisId: analysis.id,
    documentId: uploadedDocument.id,
    extraction: input.extraction
  });
  const parsedDocument = await prisma.editalParsedDocument.create({
    data: {
      analysisId: analysis.id,
      uploadedDocumentId: uploadedDocument.id,
      rawExtractionId: rawExtraction.id,
      version: 1,
      provider: input.parsed.provider,
      providerRequestId: input.parsed.providerRequestId,
      documentStructureJson: toPrismaJsonValue(input.parsed.structure) as Prisma.InputJsonValue,
      parsedDocumentJson: toPrismaJsonValue(input.parsed) as Prisma.InputJsonValue,
      warnings: toPrismaJsonValue(input.parsed.warnings) as Prisma.InputJsonValue,
      ambiguities: toPrismaJsonValue(input.parsed.ambiguities) as Prisma.InputJsonValue
    }
  });
  await prisma.editalAnalysisRun.create({
    data: {
      analysisId: analysis.id,
      parsedDocumentId: parsedDocument.id,
      runKind: "manual-debug",
      llmProvider: "deterministic",
      llmModel: "procurement-decision-engine",
      decisionOutput: toPrismaJsonValue(input.decisionOutput) as Prisma.InputJsonValue,
      finishedAt: new Date()
    }
  });

  for (const requirement of Object.values(input.parsed.requirements).flat()) {
    await prisma.extractedRequirement.create({
      data: {
        analysisId: analysis.id,
        category: requirementCategory(requirement.category),
        title: requirement.title,
        description: requirement.description,
        sourceSection: requirement.matchedLabel,
        sourceExcerpt: requirement.sourceTextSnippet,
        confidence: requirement.confidence,
        status: "DETECTED"
      }
    });
  }

  await prisma.opportunityAssessment.create({
    data: {
      analysisId: analysis.id,
      procurementObject: (input.decisionOutput as { procurementObject?: string }).procurementObject ?? null,
      procurementContext: (input.decisionOutput as { procurementContext?: string }).procurementContext ?? null,
      competitionLevel: (input.decisionOutput as { competitionLevel?: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW" }).competitionLevel ?? "MANUAL_REVIEW",
      executiveStatus: (input.decisionOutput as { executiveStatus?: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" }).executiveStatus ?? null,
      commercialScore: (input.decisionOutput as { commercialScore?: number }).commercialScore ?? null,
      commercialRecommendation: (input.decisionOutput as { commercialRecommendation?: string }).commercialRecommendation ?? null,
      estimatedTotalValueCents: (input.decisionOutput as { estimatedTotalValueCents?: number }).estimatedTotalValueCents ?? null,
      itemsSnapshot: toPrismaJsonValue((input.decisionOutput as { items?: unknown }).items ?? []) as Prisma.InputJsonValue,
      clarificationPoints: toPrismaJsonValue((input.decisionOutput as { clarificationPoints?: unknown }).clarificationPoints ?? []) as Prisma.InputJsonValue,
      impugnationPoints: toPrismaJsonValue((input.decisionOutput as { impugnationPoints?: unknown }).impugnationPoints ?? []) as Prisma.InputJsonValue,
      requiredDocumentHighlights: toPrismaJsonValue((input.decisionOutput as { requiredDocumentHighlights?: unknown }).requiredDocumentHighlights ?? []) as Prisma.InputJsonValue,
      strategyActions: toPrismaJsonValue((input.decisionOutput as { strategyActions?: unknown }).strategyActions ?? []) as Prisma.InputJsonValue
    }
  });

  return {
    analysisId: analysis.id,
    documentId: uploadedDocument.id,
    records: {
      analysis,
      uploadedDocument,
      rawExtraction,
      parsedDocument,
      savedFile
    }
  };
}

export async function processManualEditalDebug(input: {
  adminUserId: string;
  filename: string;
  title?: string | null;
  buffer: Buffer;
  persist: boolean;
  mode?: ManualDebugMode;
}): Promise<ManualEditalDebugResult> {
  const stages = emptyStages();
  const timings: Record<string, number> = {};
  const warnings: string[] = [];
  const errors: string[] = [];
  const title = input.title?.trim() || null;
  const sha256 = createHash("sha256").update(input.buffer).digest("hex");

  debugLogger.info("Manual edital debug upload received.", {
    filename: input.filename,
    bytes: input.buffer.byteLength,
    persist: input.persist,
    mode: input.mode ?? "full"
  });

  await timed(timings, stages, "ingestion", async () => ({
    filename: input.filename,
    sha256,
    fileSizeBytes: input.buffer.byteLength,
    persistRequested: input.persist
  }));

  const extraction = await timed(timings, stages, "nativeExtraction", () =>
    extractPdfTextPipeline({
      documentId: `manual-debug-${sha256.slice(0, 12)}`,
      buffer: input.buffer
    })
  ).catch((error) => {
    const sourceDetails = isAppError(error) ? error.details : undefined;

    throw new AppError({
      message: isAppError(error)
        ? error.message
        : "Falha na extracao de texto bruto do PDF. A analise foi abortada antes da IA.",
      code: isAppError(error) ? error.code : "TEXT_EXTRACTION_FAILED",
      statusCode: isAppError(error) ? error.statusCode : 422,
      exposeMessage: true,
      details: {
        document: {
          filename: input.filename,
          title,
          sha256,
          fileSizeBytes: input.buffer.byteLength,
          persisted: input.persist
        },
        pipelineStages: stages,
        timings,
        extractionError: errorMessage(error),
        sourceDetails
      }
    });
  });
  stages.nativeExtraction.payload = {
    method: extraction.method,
    usedFallback: extraction.usedFallback,
    totalChars: extraction.totalChars,
    pageCount: extraction.pages.length,
    quality: extraction.quality,
    intelligence: {
      quality: extraction.intelligence.quality,
      sections: extraction.intelligence.sections.length,
      criticalDates: extraction.intelligence.dates.candidates.length,
      operationalDate: extraction.intelligence.dates.operationalDate ?? null,
      itemPreviewCount: extraction.intelligence.itemsPreview?.items.length ?? 0
    }
  };
  stages.ocr = {
    status: "success",
    summary: extraction.ocrPages.length > 0 ? "OCR seletivo ativado." : "OCR não foi necessário.",
    payload: extraction.ocrPages
  };
  stages.normalization = {
    status: "success",
    payload: {
      nfkc: true,
      normalizedChars: extraction.structure.normalizedText.length,
      pageCount: extraction.structure.pages.length,
      repeatedLinesRemoved: extraction.intelligence.removedRepeatedLines.length,
      qualityNotes: extraction.intelligence.qualityNotes
    }
  };

  const parsed = await timed(timings, stages, "fieldExtraction", async () =>
    parseDocumentStructure({
      documentId: `manual-debug-${sha256.slice(0, 12)}`,
      structure: extraction.structure,
      documentContext: {
        filename: input.filename,
        sha256,
        isEncrypted: extraction.validation.isEncrypted,
        extractionMode: `${extraction.method}${extraction.ocrPages.length ? "+ocr-fallback" : ""}`
      },
      pageDiagnostics: extraction.pageDiagnostics,
      ocrPagesCount: extraction.ocrPages.length
    })
  );
  const structuredOutput = parsed.extractionJson as {
    sections?: unknown[];
    riskFlags?: unknown[];
  };
  stages.segmentation = {
    status: "success",
    payload: {
      sectionCount: structuredOutput?.sections?.length ?? 0,
      sections: structuredOutput?.sections ?? []
    }
  };
  stages.fieldExtraction.payload = {
    fields: parsed.fields,
    warnings: parsed.warnings,
    ambiguities: parsed.ambiguities
  };
  stages.structuredOutput = {
    status: "success",
    payload: structuredOutput
  };

  const requirements = flattenRequirements(parsed.requirements);
  const analysisInput = {
    analysisId: `manual-debug-${sha256.slice(0, 12)}`,
    parsedDocument: parsed,
    requirements,
    companyDocumentStatus: null
  };
  stages.analysisInput = {
    status: "success",
    payload: analysisInput
  };
  const decisionOutput = await timed(timings, stages, "analysisOutput", () =>
    runDecisionLlm({
      analysisId: analysisInput.analysisId,
      parsedDocument: parsed,
      requirements: requirements as never,
      companyDocumentStatus: null
    })
  );
  stages.analysisOutput.payload = decisionOutput;

  const decisionTrace = buildDecisionTrace({
    parsedDocument: parsed as never,
    decisionOutput
  });
  stages.decision = {
    status: "success",
    payload: decisionTrace
  };
  debugLogger.info("Manual edital debug decision trace built.", {
    decision: decisionTrace.decision,
    reasonCodes: decisionTrace.reasonCodes,
    inputCompletenessScore: decisionTrace.inputCompletenessScore
  });

  let persistencePayload: unknown = {
    persisted: false,
    reason: "Processamento temporário solicitado."
  };
  let persistedIds: { analysisId: string | null; documentId: string | null } = {
    analysisId: null,
    documentId: null
  };

  if (input.persist) {
    const persisted = await timed(timings, stages, "persistence", () =>
      persistDebugRun({
        adminUserId: input.adminUserId,
        filename: input.filename,
        title,
        buffer: input.buffer,
        sha256,
        extraction,
        parsed,
        decisionOutput
      })
    );
    persistedIds = {
      analysisId: persisted.analysisId,
      documentId: persisted.documentId
    };
    persistencePayload = {
      persisted: true,
      analysisId: persisted.analysisId,
      documentId: persisted.documentId,
      records: persisted.records
    };
    stages.persistence.payload = persistencePayload;
  } else {
    stages.persistence = {
      status: "skipped",
      payload: persistencePayload
    };
  }

  const uiPayload = await timed(timings, stages, "uiPayload", async () =>
    mapUiPayload({
      parsed,
      decisionOutput,
      structuredOutput
    })
  );
  stages.uiPayload.payload = uiPayload;

  const persistedFields = persistedFieldMap(parsed, input.persist);
  const fieldEvidence = buildFieldEvidence({
    parsedFields: parsed.fields as Record<string, unknown>,
    persistedFields,
    renderedValues: uiPayload.renderedValues
  });
  const mismatches = detectDebugMismatches({
    fieldEvidence,
    decisionTrace,
    persistenceEnabled: input.persist
  });

  const rawTextByPage = extraction.pages.map((page) => ({
    pageNumber: page.pageNumber,
    nativeText:
      extraction.pageDiagnostics.find((diagnostic) => (diagnostic as { pageNumber?: number }).pageNumber === page.pageNumber)
        ? page.text
        : page.text,
    ocrText: extraction.ocrPages.find((ocr) => ocr.pageNumber === page.pageNumber)?.text ?? null,
    finalText: page.text,
    charCount: page.charCount
  }));

  warnings.push(...parsed.warnings, ...mismatches.map((mismatch) => mismatch.message));

  return {
    document: {
      filename: input.filename,
      title,
      sha256,
      fileSizeBytes: input.buffer.byteLength,
      pageCount: extraction.pages.length,
      persisted: input.persist,
      documentId: persistedIds.documentId,
      analysisId: persistedIds.analysisId
    },
    pipelineStages: stages,
    pageDiagnostics: extraction.pageDiagnostics,
    rawTextByPage,
    normalizedTextByPage: extraction.structure.pages.map((page) => ({
      pageNumber: page.pageNumber,
      text: page.text,
      charCount: page.text.length
    })),
    sections: structuredOutput?.sections ?? [],
    fields: parsed.fields,
    fieldEvidence,
    decisionTrace,
    mismatches,
    warnings,
    errors,
    timings
  };
}
