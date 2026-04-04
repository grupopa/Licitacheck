import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { createMonitoringItem, listMonitoringItems, patchMonitoringItem, removeMonitoringItem } from "@/src/modules/monitoring-v2/services/monitoring-item.service";
import { loadUserContext } from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const listQuerySchema = z.object({
  status: z.enum(["ALL", "ACTIVE", "PAUSED", "ERROR", "EXPIRED", "ARCHIVED"]).default("ALL"),
  portal: z.string().trim().optional()
});

const createSchema = z.object({
  sourceUrl: z.string().trim().min(1),
  portalId: z.string().trim().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  alertChannels: z.array(z.enum(["INAPP", "EMAIL", "WHATSAPP"])).max(3).optional(),
  matchKeywords: z.array(z.string().trim().min(2).max(120)).max(30).optional(),
  title: z.string().trim().optional(),
  description: z.string().trim().optional()
});

const patchSchema = z.object({
  id: z.string().trim().min(1),
  status: z.enum(["ACTIVE", "PAUSED", "ERROR", "EXPIRED", "ARCHIVED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  alertChannels: z.array(z.enum(["INAPP", "EMAIL", "WHATSAPP"])).max(3).optional()
});

const deleteSchema = z.object({
  id: z.string().trim().min(1)
});

function ensureEnabled() {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new Error("MONITORING_DISABLED");
  }
}

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const url = new URL(request.url);
    const query = listQuerySchema.parse({
      status: url.searchParams.get("status") || "ALL",
      portal: url.searchParams.get("portal") || undefined
    });
    const items = await listMonitoringItems({
      userId: user.id,
      status: query.status,
      portal: query.portal
    });

    return NextResponse.json(
      {
        items
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error:
        error instanceof Error && error.message === "MONITORING_DISABLED"
          ? new Error("Monitoramento desabilitado.")
          : error,
      route: "GET /api/monitoring-v2/items",
      fallbackMessage: "Falha ao carregar itens monitorados."
    });
  }
}

export async function POST(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = createSchema.parse(await request.json());
    const userContext = await loadUserContext(user.id);
    const itemId = await createMonitoringItem({
      userId: user.id,
      sourceUrl: body.sourceUrl,
      portalId: body.portalId,
      priority: body.priority,
      alertChannels: body.alertChannels,
      matchKeywords: body.matchKeywords,
      title: body.title,
      description: body.description,
      userContext
    });

    return NextResponse.json(
      {
        ok: true,
        itemId
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error:
        error instanceof Error && error.message === "MONITORING_DISABLED"
          ? new Error("Monitoramento desabilitado.")
          : error,
      route: "POST /api/monitoring-v2/items",
      fallbackMessage: "Falha ao cadastrar item de monitoramento."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = patchSchema.parse(await request.json());

    await patchMonitoringItem({
      userId: user.id,
      itemId: body.id,
      status: body.status,
      priority: body.priority,
      alertChannels: body.alertChannels
    });

    return NextResponse.json(
      {
        ok: true
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error:
        error instanceof Error && error.message === "MONITORING_DISABLED"
          ? new Error("Monitoramento desabilitado.")
          : error,
      route: "PATCH /api/monitoring-v2/items",
      fallbackMessage: "Falha ao atualizar item de monitoramento."
    });
  }
}

export async function DELETE(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = deleteSchema.parse(await request.json());

    await removeMonitoringItem({
      userId: user.id,
      itemId: body.id
    });

    return NextResponse.json(
      {
        ok: true
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error:
        error instanceof Error && error.message === "MONITORING_DISABLED"
          ? new Error("Monitoramento desabilitado.")
          : error,
      route: "DELETE /api/monitoring-v2/items",
      fallbackMessage: "Falha ao remover item de monitoramento."
    });
  }
}
