import { createEndpointHandler } from "@restatedev/restate-sdk/fetch";

import { allServices } from "@/server/restate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Restate fetch handler for Next.js App Router.
 *
 * This route acts as the bridge between the Restate server and the
 * service handlers defined in /server/restate/workflows/.
 *
 * The Restate server sends invocations to this endpoint, which then
 * dispatches them to the appropriate service handler.
 *
 * Deploy URL pattern: https://<app-domain>/api/restate/<service>/<handler>
 */
const handler = createEndpointHandler({
  services: [...allServices],
});

async function handleRequest(request: Request): Promise<Response> {
  return handler(request);
}

export const GET = handleRequest;
export const POST = handleRequest;
