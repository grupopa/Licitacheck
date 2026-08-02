import type { MonitoringProvider } from "@/src/modules/monitoring-v2/providers/base.provider";
import { fetchImapMessages, type ImapConnectionConfig } from "@/src/modules/monitoring-v2/email/imap-client";
import { parseEmailsToUnifiedEvents } from "@/src/modules/monitoring-v2/email/email-parser";
import { logger } from "@/server/infra/logging/logger";

const emailProviderLogger = logger.child({
  scope: "monitoring-v2-email-provider"
});

function toImapConfig(config: Record<string, unknown>): ImapConnectionConfig | null {
  const host = typeof config.host === "string" ? config.host.trim() : "";
  const user = typeof config.user === "string" ? config.user.trim() : "";
  const password = typeof config.password === "string" ? config.password : "";

  if (!host || !user || !password) {
    return null;
  }

  return {
    host,
    user,
    password,
    port: typeof config.port === "number" ? config.port : undefined,
    secure: typeof config.secure === "boolean" ? config.secure : undefined,
    mailbox: typeof config.mailbox === "string" ? config.mailbox : undefined,
    fromAllowList: Array.isArray(config.fromAllowList)
      ? config.fromAllowList.filter((value): value is string => typeof value === "string")
      : undefined
  };
}

export const emailMonitoringProvider: MonitoringProvider = {
  source: "email",
  async collect(input) {
    const imapConfig = toImapConfig(input.config);
    if (!imapConfig) {
      return [];
    }

    const sinceWindow = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const messages = await fetchImapMessages({
      config: imapConfig,
      maxMessages: Math.min(input.options.maxEvents, 100),
      since: sinceWindow
    });

    if (messages.length === 0) {
      return [];
    }

    const parsed = parseEmailsToUnifiedEvents({
      messages,
      user: input.user
    });

    emailProviderLogger.info("Email provider fetched messages.", {
      userId: input.user.userId,
      portal: input.connection.portal,
      fetched: messages.length,
      parsed: parsed.length
    });

    return parsed.slice(0, input.options.maxEvents);
  }
};
