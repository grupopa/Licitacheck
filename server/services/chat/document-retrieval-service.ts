import { prisma } from "@/server/infra/database/db";
import { extractMeaningfulTokens, normalizeSearchText } from "@/lib/text";
import { logger } from "@/server/infra/logging/logger";
import { sanitizeChatDocumentName } from "@/server/services/chat/chat-security";
import { vectorSearchDocumentChunks } from "@/server/services/embeddings/chunk-embedding-pipeline";

const defaultStopwords = new Set([
  "que",
  "para",
  "com",
  "como",
  "sobre",
  "quais",
  "qual",
  "onde",
  "quando",
  "porque",
  "por",
  "dos",
  "das",
  "nos",
  "nas",
  "de",
  "da",
  "do",
  "e",
  "em",
  "na",
  "no",
  "os",
  "as",
  "um",
  "uma",
  "edital",
  "licitacao",
  "licitacoes",
  "processo",
  "pregao"
]);

const retrievalLogger = logger.child({
  scope: "chat-document-retrieval-service"
});

export type RetrievedChunk = {
  id: string;
  uploadedDocumentId: string;
  documentName: string;
  documentBucket: "EDITAL" | "TERMO_REFERENCIA" | "QUALIFICACAO" | "PROPOSTA_CATALOGO";
  chunkIndex: number;
  content: string;
  score: number;
};

function scoreChunk(input: {
  chunk: string;
  normalizedChunk: string;
  question: string;
  tokens: string[];
}) {
  let score = 0;
  const normalizedQuestion = normalizeSearchText(input.question);

  if (normalizedQuestion && input.normalizedChunk.includes(normalizedQuestion)) {
    score += 8;
  }

  for (const token of input.tokens) {
    if (input.normalizedChunk.includes(token)) {
      score += 1.2;
    }
  }

  const chars = input.chunk.length;
  if (chars >= 280 && chars <= 1400) {
    score += 0.6;
  }

  return Number(score.toFixed(3));
}

export async function retrieveRelevantDocumentChunks(input: {
  analysisId: string;
  question: string;
  limit?: number;
}) {
  const startedAt = Date.now();
  const limit = Math.min(Math.max(input.limit ?? 8, 2), 16);

  // Try vector search first; fall back to keyword if pgvector is unavailable or returns nothing.
  const vectorChunks = await vectorSearchDocumentChunks({
    analysisId: input.analysisId,
    query: input.question,
    limit
  });

  if (vectorChunks.length > 0) {
    const chunkIds = vectorChunks.map((c) => c.id);
    const docs = await prisma.uploadedDocument.findMany({
      where: { id: { in: vectorChunks.map((c) => c.uploadedDocumentId) } },
      select: { id: true, originalName: true, bucket: true }
    });
    const docById = new Map(docs.map((d) => [d.id, d]));

    const ranked: RetrievedChunk[] = vectorChunks
      .map((chunk) => {
        const doc = docById.get(chunk.uploadedDocumentId);
        if (!doc) {
          return null;
        }

        return {
          id: chunk.id,
          uploadedDocumentId: chunk.uploadedDocumentId,
          documentName: sanitizeChatDocumentName(doc.originalName),
          documentBucket: doc.bucket,
          chunkIndex: chunk.chunkIndex,
          content: chunk.content,
          score: Number(chunk.similarity.toFixed(4))
        };
      })
      .filter((item): item is RetrievedChunk => item !== null);

    retrievalLogger.info("Retrieved vector-ranked chat document chunks.", {
      analysisId: input.analysisId,
      returnedChunks: ranked.length,
      strategy: "vector",
      durationMs: Date.now() - startedAt
    });

    void chunkIds; // consumed above
    return ranked;
  }

  // Keyword fallback
  const tokens = extractMeaningfulTokens(input.question, defaultStopwords, 3).slice(0, 10);
  const rows = await prisma.documentChunk.findMany({
    where: {
      analysisId: input.analysisId,
      ...(tokens.length > 0
        ? {
            OR: tokens.map((token) => ({
              normalizedContent: {
                contains: token
              }
            }))
          }
        : {})
    },
    include: {
      uploadedDocument: {
        select: {
          id: true,
          originalName: true,
          bucket: true
        }
      }
    },
    take: tokens.length > 0 ? 240 : 80,
    orderBy: {
      updatedAt: "desc"
    }
  });

  const ranked = rows
    .map((row) => ({
      row,
      score: scoreChunk({
        chunk: row.content,
        normalizedChunk: row.normalizedContent,
        question: input.question,
        tokens
      })
    }))
    .filter((item) => item.score > 0 || tokens.length === 0)
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      if (left.row.chunkIndex !== right.row.chunkIndex) {
        return left.row.chunkIndex - right.row.chunkIndex;
      }

      return right.row.updatedAt.getTime() - left.row.updatedAt.getTime();
    })
    .slice(0, limit)
    .map((item) => ({
      id: item.row.id,
      uploadedDocumentId: item.row.uploadedDocumentId,
      documentName: sanitizeChatDocumentName(item.row.uploadedDocument.originalName),
      documentBucket: item.row.uploadedDocument.bucket,
      chunkIndex: item.row.chunkIndex,
      content: item.row.content,
      score: item.score
    }));

  retrievalLogger.info("Retrieved keyword-ranked chat document chunks.", {
    analysisId: input.analysisId,
    tokens: tokens.length,
    rowsScanned: rows.length,
    returnedChunks: ranked.length,
    strategy: "keyword",
    durationMs: Date.now() - startedAt
  });

  return ranked;
}
