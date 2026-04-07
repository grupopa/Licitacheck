import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  cancelComprasGovCloudSession,
  getComprasGovCloudSessionStatus,
  startComprasGovCloudSession
} from "@/src/modules/monitoring-v2/services/comprasgov-cloud-session.service";

const querySchema = z.object({
  id: z.string().trim().optional()
});

function ensureEnabled() {
  if (!serverEnv.MONITORING_V2_ENABLED) {
    throw new Error("MONITORING_DISABLED");
  }
}

export const dynamic = "force-dynamic";

const postSchema = z.object({
  cpf: z.string().trim().optional(),
  password: z.string().trim().optional()
});

export async function POST(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const body = postSchema.parse(await request.json().catch(() => ({})));

    const result = await startComprasGovCloudSession({
      userId: user.id,
      credentials:
        body.cpf && body.password ? { cpf: body.cpf, password: body.password } : undefined
    });

    return NextResponse.json(
      {
        ...result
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
      route: "POST /api/monitoring-v2/comprasgov/cloud-session",
      fallbackMessage: "Falha ao iniciar sessao em nuvem do Compras.gov."
    });
  }
}

export async function GET(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const parsedUrl = new URL(request.url);
    const query = querySchema.parse({
      id: parsedUrl.searchParams.get("id") ?? undefined
    });

    const result = getComprasGovCloudSessionStatus({
      userId: user.id,
      sessionId: query.id
    });

    return NextResponse.json(
      {
        ...result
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
      route: "GET /api/monitoring-v2/comprasgov/cloud-session",
      fallbackMessage: "Falha ao consultar sessao em nuvem do Compras.gov."
    });
  }
}

export async function DELETE(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const parsedUrl = new URL(request.url);
    const query = querySchema.parse({
      id: parsedUrl.searchParams.get("id") ?? undefined
    });

    const result = await cancelComprasGovCloudSession({
      userId: user.id,
      sessionId: query.id
    });

    return NextResponse.json(
      {
        ...result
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
      route: "DELETE /api/monitoring-v2/comprasgov/cloud-session",
      fallbackMessage: "Falha ao encerrar sessao em nuvem do Compras.gov."
    });
  }
}
