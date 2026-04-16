const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function safeOriginFromUrl(value: string | null) {
  if (!value) {
    return null;
  }

  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function normalizeOrigin(value: string) {
  try {
    const origin = new URL(value).origin;
    const { hostname, port, protocol } = new URL(origin);
    return {
      origin,
      protocol,
      hostKey: `${hostname}:${port || (protocol === "https:" ? "443" : "80")}`
    };
  } catch {
    return null;
  }
}

export function isMutationMethod(method: string) {
  return MUTATION_METHODS.has(method.toUpperCase());
}

export function hasTrustedRequestOrigin(input: {
  requestOrigin: string | null;
  requestReferer: string | null;
  allowedOrigins: string[];
  secFetchSite?: string | null;
}) {
  const allowedOrigins = input.allowedOrigins
    .map((value) => normalizeOrigin(value))
    .filter((value): value is NonNullable<ReturnType<typeof normalizeOrigin>> => Boolean(value));

  const requestOrigin = safeOriginFromUrl(input.requestOrigin);

  if (requestOrigin) {
    const normalizedRequestOrigin = normalizeOrigin(requestOrigin);

    if (!normalizedRequestOrigin) {
      return false;
    }

    return allowedOrigins.some(
      (allowed) =>
        allowed.origin === normalizedRequestOrigin.origin ||
        allowed.hostKey === normalizedRequestOrigin.hostKey
    );
  }

  const requestRefererOrigin = safeOriginFromUrl(input.requestReferer);

  if (requestRefererOrigin) {
    const normalizedRequestRefererOrigin = normalizeOrigin(requestRefererOrigin);

    if (!normalizedRequestRefererOrigin) {
      return false;
    }

    return allowedOrigins.some(
      (allowed) =>
        allowed.origin === normalizedRequestRefererOrigin.origin ||
        allowed.hostKey === normalizedRequestRefererOrigin.hostKey
    );
  }

  const secFetchSite = input.secFetchSite?.toLowerCase();

  if (!secFetchSite) {
    return false;
  }

  return secFetchSite === "same-origin" || secFetchSite === "same-site" || secFetchSite === "none";
}

export function buildContentSecurityPolicy(isProduction: boolean) {
  const mapTileSources = [
    "https://*.tile.openstreetmap.org",
    "https://*.basemaps.cartocdn.com",
    "https://server.arcgisonline.com"
  ].join(" ");
  const stripeScriptSources = ["https://js.stripe.com"].join(" ");
  const stripeFrameSources = [
    "https://js.stripe.com",
    "https://hooks.stripe.com",
    "https://checkout.stripe.com"
  ].join(" ");
  const stripeConnectSources = [
    "https://api.stripe.com",
    "https://r.stripe.com",
    "https://m.stripe.network"
  ].join(" ");
  const stripeImageSources = ["https://q.stripe.com"].join(" ");

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "object-src 'none'",
    `img-src 'self' data: blob: ${mapTileSources} ${stripeImageSources}`,
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self' 'unsafe-inline' ${stripeScriptSources}`,
    `connect-src 'self' ${mapTileSources} ${stripeConnectSources}`,
    `frame-src 'self' ${stripeFrameSources}`,
    "media-src 'self' blob:"
  ];

  if (isProduction) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

export function getSecurityHeaders(isProduction: boolean) {
  const headers = new Headers();

  headers.set("Content-Security-Policy", buildContentSecurityPolicy(isProduction));
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");

  if (isProduction) {
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  }

  return headers;
}
