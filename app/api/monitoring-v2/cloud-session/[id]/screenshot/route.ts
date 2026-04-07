import { takeComprasGovCloudSessionScreenshot } from "@/src/modules/monitoring-v2/services/comprasgov-cloud-session.service";
import { takeBatchListCloudSessionScreenshot } from "@/src/modules/monitoring-v2/services/batchlist-cloud-session.service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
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
}
