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

export function buildContentSecurityPolicy(isProduction: boolean, nonce?: string) {
  // When a nonce is provided: use 'nonce-...' + 'strict-dynamic'.
  // 'strict-dynamic' causes modern browsers to ignore 'unsafe-inline' and
  // the host allowlist, trusting only nonce-approved scripts and their
  // dynamically-loaded children. 'unsafe-inline' is kept as fallback for
  // browsers that predate 'strict-dynamic' support.
  const unsafeEval = isProduction ? "" : " 'unsafe-eval'";
  const scriptSrc = nonce
    ? `'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'${unsafeEval} https://js.stripe.com`
    : `'self' 'unsafe-inline'${unsafeEval} https://js.stripe.com`;

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "object-src 'none'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' https://fonts.gstatic.com data:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `script-src ${scriptSrc}`,
    `connect-src 'self' https:${isProduction ? "" : " ws: wss:"}`,
    "frame-src 'self' blob: https:",
    "worker-src 'self' blob:",
    "media-src 'self' blob:"
  ];

  if (isProduction) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

export type SecurityHeaderEntry = {
  key: string;
  value: string;
};

export function getSecurityHeaderEntries(isProduction: boolean): SecurityHeaderEntry[] {
  const entries: SecurityHeaderEntry[] = [
    {
      key: "Content-Security-Policy",
      value: buildContentSecurityPolicy(isProduction)
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin"
    },
    {
      key: "X-Content-Type-Options",
      value: "nosniff"
    },
    {
      key: "X-Frame-Options",
      value: "DENY"
    },
    {
      key: "Permissions-Policy",
      value:
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=()"
    },
    {
      key: "Cross-Origin-Opener-Policy",
      value: "same-origin"
    },
    {
      key: "Cross-Origin-Resource-Policy",
      value: "same-origin"
    }
  ];

  if (isProduction) {
    entries.push({
      key: "Strict-Transport-Security",
      value: "max-age=31536000; includeSubDomains; preload"
    });
  }

  return entries;
}

export function getSecurityHeaders(isProduction: boolean) {
  const headers = new Headers();

  for (const { key, value } of getSecurityHeaderEntries(isProduction)) {
    headers.set(key, value);
  }

  return headers;
}
