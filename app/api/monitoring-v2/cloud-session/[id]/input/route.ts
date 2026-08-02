import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { sendBatchListCloudSessionInput } from "@/src/modules/monitoring-v2/services/batchlist-cloud-session.service";
import { sendComprasGovCloudSessionInput } from "@/src/modules/monitoring-v2/services/comprasgov-cloud-session.service";

const inputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("click"), x: z.number(), y: z.number() }),
  z.object({ type: z.literal("key"), key: z.string() }),
  z.object({ type: z.literal("scroll"), x: z.number(), y: z.number(), deltaY: z.number() })
]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireCurrentUserForApi(request);
    const { id } = await params;
    const payload = inputSchema.parse(await request.json());

    const results = await Promise.allSettled([
      sendComprasGovCloudSessionInput(id, payload),
      sendBatchListCloudSessionInput(id, payload)
    ]);

    const errors = results
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => r.reason);

    if (errors.length > 0) {
      logger.error("[cloud-session/input] Errors sending input:", { errors });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/monitoring-v2/cloud-session/[id]/input",
      fallbackMessage: "Falha ao enviar input para a sessão em nuvem."
    });
  }
}
