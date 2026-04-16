import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { takeBatchListCloudSessionScreenshot } from "@/src/modules/monitoring-v2/services/batchlist-cloud-session.service";
import { takeComprasGovCloudSessionScreenshot } from "@/src/modules/monitoring-v2/services/comprasgov-cloud-session.service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireCurrentUserForApi(request);
    const { id } = await params;

    let screenshot = await takeComprasGovCloudSessionScreenshot(id);
    if (!screenshot) {
      screenshot = await takeBatchListCloudSessionScreenshot(id);
    }

    if (!screenshot) {
      return new Response("Session not found or not ready", { status: 404 });
    }

    return new Response(new Uint8Array(screenshot), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/monitoring-v2/cloud-session/[id]/screenshot",
      fallbackMessage: "Falha ao capturar screenshot da sessão em nuvem."
    });
  }
}
