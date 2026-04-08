import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  runMonitoringOrchestrator,
  saveComprasGovSessionCapture
} from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

const captureSchema = z.object({
  captchaToken: z.string().trim().min(1).max(4_096).optional(),
  cookie: z.string().trim().max(24_000).optional(),
  baseUrl: z.string().trim().url().optional(),
  referer: z.string().trim().url().optional(),
  xVersionNumber: z.string().trim().max(32).optional(),
  xDevicePlatform: z.string().trim().max(32).optional(),
  sourceUrl: z.string().trim().url().optional()
});

function ensureEnabled() {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new Error("MONITORING_DISABLED");
  }
}

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = captureSchema.parse(await request.json());

    const captured = await saveComprasGovSessionCapture({
      userId: user.id,
      captchaToken: body.captchaToken,
      cookie: body.cookie,
      baseUrl: body.baseUrl,
      referer: body.referer,
      xVersionNumber: body.xVersionNumber,
      xDevicePlatform: body.xDevicePlatform,
      sourceUrl: body.sourceUrl
    });

    void runMonitoringOrchestrator({
      userId: user.id,
      portal: "comprasgov",
      maxEvents: 200
    }).catch(() => null);

    return NextResponse.json(
      {
        ok: true,
        connection: captured.connection,
        capture: captured.capture,
        monitoringStarted: true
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
      route: "POST /api/monitoring-v2/comprasgov/session-capture",
      fallbackMessage: "Falha ao capturar sessao automatica do Compras.gov."
    });
  }
}
