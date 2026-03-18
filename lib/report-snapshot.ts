import type { Prisma } from "@prisma/client";
import { z } from "zod";

export const aiReportInsightSchema = z.object({
  provider: z.literal("ollama"),
  model: z.string().min(1),
  generatedAt: z.string().min(1),
  executiveHeadline: z.string().min(1).optional(),
  executiveSummary: z.string().min(1),
  riskOutlook: z.string().min(1).optional(),
  recommendedAction: z.string().min(1).optional(),
  evidenceHighlights: z.array(z.string()).optional(),
  criticalFindings: z.array(z.string()),
  manualReviewFocus: z.array(z.string()),
  appealSupportPoints: z.array(z.string()),
  nextSteps: z.array(z.string()),
  cautionNote: z.string().min(1)
});

export const reportSnapshotSchema = z.object({
  summary: z.string().min(1),
  statusCounts: z.object({
    COMPLIANT: z.number().int().nonnegative(),
    PARTIALLY_COMPLIANT: z.number().int().nonnegative(),
    NON_COMPLIANT: z.number().int().nonnegative(),
    MANUAL_REVIEW: z.number().int().nonnegative()
  }),
  criticalFindings: z.array(z.string()),
  missingDocuments: z.array(z.string()),
  manualReviewItems: z.array(z.string()),
  expiredItems: z.array(z.string()),
  aiInsight: aiReportInsightSchema.nullish()
});

export type AiReportInsight = z.infer<typeof aiReportInsightSchema>;
export type ReportSnapshot = z.infer<typeof reportSnapshotSchema>;

export function parseReportSnapshot(value: Prisma.JsonValue | unknown) {
  const parsed = reportSnapshotSchema.safeParse(value);

  return parsed.success ? parsed.data : null;
}

export function readAiInsightFromSnapshot(value: Prisma.JsonValue | unknown) {
  return parseReportSnapshot(value)?.aiInsight ?? null;
}
