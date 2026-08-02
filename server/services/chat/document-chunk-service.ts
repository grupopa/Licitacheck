import { prisma } from "@/server/infra/database/db";
import { normalizeSearchText } from "@/lib/text";
import { logger } from "@/server/infra/logging/logger";
import { generateChunkEmbeddings } from "@/server/services/embeddings/chunk-embedding-pipeline";

const DEFAULT_CHUNK_SIZE = 1000;
const DEFAULT_CHUNK_OVERLAP = 160;
const MAX_CHUNKS_PER_DOCUMENT = 300;

const chunkLogger = logger.child({
  scope: "chat-document-chunk-service"
});

export type DocumentChunkSnapshot = {
  chunkIndex: number;
  content: string;
  normalizedContent: string;
  tokenCount: number;
};

function normalizeChunkText(value: string) {
  return value
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function countTokens(value: string) {
  return value
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean).length;
}

function splitLongBlock(block: string, chunkSize: number) {
  if (block.length <= chunkSize) {
    return [block];
  }

  const parts: string[] = [];
  let cursor = 0;
  while (cursor < block.length) {
    const next = block.slice(cursor, cursor + chunkSize).trim();
    if (next) {
      parts.push(next);
    }
    cursor += chunkSize;
  }
  return parts;
}

export function splitTextIntoChunks(
  text: string,
  options?: {
    chunkSize?: number;
    overlap?: number;
  }
) {
  const chunkSize = Math.max(400, options?.chunkSize ?? DEFAULT_CHUNK_SIZE);
  const overlap = Math.min(Math.max(0, options?.overlap ?? DEFAULT_CHUNK_OVERLAP), 320);
  const normalized = normalizeChunkText(text);

  if (!normalized) {
    return [] as string[];
  }

  const blocks = normalized
    .split(/\n{2,}/)
    .flatMap((block) => splitLongBlock(block.trim(), chunkSize))
    .filter(Boolean);

  if (blocks.length === 0) {
    return [];
  }

  const chunks: string[] = [];
  let current = "";

  for (const block of blocks) {
    const candidate = current ? `${current}\n\n${block}` : block;

    if (candidate.length <= chunkSize) {
      current = candidate;
      continue;
    }

    if (current) {
      chunks.push(current.trim());
      const tail = overlap > 0 ? current.slice(-overlap).trim() : "";
      current = tail ? `${tail}\n\n${block}` : block;
    } else {
      chunks.push(block.slice(0, chunkSize).trim());
      current = block.slice(chunkSize - overlap).trim();
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks.slice(0, MAX_CHUNKS_PER_DOCUMENT);
}

function toChunkSnapshots(text: string): DocumentChunkSnapshot[] {
  return splitTextIntoChunks(text).map((content, chunkIndex) => ({
    chunkIndex,
    content,
    normalizedContent: normalizeSearchText(content),
    tokenCount: countTokens(content)
  }));
}

export async function upsertDocumentChunks(input: {
  analysisId: string;
  uploadedDocumentId: string;
  extractedText: string | null | undefined;
}) {
  const startedAt = Date.now();
  const snapshots = toChunkSnapshots(input.extractedText ?? "");

  await prisma.documentChunk.deleteMany({
    where: {
      uploadedDocumentId: input.uploadedDocumentId
    }
  });

  if (snapshots.length === 0) {
    chunkLogger.info("Skipped chunk indexing due to empty extracted text.", {
      analysisId: input.analysisId,
      uploadedDocumentId: input.uploadedDocumentId,
      durationMs: Date.now() - startedAt
    });

    return {
      count: 0
    };
  }

  await prisma.documentChunk.createMany({
    data: snapshots.map((chunk) => ({
      analysisId: input.analysisId,
      uploadedDocumentId: input.uploadedDocumentId,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      normalizedContent: chunk.normalizedContent,
      tokenCount: chunk.tokenCount
    }))
  });

  void generateChunkEmbeddings({
    analysisId: input.analysisId,
    uploadedDocumentId: input.uploadedDocumentId
  }).catch(() => undefined);

  chunkLogger.info("Indexed document chunks for chat retrieval.", {
    analysisId: input.analysisId,
    uploadedDocumentId: input.uploadedDocumentId,
    chunkCount: snapshots.length,
    chars: (input.extractedText ?? "").length,
    durationMs: Date.now() - startedAt
  });

  return {
    count: snapshots.length
  };
}
