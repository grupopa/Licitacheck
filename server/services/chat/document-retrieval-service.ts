import { prisma } from "@/server/db";
import { extractMeaningfulTokens, normalizeSearchText } from "@/lib/text";
import { logger } from "@/server/logging/logger";
import { sanitizeChatDocumentName } from "@/server/services/chat/chat-security";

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

  retrievalLogger.info("Retrieved ranked chat document chunks.", {
    analysisId: input.analysisId,
    tokens: tokens.length,
    rowsScanned: rows.length,
    returnedChunks: ranked.length,
    durationMs: Date.now() - startedAt
  });

  return ranked;
}
