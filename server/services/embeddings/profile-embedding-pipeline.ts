import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { embeddingToSql, generateEmbedding } from "./embedding-service";

const pipelineLogger = logger.child({ scope: "profile-embedding-pipeline" });

type ProfileEmbeddingInput = {
  primaryCnaeDescription?: string | null;
  secondaryCnaeDescriptions?: string[] | null;
  keywordHints?: string[] | null;
  areasOfExpertise?: string[] | null;
  companyName?: string | null;
};

function buildProfileEmbeddingText(profile: ProfileEmbeddingInput): string {
  const parts: string[] = [];

  if (profile.primaryCnaeDescription) {
    parts.push(profile.primaryCnaeDescription);
  }

  if (profile.secondaryCnaeDescriptions && profile.secondaryCnaeDescriptions.length > 0) {
    parts.push(profile.secondaryCnaeDescriptions.slice(0, 6).join(", "));
  }

  if (profile.areasOfExpertise && profile.areasOfExpertise.length > 0) {
    parts.push(profile.areasOfExpertise.slice(0, 12).join(", "));
  }

  if (profile.keywordHints && profile.keywordHints.length > 0) {
    parts.push(profile.keywordHints.slice(0, 20).join(" "));
  }

  if (profile.companyName) {
    parts.push(profile.companyName);
  }

  return parts.join(". ").trim();
}

/**
 * Generates and persists a vector embedding for the user's business profile.
 * Runs asynchronously — safe to call fire-and-forget: never throws.
 */
export async function generateProfileEmbedding(userId: string): Promise<void> {
  try {
    const profile = await prisma.userBusinessProfile.findUnique({
      where: { userId },
      select: {
        primaryCnaeDescription: true,
        secondaryCnaeDescriptions: true,
        keywordHints: true,
        areasOfExpertise: true,
        companyName: true
      }
    });

    if (!profile) {
      return;
    }

    const text = buildProfileEmbeddingText(profile);
    if (!text || text.length < 8) {
      pipelineLogger.debug("Profile text too short for embedding, skipping.", { userId });
      return;
    }

    const embedding = await generateEmbedding(text);
    if (!embedding) {
      return;
    }

    const vectorLiteral = embeddingToSql(embedding);

    await prisma.$executeRawUnsafe(
      `UPDATE "UserBusinessProfile"
       SET "profileEmbedding" = $1::vector,
           "profileEmbeddingUpdatedAt" = NOW()
       WHERE "userId" = $2`,
      vectorLiteral,
      userId
    );

    pipelineLogger.info("Profile embedding generated.", { userId });
  } catch (error) {
    pipelineLogger.warn("Failed to generate profile embedding.", { userId, error });
  }
}

/**
 * Computes cosine similarity between the user's profile embedding and a batch
 * of radar opportunity embeddings.
 *
 * Returns a map of { numeroControlePncp -> score (0–100) } for opportunities
 * that have an embedding. Items without embeddings are omitted from the result.
 *
 * Returns an empty object when pgvector is unavailable or the profile has no
 * embedding yet. Never throws.
 */
export async function computeProfileVectorFitScores(
  userId: string,
  numerosControlePncp: string[]
): Promise<Record<string, number>> {
  if (numerosControlePncp.length === 0) {
    return {};
  }

  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ numeroControlePncp: string; similarity: number }>
    >(
      `SELECT roi."numeroControlePncp",
              1 - (roi."embedding" <=> ubp."profileEmbedding") AS similarity
       FROM "RadarOpportunityIndex" roi
       CROSS JOIN "UserBusinessProfile" ubp
       WHERE ubp."userId" = $1
         AND roi."numeroControlePncp" = ANY($2)
         AND roi."embedding" IS NOT NULL
         AND ubp."profileEmbedding" IS NOT NULL`,
      userId,
      numerosControlePncp
    );

    if (rows.length === 0) {
      return {};
    }

    const result: Record<string, number> = {};
    for (const row of rows) {
      // cosine similarity is in [-1, 1] — clamp and scale to 0–100
      const clamped = Math.max(0, Math.min(1, Number(row.similarity)));
      result[row.numeroControlePncp] = Math.round(clamped * 100);
    }

    return result;
  } catch (error) {
    pipelineLogger.warn("Profile vector fit computation failed (pgvector may not be installed).", {
      userId,
      error
    });
    return {};
  }
}
