import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import {
  ingestMonitoringEvents,
  listMonitoringEvents,
  markMonitoringEventsAsRead
} from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(80),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  portal: z.string().trim().optional()
});

const patchSchema = z
  .object({
    eventId: z.string().trim().optional(),
    markAll: z.boolean().optional().default(false),
    portal: z.string().trim().optional()
  })
  .superRefine((data, context) => {
    if (!data.markAll && !data.eventId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["eventId"],
        message: "Informe um evento para marcar como lido ou use markAll=true."
      });
    }
  });

const ingestEventSchema = z.object({
  source: z.enum(["api", "email", "session"]),
  portal: z.string().trim().min(1),
  eventType: z.enum(["chat", "status", "notification", "email"]),
  monitoringItemId: z.string().trim().optional(),
  title: z.string().trim().optional(),
  description: z.string().trim().optional(),
  message: z.string().trim().min(1),
  normalizedMessage: z.string().trim().optional(),
  detectedCompany: z.boolean().optional(),
  detectedBy: z.enum(["cnpj", "name", "keyword", "unknown"]).optional(),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  processId: z.string().trim().optional(),
  item: z.string().trim().optional(),
  sourceUrl: z.string().trim().optional(),
  externalEventId: z.string().trim().optional(),
  timestamp: z.string().trim().optional(),
  rawData: z.unknown().optional()
});

const ingestSchema = z.object({
  includeNonMatched: z.boolean().optional(),
  events: z.array(ingestEventSchema).min(1).max(500)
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
    const query = querySchema.parse({
      page: url.searchParams.get("page"),
      pageSize: url.searchParams.get("pageSize"),
      severity: url.searchParams.get("severity") || undefined,
      portal: url.searchParams.get("portal") || undefined
    });

    const result = await listMonitoringEvents({
      userId: user.id,
      page: query.page,
      pageSize: query.pageSize,
      severity: query.severity,
      portal: query.portal
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error: error instanceof Error && error.message === "MONITORING_DISABLED" ? new Error("Monitoramento desabilitado.") : error,
      route: "GET /api/monitoring-v2/events",
      fallbackMessage: "Falha ao listar eventos de monitoramento."
    });
  }
}

export async function POST(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = ingestSchema.parse(await request.json());

    const result = await ingestMonitoringEvents({
      userId: user.id,
      includeNonMatched: body.includeNonMatched,
      events: body.events as UnifiedEvent[]
    });

    return NextResponse.json(
      {
        ok: true,
        result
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
      route: "POST /api/monitoring-v2/events",
      fallbackMessage: "Falha ao processar eventos de monitoramento."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = patchSchema.parse(await request.json().catch(() => ({})));

    const result = await markMonitoringEventsAsRead({
      userId: user.id,
      eventId: body.markAll ? undefined : body.eventId,
      portal: body.markAll ? body.portal : undefined
    });

    return NextResponse.json(
      {
        ok: true,
        result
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
      route: "PATCH /api/monitoring-v2/events",
      fallbackMessage: "Falha ao atualizar eventos de monitoramento."
    });
  }
}
