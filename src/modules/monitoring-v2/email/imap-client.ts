import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";

import { logger } from "@/server/infra/logging/logger";

const imapLogger = logger.child({
  scope: "monitoring-v2-imap"
});

export type ImapConnectionConfig = {
  host: string;
  port?: number;
  secure?: boolean;
  user: string;
  password: string;
  mailbox?: string;
  fromAllowList?: string[];
};

export type ParsedImapMessage = {
  messageId: string;
  from: string;
  subject: string;
  bodyText: string;
  date: string;
};

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

function isAllowedSender(input: {
  sender: string;
  allowList?: string[];
}) {
  if (!input.allowList || input.allowList.length === 0) {
    return true;
  }

  const sender = normalizeAddress(input.sender);
  return input.allowList.some((allowed) => sender.includes(normalizeAddress(allowed)));
}

export async function fetchImapMessages(input: {
  config: ImapConnectionConfig;
  maxMessages: number;
  since?: Date;
}) {
  const mailbox = input.config.mailbox?.trim() || "INBOX";
  const client = new ImapFlow({
    host: input.config.host,
    port: input.config.port ?? 993,
    secure: input.config.secure ?? true,
    auth: {
      user: input.config.user,
      pass: input.config.password
    },
    logger: false
  });

  const messages: ParsedImapMessage[] = [];

  try {
    await client.connect();
    await client.mailboxOpen(mailbox);

    const criteria: Parameters<ImapFlow["search"]>[0] = input.since
      ? {
          since: input.since
        }
      : {
          seen: false
        };

    const searchResult = await client.search(criteria, {
      uid: true
    });
    const messageIds = Array.isArray(searchResult) ? searchResult : [];
    const selectedIds = messageIds.slice(-input.maxMessages);
    for await (const message of client.fetch(selectedIds, {
      uid: true,
      envelope: true,
      source: true,
      internalDate: true
    })) {
      const fromAddress =
        message.envelope?.from?.[0]?.address ?? message.envelope?.from?.[0]?.name ?? "";

      if (
        !isAllowedSender({
          sender: fromAddress,
          allowList: input.config.fromAllowList
        })
      ) {
        continue;
      }

      const parsed = await simpleParser(message.source as Buffer);
      messages.push({
        messageId: parsed.messageId || String(message.uid),
        from: fromAddress,
        subject: parsed.subject || "(sem assunto)",
        bodyText: parsed.text?.trim() || "",
        date: new Date(parsed.date ?? message.internalDate ?? new Date()).toISOString()
      });
    }
  } catch (error) {
    imapLogger.warn("IMAP monitoring fetch failed.", {
      host: input.config.host,
      mailbox,
      error
    });
    return [];
  } finally {
    await client.logout().catch(() => undefined);
  }

  return messages;
}
