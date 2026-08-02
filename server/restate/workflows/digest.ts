import * as restate from "@restatedev/restate-sdk";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  dispatchOpportunityEmailScheduler,
} from "@/server/services/radar/radar-opportunity-email-service";
import {
  dispatchWeeklyOpportunityDigests,
} from "@/server/services/radar/radar-opportunity-digest-service";

const digestLogger = logger.child({ scope: "restate-digest" });

export const digestService = restate.service({
  name: "DigestWorkflow",
  handlers: {
    sendDailyDigest: async (ctx: restate.Context) => {
      digestLogger.info("Starting daily digest workflow");

      const result = await ctx.run("dispatchDailyDigest", async () => {
        return dispatchOpportunityEmailScheduler({
          mode: "daily",
          dryRun: false,
        });
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 5000,
        maxRetryInterval: 60_000,
        retryIntervalFactor: 2,
      });

      digestLogger.info("Daily digest completed", { result });

      return {
        success: true,
        type: "daily",
        result,
      };
    },

    sendWeeklyDigest: async (ctx: restate.Context) => {
      digestLogger.info("Starting weekly digest workflow");

      const result = await ctx.run("dispatchWeeklyDigest", async () => {
        return dispatchWeeklyOpportunityDigests({
          force: false,
          dryRun: false,
        });
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 5000,
        maxRetryInterval: 60_000,
        retryIntervalFactor: 2,
      });

      digestLogger.info("Weekly digest completed", {
        processed: result.processedUsers,
        sent: result.sent,
      });

      return {
        success: true,
        type: "weekly",
        result: {
          processed: result.processedUsers,
          queued: result.queued,
          sent: result.sent,
          skipped: result.skipped,
          failed: result.failed,
          weekKey: result.windowKey,
        },
      };
    },
  },
});
