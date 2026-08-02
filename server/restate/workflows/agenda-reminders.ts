import * as restate from "@restatedev/restate-sdk";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { dispatchAgendaReminders, dispatchImmediateAgendaReminders } from "@/server/services/agenda/opportunity-agenda-reminder-service";

const reminderLogger = logger.child({ scope: "restate-agenda-reminders" });

export const agendaReminderService = restate.service({
  name: "AgendaReminderWorkflow",
  handlers: {
    sendReminders: async (ctx: restate.Context) => {
      reminderLogger.info("Starting agenda reminders workflow");

      const result = await ctx.run("dispatchReminders", async () => {
        return dispatchAgendaReminders({
          dryRun: false,
          force: false,
        });
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 5000,
        maxRetryInterval: 60_000,
        retryIntervalFactor: 2,
      });

      reminderLogger.info("Agenda reminders completed", { result });

      return {
        success: true,
        result,
      };
    },
    sendImmediateReminders: async (ctx: restate.Context) => {
      reminderLogger.info("Starting immediate (30-min) agenda reminders workflow");

      const result = await ctx.run("dispatchImmediateReminders", async () => {
        return dispatchImmediateAgendaReminders({
          dryRun: false,
          force: false,
        });
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 5000,
        maxRetryInterval: 60_000,
        retryIntervalFactor: 2,
      });

      reminderLogger.info("Immediate agenda reminders completed", { result });

      return {
        success: true,
        result,
      };
    },
  },
});
