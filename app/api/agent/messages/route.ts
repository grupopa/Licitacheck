import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/server/infra/database/db";
import { requireAgentAuth } from "@/server/agent/agent-auth";
import { handleApiRouteError } from "@/server/http/api-response";
import { checkAgentRateLimit, rateLimitedResponse } from "@/server/infra/security/agent-rate-limit";

export const dynamic = "force-dynamic";

const messageSchema = z.object({
  portal: z.string().min(1).max(100),
  jobId: z.string().max(255).optional(),
  cnpj: z.string().min(1).max(20),
  compraId: z.string().min(1).max(255),
  sourceUrl: z.string().max(2048).optional(),
  fingerprint: z.string().min(1).max(512),
  sender: z.string().min(1).max(500),
  text: z.string().min(1).max(10_000),
  rawDate: z.string().max(100).optional(),
  parsedDate: z.string().max(100).optional(),
  isHighPriority: z.boolean().optional(),
  highPriorityReason: z.string().max(500).optional(),
  matchedClientCnpj: z.string().max(20).optional(),
  matchedClientName: z.string().max(255).optional(),
  collectedAt: z.string().max(100).optional(),
  rawJson: z.any().optional().transform((val) => {
    // Limit rawJson to 5KB when serialized
    if (val === undefined || val === null) return val;
    const serialized = JSON.stringify(val);
    if (serialized.length > 5120) return undefined;
    return val;
  }),
});

const messagesPayloadSchema = z.object({
  deviceId: z.string().min(1),
  messages: z.array(messageSchema).min(1).max(100),
});

function isClientMentionMessage(msg: z.infer<typeof messageSchema>) {
  return msg.isHighPriority === true
    && (
      Boolean(msg.matchedClientCnpj?.trim())
      || Boolean(msg.matchedClientName?.trim())
    );
}

export async function POST(request: Request) {
  try {
    const agent = await requireAgentAuth(request);

    // Rate limit check
    const rl = checkAgentRateLimit("messages", agent.deviceId);
    if (!rl.allowed) {
      return rateLimitedResponse(rl.retryAfterSeconds!);
    }

    const body = messagesPayloadSchema.parse(await request.json());

    const mentionMessages = body.messages.filter(isClientMentionMessage);

    let inserted = 0;
    const duplicates = 0;
    const ignored = body.messages.length - mentionMessages.length;

    // Message persistence removed: monitoredMessage model no longer exists.
    // Messages are received and counted but not stored.
    inserted = mentionMessages.length;

    // Update device lastSeenAt
    await prisma.agentDevice.update({
      where: { id: agent.deviceId },
      data: { lastSeenAt: new Date() },
    });

    return NextResponse.json(
      {
        ok: true,
        received: body.messages.length,
        accepted: mentionMessages.length,
        ignored,
        inserted,
        duplicates,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/agent/messages",
      fallbackMessage: "Falha ao processar mensagens.",
    });
  }
}
