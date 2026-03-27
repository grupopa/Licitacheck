import { randomUUID } from "node:crypto";

import { AppError } from "@/server/errors/app-error";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { type OpenAiChatMessage } from "@/server/services/ai/openai-client";
import {
  runProcurementChatAnalysis,
  type ChatStructuredAnalysis
} from "@/server/services/chat/chat-analysis-service";
import {
  normalizeCompanyScopeCnpj,
  sanitizeChatDocumentName,
  sanitizeChatQuestion,
  sanitizeChatSessionTitle
} from "@/server/services/chat/chat-security";
import { upsertDocumentChunks } from "@/server/services/chat/document-chunk-service";
import { retrieveRelevantDocumentChunks } from "@/server/services/chat/document-retrieval-service";
import { type ProcurementChatMode } from "@/server/services/chat/prompts/procurement-assistant-prompt";

const chatLogger = logger.child({
  scope: "chat-service"
});

export type ChatSessionView = {
  id: string;
  analysisId: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
};

export type ChatMessageView = {
  id: string;
  sessionId: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  mode: string | null;
  content: string;
  structured: ChatStructuredAnalysis | null;
  createdAt: string;
};

type EnsuredAnalysis = {
  id: string;
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: Date;
  ownerUserId: string;
  ownerCompanyScope: string | null;
  accessType: "USER" | "COMPANY";
};

type ChunkIndexingSummary = {
  existingChunkCount: number;
  indexedDocuments: number;
  indexedChunks: number;
  skippedDocuments: number;
  failedDocuments: number;
  extractionFailedDocuments: number;
  warning: string | null;
};

function normalizeMode(value?: string | null): ProcurementChatMode {
  if (value === "summary") return "summary";
  if (value === "decision" || value === "participation_decision") {
    return "participation_decision";
  }
  if (value === "checklist") return "checklist";
  if (value === "risks") return "risks";
  if (value === "qualification_analysis") return "qualification_analysis";
  if (value === "competitor_analysis") return "competitor_analysis";
  if (value === "appeal_analysis") return "appeal_analysis";
  if (value === "draft_generation") return "draft_generation";
  return "general";
}

function mapMode(mode: ProcurementChatMode): string {
  return mode;
}

function toSessionView(input: {
  id: string;
  analysisId: string;
  title: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: {
    messages: number;
  };
}): ChatSessionView {
  return {
    id: input.id,
    analysisId: input.analysisId,
    title: input.title,
    createdAt: input.createdAt.toISOString(),
    updatedAt: input.updatedAt.toISOString(),
    messageCount: input._count?.messages ?? 0
  };
}

function toStructuredFromSnapshot(snapshot: unknown): ChatStructuredAnalysis | null {
  if (!snapshot || typeof snapshot !== "object") {
    return null;
  }

  const candidate = (snapshot as Record<string, unknown>).analysis;
  if (!candidate || typeof candidate !== "object") {
    return null;
  }

  return candidate as ChatStructuredAnalysis;
}

function toMessageView(input: {
  id: string;
  sessionId: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  mode: string | null;
  content: string;
  contextSnapshot?: unknown;
  createdAt: Date;
}): ChatMessageView {
  return {
    id: input.id,
    sessionId: input.sessionId,
    role: input.role,
    mode: input.mode,
    content: input.content,
    structured: toStructuredFromSnapshot(input.contextSnapshot),
    createdAt: input.createdAt.toISOString()
  };
}

function toOpenAiHistory(messages: ChatMessageView[]): OpenAiChatMessage[] {
  return messages.slice(-8).map((message) => ({
    role:
      message.role === "ASSISTANT"
        ? "assistant"
        : message.role === "SYSTEM"
          ? "system"
          : "user",
    content: message.content
  }));
}

async function resolveUserCompanyScope(userId: string) {
  const user = await prisma.user.findUnique({
    where: {
      id: userId
    },
    select: {
      billingDocument: true,
      businessProfile: {
        select: {
          cnpj: true
        }
      }
    }
  });

  if (!user) {
    return null;
  }

  return normalizeCompanyScopeCnpj(user.businessProfile?.cnpj ?? user.billingDocument);
}

