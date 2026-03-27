import { isIP } from "node:net";

export function extractRequestClientMetadata(request: Request) {
  const forwardedFor = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((value) => value.trim())
    .filter((value) => isIP(value) > 0);

  const xRealIp = request.headers.get("x-real-ip")?.trim();
  const fallbackIp = xRealIp && isIP(xRealIp) > 0 ? xRealIp : null;

  const ipAddress =
    forwardedFor && forwardedFor.length > 0
      ? forwardedFor[forwardedFor.length - 1]
      : fallbackIp;

  return {
    userAgent: request.headers.get("user-agent"),
    ipAddress
  };
}
