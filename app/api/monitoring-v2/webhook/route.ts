import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { buildWebhookEvents, pushApiWebhookEvents } from "@/src/modules/monitoring-v2/providers/api.provider";
import { ingestMonitoringEvents } from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const webhookBodySchema = z.object({
  userId: z.string().trim().min(1),
  portal: z.string().trim().min(1),
  events: z
    .array(
      z.object({
        message: z.string().trim().min(1),
        eventType: z.enum(["chat", "status", "notification"]).optional(),
        processId: z.string().trim().optional(),
        item: z.string().trim().optional(),
        timestamp: z.string().trim().optional(),
        rawData: z.unknown().optional()
      })
    )
    .min(1)
    .max(500)
});

function isAuthorized(request: Request) {
  const configuredSecret = serverEnv.MONITORING_WEBHOOK_SECRET?.trim() || serverEnv.CRON_SECRET?.trim();
  if (!configuredSecret) {
    return false;
  }

  const receivedSecret = request.headers.get("x-monitoring-secret")?.trim();
  if (!receivedSecret) {
    return false;
  }

  const expected = Buffer.from(configuredSecret, "utf8");
  const received = Buffer.from(receivedSecret, "utf8");
  if (expected.length !== received.length) {
    return false;
  }

  return timingSafeEqual(expected, received);
}

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!serverEnv.MONITORING_V2_ENABLED) {
      return NextResponse.json(
        {
          error: "Monitoramento desabilitado.",
          code: "MONITORING_DISABLED"
        },
        { status: 404 }
      );
    }

    if (!isAuthorized(request)) {
      return NextResponse.json(
        {
          error: "Nao autorizado.",
          code: "UNAUTHORIZED"
        },
        { status: 403 }
      );
    }

    const body = webhookBodySchema.parse(await request.json());
    const events = buildWebhookEvents({
      portal: body.portal,
      events: body.events
    });

    pushApiWebhookEvents({
      userId: body.userId,
      portal: body.portal,
      events: body.events
    });

    const ingestResult = await ingestMonitoringEvents({
      userId: body.userId,
      events,
      includeNonMatched: true
    });

    return NextResponse.json(
      {
        ok: true,
        received: body.events.length,
        ingestResult
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/monitoring-v2/webhook",
      fallbackMessage: "Falha ao processar webhook de monitoramento."
    });
  }
}
