import { Prisma } from "@prisma/client";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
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

    await prisma.$executeRaw(
      Prisma.sql`UPDATE "UserBusinessProfile"
       SET "profileEmbedding" = ${vectorLiteral}::vector,
           "profileEmbeddingUpdatedAt" = NOW()
       WHERE "userId" = ${userId}`
    );

    pipelineLogger.info("Profile embedding generated.", { userId });
  } catch (error) {
    pipelineLogger.warn("Failed to generate profile embedding.", { userId, error });
  }
}

export async function computeProfileVectorFitScores(
  userId: string,
  numerosControlePncp: string[]
): Promise<Record<string, number>> {
  if (numerosControlePncp.length === 0) {
    return {};
  }

  try {
    const rows = await prisma.$queryRaw<
      Array<{ numeroControlePncp: string; similarity: number }>
    >(
      Prisma.sql`SELECT roi."numeroControlePncp",
              1 - (roi."embedding" <=> ubp."profileEmbedding") AS similarity
       FROM "RadarOpportunityIndex" roi
       CROSS JOIN "UserBusinessProfile" ubp
       WHERE ubp."userId" = ${userId}
         AND roi."numeroControlePncp" = ANY(${numerosControlePncp})
         AND roi."embedding" IS NOT NULL
         AND ubp."profileEmbedding" IS NOT NULL`
    );

    if (rows.length === 0) {
      return {};
    }

    const result: Record<string, number> = {};
    for (const row of rows) {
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
