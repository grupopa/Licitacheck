import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { upsertDocumentChunks } from "@/server/services/chat/document-chunk-service";
import { retrieveRelevantDocumentChunks } from "@/server/services/chat/document-retrieval-service";
import type { StructuredExtractionResult } from "@/server/services/structured-extraction/types";

const ragLogger = logger.child({
  scope: "document-rag-service"
});

export type RagAnswer = {
  answer: string;
  chunksUsed: Array<{
    id: string;
    content: string;
    page: number | null;
    score: number;
    citation: string;
  }>;
  pages: number[];
  approximateScore: number;
  citations: string[];
  warnings: string[];
  hiddenRequirements: Array<{
    title: string;
    category: "tecnica" | "operacional" | "juridica" | "financeira";
    impact: "alto" | "medio" | "baixo";
    warning: string;
    recommendedAction: string;
    sourceText: string;
    page: number | null;
    confidence: number;
  }>;
  restrictionWarnings: Array<{
    message: string;
    page: number | null;
    sourceText: string;
    confidence: number;
  }>;
};

export type RagAnswerProvider = {
  answer(input: {
    question: string;
    chunks: Array<{
      content: string;
      score: number;
      citation: string;
    }>;
  }): Promise<string>;
};

class ExtractiveAnswerProvider implements RagAnswerProvider {
  async answer(input: {
    question: string;
    chunks: Array<{
      content: string;
      score: number;
      citation: string;
    }>;
  }) {
    if (input.chunks.length === 0) {
      return "Não encontrei trechos suficientes no edital para responder com segurança.";
    }

    const best = input.chunks
      .slice(0, 3)
      .map((chunk) => `${chunk.content.trim()} (${chunk.citation})`)
      .join("\n\n");

    return `Com base nos trechos recuperados, a resposta deve ser conferida nestas evidências:\n\n${best}`;
  }
}

function inferPageFromChunk(content: string) {
  const match = content.match(/(?:pagina|p[aá]g\.)\s*(\d{1,4})/i);
  return match?.[1] ? Number(match[1]) : null;
}

function compareStructuredConflicts(input: {
  question: string;
  chunks: Array<{ content: string }>;
  structured?: StructuredExtractionResult | null;
}) {
  const warnings: string[] = [];
  const structured = input.structured;
  if (!structured) {
    return warnings;
  }

  const recoveredText = input.chunks.map((chunk) => chunk.content).join("\n").toLowerCase();
  for (const [field, value] of Object.entries(structured.fields)) {
    if (!value.value || typeof value.value !== "string" || value.value.length < 5) {
      continue;
    }
    if (recoveredText.includes(value.value.toLowerCase())) {
      continue;
    }
    if (/(objeto|valor|sess[aã]o|lances|propostas|uasg|processo|compra)/i.test(field)) {
      warnings.push(`RAG não confirmou automaticamente o campo estruturado ${field}; manter valor do extrator e conferir evidência.`);
    }
  }

  return warnings.slice(0, 5);
}

