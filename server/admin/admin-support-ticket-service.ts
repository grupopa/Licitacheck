import { randomUUID } from "crypto";

import { prisma } from "@/server/infra/database/db";

const SUPPORT_TICKETS_SETTING_KEY = "admin.supportTickets.v1";

export type SupportTicketStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";
export type SupportTicketPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SupportTicketMessage = {
  id: string;
  authorRole: "CUSTOMER" | "ADMIN";
  authorName: string;
  content: string;
  createdAt: string;
};

export type SupportTicket = {
  id: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  subject: string;
  requesterName: string;
  requesterEmail: string;
  companyName: string | null;
  createdAt: string;
  updatedAt: string;
  messages: SupportTicketMessage[];
};

function isSupportStatus(value: unknown): value is SupportTicketStatus {
  return value === "OPEN" || value === "IN_PROGRESS" || value === "CLOSED";
}

function isSupportPriority(value: unknown): value is SupportTicketPriority {
  return value === "LOW" || value === "MEDIUM" || value === "HIGH" || value === "CRITICAL";
}

function sanitizeText(value: string, maxLength: number) {
  return value.trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function normalizeTickets(value: unknown): SupportTicket[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return null;
      }

      const item = raw as Record<string, unknown>;
      const messagesRaw = Array.isArray(item.messages) ? item.messages : [];
      const messages: SupportTicketMessage[] = messagesRaw
        .map((message) => {
          if (!message || typeof message !== "object" || Array.isArray(message)) {
            return null;
          }
          const messageValue = message as Record<string, unknown>;
          if (
            typeof messageValue.id !== "string" ||
            typeof messageValue.authorName !== "string" ||
            typeof messageValue.content !== "string" ||
            typeof messageValue.createdAt !== "string" ||
            (messageValue.authorRole !== "CUSTOMER" && messageValue.authorRole !== "ADMIN")
          ) {
            return null;
          }
          return {
            id: messageValue.id,
            authorRole: messageValue.authorRole,
            authorName: messageValue.authorName,
            content: messageValue.content,
            createdAt: messageValue.createdAt
          } satisfies SupportTicketMessage;
        })
        .filter((message): message is SupportTicketMessage => message !== null);

      if (
        typeof item.id !== "string" ||
        !isSupportStatus(item.status) ||
        !isSupportPriority(item.priority) ||
        typeof item.subject !== "string" ||
        typeof item.requesterName !== "string" ||
        typeof item.requesterEmail !== "string" ||
        typeof item.createdAt !== "string" ||
        typeof item.updatedAt !== "string"
      ) {
        return null;
      }

      return {
        id: item.id,
        status: item.status,
        priority: item.priority,
        subject: item.subject,
        requesterName: item.requesterName,
        requesterEmail: item.requesterEmail,
        companyName: typeof item.companyName === "string" ? item.companyName : null,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        messages
      } satisfies SupportTicket;
    })
    .filter((item): item is SupportTicket => item !== null)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

async function saveTickets(tickets: SupportTicket[]) {
  await prisma.siteSetting.upsert({
    where: {
      key: SUPPORT_TICKETS_SETTING_KEY
    },
    create: {
      key: SUPPORT_TICKETS_SETTING_KEY,
      value: tickets
    },
    update: {
      value: tickets
    }
  });
}

export async function listSupportTickets() {
  const setting = await prisma.siteSetting.findUnique({
    where: {
      key: SUPPORT_TICKETS_SETTING_KEY
    },
    select: {
      value: true
    }
  });

  return normalizeTickets(setting?.value);
}

export async function createSupportTicket(input: {
  subject: string;
  priority: SupportTicketPriority;
  requesterName: string;
  requesterEmail: string;
  companyName?: string | null;
  message: string;
}) {
  const tickets = await listSupportTickets();
  const now = new Date().toISOString();
  const ticket: SupportTicket = {
    id: randomUUID(),
    status: "OPEN",
    priority: input.priority,
    subject: sanitizeText(input.subject, 160),
    requesterName: sanitizeText(input.requesterName, 120),
    requesterEmail: sanitizeText(input.requesterEmail, 160).toLowerCase(),
    companyName: input.companyName ? sanitizeText(input.companyName, 160) : null,
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: randomUUID(),
        authorRole: "CUSTOMER",
        authorName: sanitizeText(input.requesterName, 120),
        content: sanitizeText(input.message, 4000),
        createdAt: now
      }
    ]
  };

  const next = [ticket, ...tickets].slice(0, 800);
  await saveTickets(next);
  return ticket;
}

export async function appendSupportTicketMessage(input: {
  ticketId: string;
  authorRole: "CUSTOMER" | "ADMIN";
  authorName: string;
  content: string;
}) {
  const tickets = await listSupportTickets();
  const ticket = tickets.find((item) => item.id === input.ticketId);
  if (!ticket) {
    throw new Error("Ticket não encontrado.");
  }

  const message: SupportTicketMessage = {
    id: randomUUID(),
    authorRole: input.authorRole,
    authorName: sanitizeText(input.authorName, 120),
    content: sanitizeText(input.content, 4000),
    createdAt: new Date().toISOString()
  };
  ticket.messages.push(message);
  ticket.updatedAt = message.createdAt;
  if (ticket.status === "CLOSED") {
    ticket.status = "IN_PROGRESS";
  }

  await saveTickets(tickets);
  return ticket;
}

export async function updateSupportTicketStatus(input: {
  ticketId: string;
  status: SupportTicketStatus;
}) {
  const tickets = await listSupportTickets();
  const ticket = tickets.find((item) => item.id === input.ticketId);
  if (!ticket) {
    throw new Error("Ticket não encontrado.");
  }

  ticket.status = input.status;
  ticket.updatedAt = new Date().toISOString();
  await saveTickets(tickets);
  return ticket;
}
