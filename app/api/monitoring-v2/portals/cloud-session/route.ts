import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  cancelBatchListPortalCloudSession,
  getBatchListPortalCloudSessionStatus,
  startBatchListPortalCloudSession
} from "@/src/modules/monitoring-v2/services/batchlist-cloud-session.service";

const portalSchema = z.enum(["bll", "bnc"]);
const querySchema = z.object({
  id: z.string().trim().optional(),
  portal: portalSchema
});
const postSchema = z.object({
  portal: portalSchema,
  email: z.string().trim().optional(),
  password: z.string().trim().optional()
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
    const body = postSchema.parse(await request.json());

    const result = await startBatchListPortalCloudSession({
      userId: user.id,
      portal: body.portal,
      credentials: body.email && body.password
        ? { email: body.email, password: body.password }
        : undefined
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
      route: "POST /api/monitoring-v2/portals/cloud-session",
      fallbackMessage: "Falha ao iniciar sessão em nuvem do portal."
    });
  }
}

export async function GET(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const parsedUrl = new URL(request.url);
    const query = querySchema.parse({
      id: parsedUrl.searchParams.get("id") ?? undefined,
      portal: parsedUrl.searchParams.get("portal")
    });

    const result = getBatchListPortalCloudSessionStatus({
      userId: user.id,
      portal: query.portal,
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
      route: "GET /api/monitoring-v2/portals/cloud-session",
      fallbackMessage: "Falha ao consultar sessão em nuvem do portal."
    });
  }
}

export async function DELETE(request: Request) {
  try {
    ensureEnabled();
    const user = await requireCurrentUserForApi(request);
    const parsedUrl = new URL(request.url);
    const query = querySchema.parse({
      id: parsedUrl.searchParams.get("id") ?? undefined,
      portal: parsedUrl.searchParams.get("portal")
    });

    const result = await cancelBatchListPortalCloudSession({
      userId: user.id,
      portal: query.portal,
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
      route: "DELETE /api/monitoring-v2/portals/cloud-session",
      fallbackMessage: "Falha ao encerrar sessão em nuvem do portal."
    });
  }
}
