import { getComprasGovCloudSessionById } from "@/src/modules/monitoring-v2/services/comprasgov-cloud-session.service";
import { getBatchListCloudSessionById } from "@/src/modules/monitoring-v2/services/batchlist-cloud-session.service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const status =
    getComprasGovCloudSessionById(id) ?? getBatchListCloudSessionById(id);

  if (!status) {
    return Response.json({ status: "NOT_FOUND" });
  }

  return Response.json({ status });
}
