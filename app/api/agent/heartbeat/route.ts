import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/server/infra/database/db";
import { requireAgentAuth } from "@/server/agent/agent-auth";
import { handleApiRouteError } from "@/server/http/api-response";
import { checkAgentRateLimit, rateLimitedResponse } from "@/server/infra/security/agent-rate-limit";

export const dynamic = "force-dynamic";

const heartbeatSchema = z.object({
  deviceId: z.string().min(1),
  status: z.string().optional(),
  appVersion: z.string().optional(),
  currentPhase: z.string().optional(),
  portalsStatus: z.record(z.string(), z.any()).optional(),
  lastCycleSummary: z.record(z.string(), z.any()).optional(),
});

export async function POST(request: Request) {
  try {
    const agent = await requireAgentAuth(request);

    // Rate limit check
    const rl = checkAgentRateLimit("heartbeat", agent.deviceId);
    if (!rl.allowed) {
      return rateLimitedResponse(rl.retryAfterSeconds!);
    }

    const body = heartbeatSchema.parse(await request.json());

    const updateData: Record<string, unknown> = {
      lastSeenAt: new Date(),
    };
    if (body.appVersion) updateData.appVersion = body.appVersion;
    if (body.currentPhase !== undefined) updateData.currentPhase = body.currentPhase;
    if (body.portalsStatus !== undefined) updateData.portalsStatus = body.portalsStatus;
    if (body.lastCycleSummary !== undefined) updateData.lastCycleSummary = body.lastCycleSummary;

    await prisma.agentDevice.update({
      where: { id: agent.deviceId },
      data: updateData as any,
    });

    return NextResponse.json(
      { ok: true, serverTime: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/agent/heartbeat",
      fallbackMessage: "Falha ao processar heartbeat.",
    });
  }
}
