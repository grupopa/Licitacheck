import { createEndpointHandler, type LoggerTransport } from "@restatedev/restate-sdk/fetch";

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
function parseRestateIdentityKeys() {
  return (process.env.RESTATE_IDENTITY_KEYS ?? "")
    .split(/[,;\n]+/g)
    .map((key) => key.trim())
    .filter(Boolean);
}

const identityKeys = parseRestateIdentityKeys();
const suppressUnsignedRequestBuildWarning =
  process.env.ALLOW_BUILD_WITHOUT_DATABASE_URL === "true" && identityKeys.length === 0;

const restateLogger: LoggerTransport = (metadata, message, ...optionalParams) => {
  const text = typeof message === "string" ? message : "";

  if (
    suppressUnsignedRequestBuildWarning &&
    text.includes("Accepting requests without validating request signatures")
  ) {
    return;
  }

  const prefix = `[restate] ${metadata.level}:`;
  const log = console[metadata.level] ?? console.log;
  log(prefix, message, ...optionalParams);
};

const handler = createEndpointHandler({
  services: [...allServices],
  identityKeys,
  logger: restateLogger,
});

async function handleRequest(request: Request): Promise<Response> {
  return handler(request);
}

export const GET = handleRequest;
export const POST = handleRequest;
