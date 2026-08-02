import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/server/infra/database/db";
import { requireAgentAuth } from "@/server/agent/agent-auth";
import { handleApiRouteError } from "@/server/http/api-response";
import { checkAgentRateLimit, rateLimitedResponse } from "@/server/infra/security/agent-rate-limit";

export const dynamic = "force-dynamic";

const linkStatusSchema = z.object({
  linkId: z.string().trim().min(1),
  status: z.enum(["monitoring", "error", "waiting_agent"]).optional(),
  lastCheckedAt: z.string().optional(),
  lastMessageAt: z.string().optional(),
  lastError: z.string().max(500).optional(),
});

const batchSchema = z.object({
  updates: z.array(linkStatusSchema).max(50),
});

export async function POST(request: Request) {
  try {
    const agent = await requireAgentAuth(request);

    // Rate limit
    const rl = checkAgentRateLimit("messages", agent.deviceId);
    if (!rl.allowed) {
      return rateLimitedResponse(rl.retryAfterSeconds!);
    }

    const body = await request.json();
    const data = batchSchema.parse(body);

    let updated = 0;

    for (const update of data.updates) {
      // Verify ownership: item must belong to the agent's user
      const item = await prisma.monitoringItem.findFirst({
        where: { id: update.linkId, userId: agent.userId },
      });

      if (!item) continue;

      const updateData: Record<string, unknown> = {};

      if (update.lastCheckedAt) {
        updateData.lastCheckedAt = new Date(update.lastCheckedAt);
      }
      if (update.lastMessageAt) {
        updateData.lastEventAt = new Date(update.lastMessageAt);
      }
      if (update.lastError) {
        updateData.failureCount = (item.failureCount || 0) + 1;
        // Mark as ERROR if too many failures
        if ((item.failureCount || 0) + 1 >= 3) {
          updateData.status = "ERROR";
        }
      }
      if (update.status === "monitoring" && (item.status === "ACTIVE" || item.status === "ERROR")) {
        updateData.lastSuccessAt = new Date();
        updateData.failureCount = 0;
        // Ensure status is ACTIVE (recover from ERROR)
        if (item.status === "ERROR") {
          updateData.status = "ACTIVE";
        }
      }

      if (Object.keys(updateData).length > 0) {
        await prisma.monitoringItem.update({
          where: { id: update.linkId },
          data: updateData,
        });
        updated++;
      }
    }

    return NextResponse.json({ ok: true, updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { ok: false, error: "Dados inválidos." },
        { status: 400 }
      );
    }
    return handleApiRouteError({
      error,
      route: "POST /api/agent/link-status",
      fallbackMessage: "Falha ao atualizar status.",
    });
  }
}
