import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  listMonitoringConnections,
  removeMonitoringConnection,
  upsertMonitoringConnection
} from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const upsertSchema = z.object({
  portal: z.string().trim().min(1),
  provider: z.enum(["API", "EMAIL", "SESSION"]),
  status: z
    .enum([
      "ACTIVE",
      "PAUSED",
      "ERROR",
      "EXPIRED",
      "DISCONNECTED",
      "ATTENTION_REQUIRED"
    ])
    .default("ACTIVE"),
  config: z.record(z.string(), z.unknown()).optional()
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
    const items = await listMonitoringConnections(user.id);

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
      error: error instanceof Error && error.message === "MONITORING_DISABLED" ? new Error("Monitoramento desabilitado.") : error,
      route: "GET /api/monitoring-v2/connections",
      fallbackMessage: "Falha ao carregar conexoes do monitoramento."
    });
  }
}

export async function POST(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = upsertSchema.parse(await request.json());

    const connection = await upsertMonitoringConnection({
      userId: user.id,
      portal: body.portal,
      provider: body.provider,
      status: body.status,
      config: body.config
    });

    return NextResponse.json(
      {
        ok: true,
        connection
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error: error instanceof Error && error.message === "MONITORING_DISABLED" ? new Error("Monitoramento desabilitado.") : error,
      route: "POST /api/monitoring-v2/connections",
      fallbackMessage: "Falha ao salvar conexao do monitoramento."
    });
  }
}

export async function DELETE(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = deleteSchema.parse(await request.json());

    await removeMonitoringConnection({
      userId: user.id,
      id: body.id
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
      error: error instanceof Error && error.message === "MONITORING_DISABLED" ? new Error("Monitoramento desabilitado.") : error,
      route: "DELETE /api/monitoring-v2/connections",
      fallbackMessage: "Falha ao remover conexao do monitoramento."
    });
  }
}