function detectHiddenRequirements(chunks: Array<{ content: string; page: number | null }>) {
  const patterns: Array<{
    category: "tecnica" | "operacional" | "juridica" | "financeira";
    title: string;
    pattern: RegExp;
    impact: "alto" | "medio" | "baixo";
    warning: string;
    recommendedAction: string;
    confidence: number;
  }> = [
    {
      category: "tecnica",
      title: "Atestado de capacidade técnica",
      pattern: /atestado\s+de\s+capacidade|comprova[cç][aã]o\s+de\s+aptid[aã]o/i,
      impact: "alto",
      warning: "O edital menciona atestado ou comprovação de aptidão técnica que pode barrar habilitação.",
      recommendedAction: "Separar atestados compatíveis com objeto, quantitativos e prazo antes de decidir participação.",
      confidence: 0.86
    },
    {
      category: "tecnica",
      title: "Responsável técnico ou conselho profissional",
      pattern: /respons[aá]vel\s+t[eé]cnico|crea\b|cau\b|crq\b|crm\b|registro\s+em\s+conselho/i,
      impact: "alto",
      warning: "Há indício de exigência de responsável técnico ou registro em conselho profissional.",
      recommendedAction: "Confirmar disponibilidade de profissional habilitado e documentação do conselho exigido.",
      confidence: 0.88
    },
    {
      category: "operacional",
      title: "Visita técnica ou vistoria",
      pattern: /visita\s+t[eé]cnica|vistoria/i,
      impact: "medio",
      warning: "Foi localizada possível visita técnica/vistoria, com impacto em prazo e logística.",
      recommendedAction: "Verificar obrigatoriedade, prazo de agendamento e possibilidade de declaração substitutiva.",
      confidence: 0.8
    },
    {
      category: "juridica",
      title: "Vedação ou restrição de subcontratação",
      pattern: /subcontrata[cç][aã]o.{0,80}(vedad|proibid|n[aã]o\s+permitid)/i,
      impact: "medio",
      warning: "O edital pode restringir subcontratação, exigindo capacidade própria de execução.",
      recommendedAction: "Validar se a empresa consegue executar internamente todos os serviços relevantes.",
      confidence: 0.82
    },
    {
      category: "financeira",
      title: "Garantia contratual ou de proposta",
      pattern: /garantia\s+(?:contratual|de\s+proposta|de\s+execu[cç][aã]o)|cau[cç][aã]o/i,
      impact: "medio",
      warning: "Há indício de garantia contratual/proposta, afetando caixa, limite ou seguro garantia.",
      recommendedAction: "Estimar custo e prazo para emissão da garantia antes de precificar.",
      confidence: 0.74
    }
  ];
  const found: Array<{
    title: string;
    category: "tecnica" | "operacional" | "juridica" | "financeira";
    impact: "alto" | "medio" | "baixo";
    warning: string;
    recommendedAction: string;
    sourceText: string;
    page: number | null;
    confidence: number;
  }> = [];
  const seen = new Set<string>();

  for (const chunk of chunks) {
    for (const item of patterns) {
      if (!item.pattern.test(chunk.content)) {
        continue;
      }
      const key = `${item.category}:${item.title}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      found.push({
        title: item.title,
        category: item.category,
        impact: item.impact,
        warning: item.warning,
        recommendedAction: item.recommendedAction,
        sourceText: chunk.content.slice(0, 700),
        page: chunk.page,
        confidence: item.confidence
      });
    }
  }

  return found;
}

export class DocumentRagService {
  constructor(private readonly provider: RagAnswerProvider = new ExtractiveAnswerProvider()) {}

  async ingestDocument(input: {
    analysisId: string;
    uploadedDocumentId: string;
    extractedText: string;
  }) {
    return upsertDocumentChunks(input);
  }

  async buildIndex(documentId: string) {
    const document = await prisma.uploadedDocument.findUnique({
      where: {
        id: documentId
      },
      select: {
        id: true,
        analysisId: true,
        extractedText: true
      }
    });

    if (!document) {
      return {
        count: 0
      };
    }

    return this.ingestDocument({
      analysisId: document.analysisId,
      uploadedDocumentId: document.id,
      extractedText: document.extractedText ?? ""
    });
  }

  async retrieveRelevantChunks(input: {
    documentId: string;
    query: string;
    limit?: number;
  }) {
    const document = await prisma.uploadedDocument.findUnique({
      where: {
        id: input.documentId
      },
      select: {
        analysisId: true
      }
    });

    if (!document) {
      return [];
    }

    return retrieveRelevantDocumentChunks({
      analysisId: document.analysisId,
      question: input.query,
      limit: input.limit
    });
  }

  async askDocument(input: {
    documentId: string;
    question: string;
    structuredExtraction?: StructuredExtractionResult | null;
  }): Promise<RagAnswer> {
    const chunks = await this.retrieveRelevantChunks({
      documentId: input.documentId,
      query: input.question,
      limit: 8
    });
    const chunksUsed = chunks.map((chunk) => {
      const page = inferPageFromChunk(chunk.content);
      const citation = page ? `Documento ${chunk.documentName}, pagina ${page}` : `Documento ${chunk.documentName}, trecho ${chunk.chunkIndex + 1}`;
      return {
        id: chunk.id,
        content: chunk.content,
        page,
        score: chunk.score,
        citation
      };
    });
    const answer = await this.provider.answer({
      question: input.question,
      chunks: chunksUsed
    });
    const pages = [...new Set(chunksUsed.map((chunk) => chunk.page).filter((page): page is number => typeof page === "number"))];
    const warnings = compareStructuredConflicts({
      question: input.question,
      chunks: chunksUsed,
      structured: input.structuredExtraction
    });
    const hiddenRequirements = detectHiddenRequirements(chunksUsed);
    const restrictionWarnings = hiddenRequirements.map((requirement) => ({
      message: requirement.warning,
      page: requirement.page,
      sourceText: requirement.sourceText,
      confidence: requirement.confidence
    }));

    if (hiddenRequirements.length > 0) {
      warnings.push(
        `RAG identificou ${hiddenRequirements.length} possível(is) exigência(s) oculta(s) ou dispersa(s); não sobrescreve campos estruturados.`
      );
    }

    ragLogger.info("Document RAG answer produced.", {
      documentId: input.documentId,
      chunkCount: chunksUsed.length,
      warningCount: warnings.length
    });

    return {
      answer,
      chunksUsed,
      pages,
      approximateScore: chunksUsed.length === 0 ? 0 : Number((chunksUsed.reduce((sum, chunk) => sum + chunk.score, 0) / chunksUsed.length).toFixed(3)),
      citations: chunksUsed.map((chunk) => chunk.citation),
      warnings,
      hiddenRequirements,
      restrictionWarnings
    };
  }
}

export const documentRagService = new DocumentRagService();
