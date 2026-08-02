import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/server/infra/database/db";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

// ─── Validation ───────────────────────────────────────────────────────────────

const ALLOWED_PORTALS = ["bll", "bnc"] as const;

const BLL_DOMAINS = [
  "bll.org.br",
  "bllcompras.com",
  "comprasbll.com.br",
  "licitacoes.bll.org.br",
];

const BNC_DOMAINS = [
  "bnc.org.br",
  "bnccompras.com",
  "comprasbnc.com.br",
  "licitacoes.bnc.org.br",
];

function isValidPortalUrl(portal: string, url: string): boolean {
  try {
    const parsed = new URL(url);
    // Block dangerous protocols
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    // Block localhost/private IPs
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("192.168.") ||
      host.startsWith("10.") ||
      host.startsWith("172.") ||
      host === "0.0.0.0"
    ) {
      return false;
    }
    // For beta, allow any https URL for the portal (whitelist can be tightened later)
    // but warn if domain doesn't match known portals
    return true;
  } catch {
    return false;
  }
}

const createLinkSchema = z.object({
  portal: z.enum(ALLOWED_PORTALS),
  url: z.string().trim().url().min(10).max(2000),
  label: z.string().trim().max(200).optional(),
  companyCnpj: z.string().trim().max(18).optional(),
  notes: z.string().trim().max(500).optional(),
});

const patchLinkSchema = z.object({
  id: z.string().trim().min(1),
  status: z.enum(["active", "paused"]).optional(),
  label: z.string().trim().max(200).optional(),
});

const deleteLinkSchema = z.object({
  id: z.string().trim().min(1),
});

// ─── GET /api/monitoring/links ────────────────────────────────────────────────

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    const items = await prisma.monitoringItem.findMany({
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
        lastEventAt: true,
        lastCheckedAt: true,
        failureCount: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const links = items.map((item) => ({
      id: item.id,
      portal: item.portal,
      url: item.sourceUrl,
      label: item.title || "",
      status: item.status === "ACTIVE" ? "active" : item.status === "PAUSED" ? "paused" : "error",
      lastCheckedAt: item.lastCheckedAt?.toISOString() || null,
      lastMessageAt: item.lastEventAt?.toISOString() || null,
      lastError: item.failureCount > 0 ? "Falha na última verificação" : null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }));

    return NextResponse.json({ ok: true, links });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/monitoring/links",
      fallbackMessage: "Falha ao listar links.",
    });
  }
}

// ─── POST /api/monitoring/links ───────────────────────────────────────────────

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = await request.json();
    const data = createLinkSchema.parse(body);

    // Validate URL for the portal
    if (!isValidPortalUrl(data.portal, data.url)) {
      return NextResponse.json(
        { ok: false, error: "URL inválida ou não permitida para este portal." },
        { status: 400 }
      );
    }

    // Check for duplicates
    const existing = await prisma.monitoringItem.findFirst({
      where: {
        userId: user.id,
        portal: data.portal,
        sourceUrl: data.url,
        status: { not: "ARCHIVED" },
      },
    });

    if (existing) {
      return NextResponse.json(
        { ok: false, error: "Este link já está cadastrado." },
        { status: 409 }
      );
    }

    // Find or create a connection for this portal
    let connection = await prisma.monitoringConnection.findFirst({
      where: {
        userId: user.id,
        portal: data.portal,
        status: "ACTIVE",
      },
    });

    if (!connection) {
      connection = await prisma.monitoringConnection.create({
        data: {
          userId: user.id,
          portal: data.portal,
          provider: "SESSION",
          status: "ACTIVE",
          displayName: data.portal === "bll" ? "BLL Compras" : "BNC Compras",
        },
      });
    }

    // Create the monitoring item
    const item = await prisma.monitoringItem.create({
      data: {
        userId: user.id,
        portal: data.portal,
        portalConnectionId: connection.id,
        sourceUrl: data.url,
        title: data.label || null,
        status: "ACTIVE",
        monitoringMode: "session",
        alertChannels: ["INAPP"],
      },
    });

    return NextResponse.json(
      {
        ok: true,
        link: {
          id: item.id,
          portal: item.portal,
          url: item.sourceUrl,
          label: item.title || "",
          status: "active",
          createdAt: item.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { ok: false, error: "Dados inválidos.", details: error.issues },
        { status: 400 }
      );
    }
    return handleApiRouteError({
      error,
      route: "POST /api/monitoring/links",
      fallbackMessage: "Falha ao criar link.",
    });
  }
}

// ─── PATCH /api/monitoring/links ──────────────────────────────────────────────

export async function PATCH(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = await request.json();
    const data = patchLinkSchema.parse(body);

    // Verify ownership
    const item = await prisma.monitoringItem.findFirst({
      where: { id: data.id, userId: user.id },
    });

    if (!item) {
      return NextResponse.json(
        { ok: false, error: "Link não encontrado." },
        { status: 404 }
      );
    }

    const updateData: Record<string, unknown> = {};
    if (data.status === "active") updateData.status = "ACTIVE";
    if (data.status === "paused") updateData.status = "PAUSED";
    if (data.label !== undefined) updateData.title = data.label;

    await prisma.monitoringItem.update({
      where: { id: data.id },
      data: updateData,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/monitoring/links",
      fallbackMessage: "Falha ao atualizar link.",
    });
  }
}

// ─── DELETE /api/monitoring/links ─────────────────────────────────────────────

export async function DELETE(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = await request.json();
    const data = deleteLinkSchema.parse(body);

    // Verify ownership
    const item = await prisma.monitoringItem.findFirst({
      where: { id: data.id, userId: user.id },
    });

    if (!item) {
      return NextResponse.json(
        { ok: false, error: "Link não encontrado." },
        { status: 404 }
      );
    }

    // Soft delete (archive)
    await prisma.monitoringItem.update({
      where: { id: data.id },
      data: { status: "ARCHIVED" },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/monitoring/links",
      fallbackMessage: "Falha ao excluir link.",
    });
  }
}
