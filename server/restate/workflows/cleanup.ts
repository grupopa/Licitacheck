import * as restate from "@restatedev/restate-sdk";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { cleanupExpiredRejectedOpportunities } from "@/server/services/analysis-service";
import { cleanupExpiredPrivacyRecords } from "@/server/services/privacy/privacy-service";

const cleanupLogger = logger.child({ scope: "restate-cleanup" });

export const cleanupService = restate.service({
  name: "OpportunityCleanupWorkflow",
  handlers: {
    runCleanup: async (ctx: restate.Context, input?: { dryRun?: boolean }) => {
      const dryRun = input?.dryRun ?? false;

      cleanupLogger.info("Starting opportunity cleanup workflow", { dryRun });

      const opportunityResult = await ctx.run("cleanupRejected", async () => {
        return cleanupExpiredRejectedOpportunities({ dryRun });
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 5000,
        maxRetryInterval: 30_000,
        retryIntervalFactor: 2,
      });

      const lgpdResult = await ctx.run("cleanupLgpd", async () => {
        return cleanupExpiredPrivacyRecords({ dryRun });
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 5000,
        maxRetryInterval: 30_000,
        retryIntervalFactor: 2,
      });

      cleanupLogger.info("Cleanup completed", {
        opportunities: opportunityResult,
        lgpd: lgpdResult,
        dryRun,
      });

      return {
        success: true,
        dryRun,
        opportunities: opportunityResult,
        lgpd: lgpdResult,
      };
    },
  },
});
