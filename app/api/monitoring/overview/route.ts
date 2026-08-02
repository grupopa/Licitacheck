import { NextResponse } from "next/server";

import { prisma } from "@/server/infra/database/db";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

/**
 * GET /api/monitoring/overview
 * Aggregated endpoint for the monitoring command center.
 * Returns monitor status, metrics, sources, links, and recent messages in a single call.
 */
export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    // Run all queries in parallel
    const [
      devices,
      links,
      messagesAgg,
      recentMessages,
    ] = await Promise.all([
      // Active devices
      prisma.agentDevice.findMany({
        where: { userId: user.id, status: "ACTIVE" },
        select: {
          id: true,
          deviceName: true,
          os: true,
          appVersion: true,
          lastSeenAt: true,
          currentPhase: true,
          portalsStatus: true,
        },
        orderBy: { lastSeenAt: "desc" },
        take: 5,
      }),

      // Monitored links (BLL/BNC)
      prisma.monitoringItem.findMany({
        where: {
          userId: user.id,
          portal: { in: ["bll", "bnc"] },
          status: { not: "ARCHIVED" },
        },
        select: {
          id: true,
          portal: true,
          sourceUrl: true,
          title: true,
          status: true,
          lastCheckedAt: true,
          lastEventAt: true,
          lastSuccessAt: true,
          failureCount: true,
          metadataJson: true,
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),

      // Message aggregates
      prisma.monitoredMessage.groupBy({
        by: ["isHighPriority"],
        where: { userId: user.id },
        _count: { id: true },
      }),

      // Recent high-priority messages only (alerts that mention the client)
      prisma.monitoredMessage.findMany({
        where: {
          userId: user.id,
          isHighPriority: true,
        },
        orderBy: [
          { readAt: { sort: "asc", nulls: "first" } },
          { createdAt: "desc" },
        ],
        take: 10,
        select: {
          id: true,
          portal: true,
          cnpj: true,
          compraId: true,
          sender: true,
          text: true,
          parsedDate: true,
          rawDate: true,
          isHighPriority: true,
          highPriorityReason: true,
          matchedClientCnpj: true,
          matchedClientName: true,
          readAt: true,
          collectedAt: true,
          createdAt: true,
          sourceUrl: true,
        },
      }),
    ]);

    // Count unread separately (simpler than groupBy with readAt)
    const unreadCount = await prisma.monitoredMessage.count({
      where: { userId: user.id, readAt: null },
    });

    // Total messages
    const totalMessages = messagesAgg.reduce((sum, g) => sum + g._count.id, 0);
    const highPriorityMessages = messagesAgg
      .filter((g) => g.isHighPriority)
      .reduce((sum, g) => sum + g._count.id, 0);

    // Determine online status (seen in last 2 minutes)
    const now = Date.now();
    const onlineDevices = devices.filter(
      (d) => d.lastSeenAt && now - new Date(d.lastSeenAt).getTime() < 120_000
    );

    // Build monitor status
    const monitor = {
      devicesTotal: devices.length,
      devicesOnline: onlineDevices.length,
      lastSeenAt: devices[0]?.lastSeenAt || null,
      activeDeviceName: devices[0]?.deviceName || null,
      activeDeviceVersion: devices[0]?.appVersion || null,
      activeDeviceOs: devices[0]?.os || null,
      currentPhase: devices[0]?.currentPhase || null,
    };

    // Build sources
    const bllLinks = links.filter((l) => l.portal === "bll");
    const bncLinks = links.filter((l) => l.portal === "bnc");
    const activeLinks = links.filter((l) => l.status === "ACTIVE" || l.status === "PAUSED");

    // Determine Compras.gov status from device portalsStatus
    let comprasGovStatus = "not_configured";
    let comprasGovLastSync: string | null = null;
    if (devices[0]?.portalsStatus) {
      const ps = devices[0].portalsStatus as any;
      if (ps?.["COMPRAS.GOV.BR"]?.status) {
        comprasGovStatus = ps["COMPRAS.GOV.BR"].status;
      }
      if (ps?.["COMPRAS.GOV.BR"]?.lastSyncAt) {
        comprasGovLastSync = ps["COMPRAS.GOV.BR"].lastSyncAt;
      }
    }

    const sources = [
      {
        id: "comprasgov",
        label: "Compras.gov / Comprasnet",
        status: monitor.devicesOnline > 0 ? comprasGovStatus : "offline",
        activeItems: 0, // Managed by local monitor
        lastSyncAt: comprasGovLastSync,
        lastError: null,
        description: "Configurado no aplicativo local. Monitora mensagens das compras importadas automaticamente.",
      },
      {
        id: "bll",
        label: "BLL Compras",
        status: bllLinks.filter((l) => l.status === "ACTIVE").length > 0 ? "active" : "empty",
        activeLinks: bllLinks.filter((l) => l.status === "ACTIVE").length,
        totalLinks: bllLinks.length,
        lastCheckedAt: bllLinks[0]?.lastCheckedAt || null,
        lastMessageAt: bllLinks[0]?.lastEventAt || null,
        description: "Cadastre links de sessão BLL para acompanhamento pelo monitor local.",
      },
      {
        id: "bnc",
        label: "BNC Compras",
        status: bncLinks.filter((l) => l.status === "ACTIVE").length > 0 ? "active" : "empty",
        activeLinks: bncLinks.filter((l) => l.status === "ACTIVE").length,
        totalLinks: bncLinks.length,
        lastCheckedAt: bncLinks[0]?.lastCheckedAt || null,
        lastMessageAt: bncLinks[0]?.lastEventAt || null,
        description: "Cadastre links de sessão BNC para acompanhamento pelo monitor local.",
      },
    ];

    // Build links list with parsed metadata
    const formattedLinks = links.map((l) => {
      const meta = (l.metadataJson as any) || {};
      return {
        id: l.id,
        portal: l.portal,
        url: l.sourceUrl,
        label: l.title || meta.label || "",
        status: mapLinkStatus(l.status, l.failureCount, l.lastSuccessAt),
        lastCheckedAt: l.lastCheckedAt,
        lastMessageAt: l.lastEventAt,
        lastError: meta.lastError || null,
        companyCnpj: meta.companyCnpj || null,
      };
    });

    // Metrics
    const metrics = {
      totalMessages,
      unreadMessages: unreadCount,
      highPriorityMessages,
      activeSources: sources.filter((s) => s.status !== "empty" && s.status !== "not_configured").length,
      activeLinks: activeLinks.length,
    };

    return NextResponse.json(
      {
        ok: true,
        monitor,
        metrics,
        sources,
        links: formattedLinks,
        recentMessages,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/monitoring/overview",
      fallbackMessage: "Falha ao carregar painel de monitoramento.",
    });
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mapLinkStatus(dbStatus: string, failureCount: number, lastSuccessAt?: Date | null): string {
  switch (dbStatus) {
    case "ACTIVE":
      if (failureCount >= 3) return "error";
      if (failureCount > 0) return "error";
      // If never successfully checked, still waiting for monitor
      if (!lastSuccessAt) return "waiting_agent";
      return "monitoring";
    case "PAUSED":
      return "paused";
    case "ERROR":
      return "error";
    case "EXPIRED":
      return "expired";
    default:
      return "waiting_agent";
  }
}
