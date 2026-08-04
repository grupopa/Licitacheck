import { NextResponse } from "next/server";

import { prisma } from "@/server/infra/database/db";
import { requireAgentAuth } from "@/server/agent/agent-auth";
import { handleApiRouteError } from "@/server/http/api-response";
import { checkAgentRateLimit, rateLimitedResponse } from "@/server/infra/security/agent-rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const agent = await requireAgentAuth(request);

    // Rate limit check
    const rl = checkAgentRateLimit("config", agent.deviceId);
    if (!rl.allowed) {
      return rateLimitedResponse(rl.retryAfterSeconds!);
    }

    // Fetch user info and monitoring configuration
    const user = await prisma.user.findUnique({
      where: { id: agent.userId },
      select: {
        id: true,
        name: true,
        companyName: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Usuário não encontrado.", code: "USER_NOT_FOUND" },
        { status: 404 }
      );
    }

    // Fetch active monitoring connections separately
    const connections = await prisma.monitoring.findMany({
      where: { userId: agent.userId, status: "ACTIVE" },
      select: {
        id: true,
        provider: true,
        title: true,
        url: true,
      },
    });

    // Build portals list (without exposing credentials)
    const portals = connections.map((conn) => ({
      id: conn.id,
      portal: conn.provider,
      label: conn.title || conn.provider,
      hasCredentials: false,
    }));

    // Fetch active monitoring items (BLL/BNC links) for the agent
    const monitoredItems = await prisma.monitoring.findMany({
      where: {
        userId: agent.userId,
        status: "ACTIVE",
        provider: { in: ["BLL", "BNC"] },
      },
      select: {
        id: true,
        provider: true,
        url: true,
        title: true,
        externalId: true,
        processId: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    // Build monitored links for the agent
    const monitoredLinks = monitoredItems.map((item) => ({
      id: item.id,
      portal: item.provider,
      url: item.url,
      label: item.title || item.processId || item.url,
      companyCnpj: null,
      status: "active" as const,
      updatedAt: item.updatedAt.toISOString(),
    }));

    // Determine allowed companies limit based on subscription
    // For now, default to 1 for beta
    const allowedCompaniesLimit = 1;

    return NextResponse.json(
      {
        clientId: user.id,
        clientName: user.companyName || user.name,
        enabled: true,
        allowedCompaniesLimit,
        portals,
        monitoredLinks,
        settings: {
          heartbeatIntervalMs: 60000,
          messagesBatchSize: 50,
          chatPollingEnabled: true,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/agent/config",
      fallbackMessage: "Falha ao buscar configuração.",
    });
  }
}