async function ensureAnalysisAccess(userId: string, analysisId: string): Promise<EnsuredAnalysis> {
  const analysis = await prisma.analysis.findUnique({
    where: {
      id: analysisId
    },
    select: {
      id: true,
      userId: true,
      caseName: true,
      agency: true,
      editalNumber: true,
      sessionDate: true,
      user: {
        select: {
          billingDocument: true,
          businessProfile: {
            select: {
              cnpj: true
            }
          }
        }
      }
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Analise nao encontrada para este usuario.",
      code: "ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const ownerCompanyScope = normalizeCompanyScopeCnpj(
    analysis.user.businessProfile?.cnpj ?? analysis.user.billingDocument
  );

  if (analysis.userId === userId) {
    return {
      id: analysis.id,
      ownerUserId: analysis.userId,
      ownerCompanyScope,
      accessType: "USER",
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: analysis.editalNumber,
      sessionDate: analysis.sessionDate
    };
  }

  const requesterCompanyScope = await resolveUserCompanyScope(userId);
  if (
    requesterCompanyScope &&
    ownerCompanyScope &&
    requesterCompanyScope === ownerCompanyScope
  ) {
    return {
      id: analysis.id,
      ownerUserId: analysis.userId,
      ownerCompanyScope,
      accessType: "COMPANY",
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: analysis.editalNumber,
      sessionDate: analysis.sessionDate
    };
  }

  throw new AppError({
    message: "Voce nao possui permissao para acessar o chat desta analise.",
    code: "CHAT_ANALYSIS_ACCESS_DENIED",
    statusCode: 403,
    exposeMessage: true
  });
}

async function ensureSessionAccess(input: {
  userId: string;
  analysisId: string;
  sessionId: string;
}) {
  const session = await prisma.chatSession.findFirst({
    where: {
      id: input.sessionId,
      analysisId: input.analysisId
    },
    include: {
      user: {
        select: {
          billingDocument: true,
          businessProfile: {
            select: {
              cnpj: true
            }
          }
        }
      }
    }
  });

  if (!session) {
    throw new AppError({
      message: "Sessao de chat nao encontrada para esta analise.",
      code: "CHAT_SESSION_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  if (session.userId === input.userId) {
    return session;
  }

  const sessionCompanyScope = normalizeCompanyScopeCnpj(
    session.user.businessProfile?.cnpj ?? session.user.billingDocument
  );
  const requesterCompanyScope = await resolveUserCompanyScope(input.userId);

  if (
    sessionCompanyScope &&
    requesterCompanyScope &&
    sessionCompanyScope === requesterCompanyScope
  ) {
    return session;
  }

  throw new AppError({
    message: "Voce nao possui permissao para acessar esta sessao de chat.",
    code: "CHAT_SESSION_ACCESS_DENIED",
    statusCode: 403,
    exposeMessage: true
  });
}

async function ensureIndexedChunksForAnalysis(analysisId: string): Promise<ChunkIndexingSummary> {
  const startedAt = Date.now();
  const existingChunkCount = await prisma.documentChunk.count({
    where: {
      analysisId
    }
  });

  const extractionFailedDocuments = await prisma.uploadedDocument.count({
    where: {
      analysisId,
      extractionStatus: {
        in: ["FAILED", "MANUAL_REVIEW"]
      }
    }
  });

  if (existingChunkCount > 0) {
    return {
      existingChunkCount,
      indexedDocuments: 0,
      indexedChunks: 0,
      skippedDocuments: 0,
      failedDocuments: 0,
      extractionFailedDocuments,
      warning: null
    };
  }

  const documents = await prisma.uploadedDocument.findMany({
    where: {
      analysisId,
      extractionStatus: "EXTRACTED",
      extractedText: {
        not: null
      }
    },
    select: {
      id: true,
      extractedText: true
    }
  });

  let indexedDocuments = 0;
  let indexedChunks = 0;
  let skippedDocuments = 0;
  let failedDocuments = 0;

  for (const document of documents) {
    const extractedText = (document.extractedText ?? "").trim();

    if (extractedText.length < 24) {
      skippedDocuments += 1;
      continue;
    }

    try {
      const result = await upsertDocumentChunks({
        analysisId,
        uploadedDocumentId: document.id,
        extractedText
      });
      indexedDocuments += 1;
      indexedChunks += result.count;
    } catch (error) {
      failedDocuments += 1;
      chatLogger.warn("Failed to index extracted document chunks for chat.", {
        analysisId,
        uploadedDocumentId: document.id,
        error
      });
    }
  }

  const warning =
    indexedChunks === 0 && extractionFailedDocuments > 0
      ? "Documentos com falha de leitura foram detectados. A resposta pode vir com baixa confianca."
      : null;

  chatLogger.info("Chat chunk indexing completed.", {
    analysisId,
    existingChunkCount,
    indexedDocuments,
    indexedChunks,
    skippedDocuments,
    failedDocuments,
    extractionFailedDocuments,
    durationMs: Date.now() - startedAt
  });

  return {
    existingChunkCount,
    indexedDocuments,
    indexedChunks,
    skippedDocuments,
    failedDocuments,
    extractionFailedDocuments,
    warning
  };
}

export async function createChatSession(input: {
  userId: string;
  analysisId: string;
  title?: string | null;
}) {
  await ensureAnalysisAccess(input.userId, input.analysisId);

  const created = await prisma.chatSession.create({
    data: {
      analysisId: input.analysisId,
      userId: input.userId,
      title: sanitizeChatSessionTitle(input.title)
    },
    include: {
      _count: {
        select: {
          messages: true
        }
      }
    }
  });

  return toSessionView(created);
}

export async function listChatSessions(input: {
  userId: string;
  analysisId: string;
  limit?: number;
}) {
  await ensureAnalysisAccess(input.userId, input.analysisId);
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);

  const sessions = await prisma.chatSession.findMany({
    where: {
      analysisId: input.analysisId
    },
    orderBy: {
      updatedAt: "desc"
    },
    take: limit,
    include: {
      _count: {
        select: {
          messages: true
        }
      }
    }
  });

  return sessions.map((session) => toSessionView(session));
}

export async function listChatMessages(input: {
  userId: string;
  analysisId: string;
  sessionId: string;
  limit?: number;
}) {
  await ensureAnalysisAccess(input.userId, input.analysisId);
  await ensureSessionAccess(input);
  const limit = Math.min(Math.max(input.limit ?? 80, 1), 200);

  const messages = await prisma.chatMessage.findMany({
    where: {
      sessionId: input.sessionId,
      analysisId: input.analysisId
    },
    orderBy: {
      createdAt: "asc"
    },
    take: limit
  });

  return messages.map((message) =>
    toMessageView({
      ...message,
      contextSnapshot: message.contextSnapshot
    })
  );
}

export async function sendChatMessage(input: {
  userId: string;
  analysisId: string;
  sessionId?: string | null;
  message: string;
  mode?: string | null;
}) {
  const traceId = randomUUID();
  const startedAt = Date.now();
  const analysis = await ensureAnalysisAccess(input.userId, input.analysisId);
  const normalizedQuestion = sanitizeChatQuestion(input.message);

  if (normalizedQuestion.length < 4) {
    throw new AppError({
      message: "Digite uma pergunta com pelo menos 4 caracteres.",
      code: "CHAT_QUESTION_TOO_SHORT",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const mode = normalizeMode(input.mode);
  const session =
    input.sessionId && input.sessionId.trim()
      ? await ensureSessionAccess({
          userId: input.userId,
          analysisId: input.analysisId,
          sessionId: input.sessionId.trim()
        })
      : await prisma.chatSession.create({
          data: {
            analysisId: input.analysisId,
            userId: input.userId,
            title: sanitizeChatSessionTitle(normalizedQuestion.slice(0, 80))
          },
          include: {
            user: {
              select: {
                billingDocument: true,
                businessProfile: {
                  select: {
                    cnpj: true
                  }
                }
              }
            }
          }
        });

  const userMessage = await prisma.chatMessage.create({
    data: {
      sessionId: session.id,
      analysisId: input.analysisId,
      userId: input.userId,
      role: "USER",
      mode: mapMode(mode),
      content: normalizedQuestion
    }
  });

  const indexingSummary = await ensureIndexedChunksForAnalysis(input.analysisId);

  let retrievedChunks: Awaited<ReturnType<typeof retrieveRelevantDocumentChunks>> = [];
  let retrievalWarning: string | null = null;
  const retrievalStartedAt = Date.now();

  try {
    retrievedChunks = await retrieveRelevantDocumentChunks({
      analysisId: input.analysisId,
      question: normalizedQuestion,
      limit: serverEnv.CHAT_CONTEXT_MAX_CHUNKS
    });
  } catch (error) {
    retrievalWarning =
      "Falha ao recuperar trechos documentais. A resposta foi gerada com contexto reduzido.";

    chatLogger.warn("Chat retrieval failed. Proceeding with graceful degradation.", {
      traceId,
      analysisId: input.analysisId,
      sessionId: session.id,
      error
    });
  }

  const recentMessages = await prisma.chatMessage.findMany({
    where: {
      sessionId: session.id,
      analysisId: input.analysisId
    },
    orderBy: {
      createdAt: "asc"
    },
    take: 12
  });

  const analysisResult = await runProcurementChatAnalysis({
    mode,
    question: normalizedQuestion,
    context: {
      caseName: analysis.caseName,
      agency: analysis.agency,
      editalNumber: analysis.editalNumber,
      sessionDateIso: analysis.sessionDate.toISOString()
    },
    chunks: retrievedChunks,
    history: toOpenAiHistory(
      recentMessages.map((message) =>
        toMessageView({
          ...message,
          contextSnapshot: message.contextSnapshot
        })
      )
    ),
    traceId
  });

  const warningParts = [analysisResult.warning, indexingSummary.warning, retrievalWarning].filter(
    (item): item is string => Boolean(item)
  );
  const consolidatedWarning =
    warningParts.length > 0 ? warningParts.join(" ").replace(/\s+/g, " ").trim() : null;
  const touchedAt = new Date();

  const assistantMessage = await prisma.chatMessage.create({
    data: {
      sessionId: session.id,
      analysisId: input.analysisId,
      userId: input.userId,
      role: "ASSISTANT",
      mode: mapMode(mode),
      content: analysisResult.formattedText,
      contextSnapshot: {
        provider: analysisResult.provider,
        model: analysisResult.model,
        warning: consolidatedWarning,
        analysis: analysisResult.structured,
        chunks: retrievedChunks.map((chunk) => ({
          id: chunk.id,
          documentName: sanitizeChatDocumentName(chunk.documentName),
          documentBucket: chunk.documentBucket,
          chunkIndex: chunk.chunkIndex,
          score: chunk.score
        })),
        telemetry: {
          traceId,
          attempts: analysisResult.attempts,
          latencyMs: analysisResult.latencyMs,
          retrievalDurationMs: Date.now() - retrievalStartedAt
        }
      }
    }
  });

  await prisma.chatSession.update({
    where: {
      id: session.id
    },
    data: {
      title: session.title ?? sanitizeChatSessionTitle(normalizedQuestion.slice(0, 80)),
      updatedAt: touchedAt
    }
  });

  const messageCount = await prisma.chatMessage.count({
    where: {
      sessionId: session.id,
      analysisId: input.analysisId
    }
  });

  chatLogger.info("Chat message processed.", {
    traceId,
    analysisId: input.analysisId,
    sessionId: session.id,
    accessType: analysis.accessType,
    mode,
    retrievedChunks: retrievedChunks.length,
    indexing: indexingSummary,
    provider: analysisResult.provider,
    model: analysisResult.model,
    attempts: analysisResult.attempts,
    aiLatencyMs: analysisResult.latencyMs,
    retrievalDurationMs: Date.now() - retrievalStartedAt,
    durationMs: Date.now() - startedAt
  });

  return {
    session: toSessionView({
      ...session,
      title: session.title ?? sanitizeChatSessionTitle(normalizedQuestion.slice(0, 80)),
      updatedAt: touchedAt,
      _count: {
        messages: messageCount
      }
    }),
    userMessage: toMessageView(userMessage),
    assistantMessage: toMessageView({
      ...assistantMessage,
      contextSnapshot: assistantMessage.contextSnapshot
    }),
    meta: {
      traceId,
      provider: analysisResult.provider,
      model: analysisResult.model,
      warning: consolidatedWarning,
      structured: analysisResult.structured,
      attempts: analysisResult.attempts,
      latencyMs: analysisResult.latencyMs,
      retrievedChunks: retrievedChunks.length
    }
  };
}
