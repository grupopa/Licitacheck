import { sendComprasGovCloudSessionInput } from "@/src/modules/monitoring-v2/services/comprasgov-cloud-session.service";
import { sendBatchListCloudSessionInput } from "@/src/modules/monitoring-v2/services/batchlist-cloud-session.service";

type InputPayload =
  | { type: "click"; x: number; y: number }
  | { type: "key"; key: string }
  | { type: "scroll"; x: number; y: number; deltaY: number };

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  let payload: InputPayload;
  try {
    payload = (await request.json()) as InputPayload;
  } catch {
    return new Response("Invalid body", { status: 400 });
  }

  await sendComprasGovCloudSessionInput(id, payload).catch(() => null);
  await sendBatchListCloudSessionInput(id, payload).catch(() => null);

  return new Response("ok");
}
