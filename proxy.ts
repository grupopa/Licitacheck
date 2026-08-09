import { randomBytes } from "node:crypto";

const REQUEST_ID_HEADER = "X-Request-Id";

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  buildContentSecurityPolicy,
  getSecurityHeaderEntries,
  hasTrustedRequestOrigin,
  isMutationMethod
} from "@/lib/security/http-security";

const isProduction =
  process.env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_HTTP !== "true";

const DEFAULT_BASE_URL = "http://localhost:3000";
const APEX_HOSTNAME = "licitacheck.com.br";
const CANONICAL_WWW_HOSTNAME = "www.licitacheck.com.br";
const PUBLIC_FILE_REGEX = /\/[^/?]+\.[a-z0-9]+$/i;
const PUBLIC_SITE_PATHS = new Set([
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/verify-email",
  "/reset-password",
  "/pricing",
  "/contato",
  "/termos",
  "/termos-de-uso",
  "/privacidade",
  "/politica-de-privacidade"
]);

function applySecurityHeaders(response: NextResponse, nonce?: string) {
  for (const { key, value } of getSecurityHeaderEntries(isProduction)) {
    if (key === "Content-Security-Policy" && nonce) {
      response.headers.set(key, buildContentSecurityPolicy(isProduction, nonce));
    } else {
      response.headers.set(key, value);
    }
  }

  return response;
}

function parseHostname(rawHost: string | null) {
  if (!rawHost) {
    return null;
  }

  const firstHost = rawHost.split(",")[0]?.trim().toLowerCase();

  if (!firstHost) {
    return null;
  }

  try {
    return new URL(`http://${firstHost}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function parseBaseUrl(input: string | undefined, fallback: string) {
  try {
    return new URL(input || fallback);
  } catch {
    return new URL(fallback);
  }
}

function isLocalhostLikeUrl(value: URL) {
  return isLocalHostname(value.hostname);
}

function resolveRuntimeBaseUrl(base: URL, request: NextRequest) {
  if (!isLocalhostLikeUrl(base)) {
    return base;
  }

  const requestHostname = getRequestHostname(request);

  if (!requestHostname || isLocalHostname(requestHostname)) {
    return base;
  }

  const runtimeBase = new URL(request.url);
  runtimeBase.pathname = "/";
  runtimeBase.search = "";
  runtimeBase.hash = "";
  return runtimeBase;
}

function isLocalHostname(hostname: string) {
  const normalized = hostname.toLowerCase().trim();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "0.0.0.0";
}

function isPrivateIpv4Hostname(hostname: string) {
  const normalized = hostname.trim();
  return /^(10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.(?:\d{1,3})\.(?:\d{1,3})|172\.(?:1[6-9]|2\d|3[0-1])\.(?:\d{1,3})\.(?:\d{1,3}))$/.test(
    normalized
  );
}

function isAdminHostname(hostname: string) {
  return hostname.startsWith("admin.");
}

function resolveAdminPortalBaseUrl(appAuthBase: URL) {
  const configured = process.env.APP_ADMIN_BASE_URL?.trim();

  if (configured) {
    return parseBaseUrl(configured, appAuthBase.toString());
  }

  const derived = new URL(appAuthBase.toString());
  const hostname = derived.hostname.toLowerCase().trim();

  if (isLocalHostname(hostname) || isAdminHostname(hostname)) {
    return derived;
  }

  // For app subdomain setups (app.example.com), admin should be admin.example.com
  // and not admin.app.example.com.
  if (hostname.startsWith("app.")) {
    derived.hostname = `admin.${hostname.slice(4)}`;
    return derived;
  }

  derived.hostname = `admin.${hostname}`;
  return derived;
}

const PUBLIC_SITE_BASE = parseBaseUrl(process.env.APP_BASE_URL, DEFAULT_BASE_URL);
const APP_AUTH_BASE = parseBaseUrl(process.env.APP_AUTH_BASE_URL, PUBLIC_SITE_BASE.toString());
const ADMIN_PORTAL_BASE = resolveAdminPortalBaseUrl(APP_AUTH_BASE);

function getRequestHostname(request: NextRequest) {
  return parseHostname(request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
}

function normalizePathname(pathname: string) {
  if (pathname === "/") {
    return pathname;
  }

  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

function isPublicSitePath(pathname: string) {
  if (PUBLIC_SITE_PATHS.has(pathname)) {
    return true;
  }

  return pathname.startsWith("/verify-email/") || pathname.startsWith("/reset-password/");
}

function isAdminRoutePath(pathname: string) {
  return pathname === "/admin-login" || pathname.startsWith("/admin/");
}

function isAllowedAdminPortalPath(pathname: string) {
  if (pathname === "/admin-login" || pathname.startsWith("/admin-login/")) {
    return true;
  }

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return true;
  }

  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
    return true;
  }

  if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) {
    return true;
  }

  if (PUBLIC_FILE_REGEX.test(pathname)) {
    return true;
  }

  return false;
}

const CRON_PROTECTED_API_PATHS = new Set([
  "/api/agenda/immediate-reminders",
  "/api/agenda/reminders",
  "/api/cron/catalog-sync",
  "/api/cron/licitar-digital",
  "/api/opportunities/bidding/automation",
  "/api/opportunities/cleanup",
  "/api/radar/daily",
  "/api/radar/digest",
  "/api/radar/document-validity-alerts",
  "/api/radar/opportunity-email",
  "/api/radar/sync",
  "/api/cron/radar-sync",
  "/api/cron/radar-sync-health",
  "/api/cron/precarga-pncp",
  "/api/cron/instar-sync",
  "/api/cron/elmar-sync"
]);

function isCronProtectedApiPath(pathname: string) {
  return CRON_PROTECTED_API_PATHS.has(pathname);
}

function shouldBypassDomainRouting(pathname: string) {
  if (pathname.startsWith("/api/") || pathname === "/api") {
    return true;
  }

  if (pathname.startsWith("/_next/")) {
    return true;
  }

  if (pathname === "/favicon.ico" || pathname === "/robots.txt" || pathname === "/sitemap.xml") {
    return true;
  }

  return PUBLIC_FILE_REGEX.test(pathname);
}

function buildHostRedirectUrl(base: URL, pathname: string, search: string) {
  const url = new URL(pathname, base);
  url.search = search;
  return url;
}

function collectAllowedOrigins(request: NextRequest) {
  const origins = new Set<string>();

  if (PUBLIC_SITE_BASE) {
    origins.add(PUBLIC_SITE_BASE.origin);
  }

  // Permite acesso via domínios customizados (como o principal app.licitacheck.com.br)
  origins.add("https://app.licitacheck.com.br");
  origins.add("https://www.licitacheck.com.br");
  origins.add("https://licitacheck.com.br");

  origins.add(request.nextUrl.origin);

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto =
    request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "");

  if (forwardedHost) {
    const normalizedHost = forwardedHost.split(",")[0]?.trim();

    if (normalizedHost) {
      origins.add(`${forwardedProto}://${normalizedHost}`);
      origins.add(`https://${normalizedHost}`);
      origins.add(`http://${normalizedHost}`);
    }
  }

  const host = request.headers.get("host");

  if (host) {
    origins.add(`https://${host}`);
    origins.add(`http://${host}`);
  }

  return [...origins];
}

export function proxy(request: NextRequest) {
  // Generate or reuse a request ID for distributed tracing.
  const requestId = request.headers.get(REQUEST_ID_HEADER) || randomBytes(16).toString("hex");
  const host = request.headers.get("host") || "";
  const isLocalhost = host.includes("localhost") || host.includes("127.0.0.1");
  
  if (isProduction && !isLocalhost) {
    const headerForwardedProto = request.headers.get("x-forwarded-proto");
    if (headerForwardedProto === "http") {
      const httpsUrl = new URL(request.url);
      httpsUrl.protocol = "https:";
      const fwdHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
      if (fwdHost) {
        httpsUrl.host = fwdHost;
      }
      return applySecurityHeaders(NextResponse.redirect(httpsUrl, 301));
    }
  }

  const pathname = normalizePathname(request.nextUrl.pathname);
  const search = request.nextUrl.search;
  const requestHostname = getRequestHostname(request);
  const localLanModeEnabled = process.env.ALLOW_INSECURE_HTTP === "true";

  if (
    localLanModeEnabled &&
    requestHostname &&
    isPrivateIpv4Hostname(requestHostname) &&
    pathname === "/" &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    return applySecurityHeaders(NextResponse.redirect(new URL("/login", request.url), 307));
  }

  if (
    isProduction &&
    requestHostname === APEX_HOSTNAME &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    const canonicalUrl = new URL(request.url);
    canonicalUrl.protocol = "https:";
    canonicalUrl.hostname = CANONICAL_WWW_HOSTNAME;
    return applySecurityHeaders(NextResponse.redirect(canonicalUrl, 301));
  }

  const publicSiteBase = resolveRuntimeBaseUrl(PUBLIC_SITE_BASE, request);
  const appAuthBase = resolveRuntimeBaseUrl(APP_AUTH_BASE, request);
  const adminPortalBase = resolveRuntimeBaseUrl(ADMIN_PORTAL_BASE, request);

  if (
    requestHostname &&
    (request.method === "GET" || request.method === "HEAD") &&
    !shouldBypassDomainRouting(pathname)
  ) {
    // Bypass domain routing for localhost — prevents redirect loops during local dev
    if (isLocalHostname(requestHostname)) {
      // intentionally empty — let request through to NextResponse.next()
    } else {
      const publicHostname = publicSiteBase.hostname.toLowerCase();
      const appHostname = appAuthBase.hostname.toLowerCase();
      const adminHostname = adminPortalBase.hostname.toLowerCase();
      const publicAndAppAreSameHost = publicHostname === appHostname;
      const adminSharesLocalAppHost =
        isLocalHostname(requestHostname) &&
        requestHostname === adminHostname &&
        (requestHostname === publicHostname || requestHostname === appHostname);

      if (!adminSharesLocalAppHost && (requestHostname === adminHostname || isAdminHostname(requestHostname))) {
        // Raiz do subdomínio admin → redireciona para /admin
        if (pathname === "/") {
          return applySecurityHeaders(
            NextResponse.redirect(buildHostRedirectUrl(adminPortalBase, "/admin", ""))
          );
        }
        if (!isAllowedAdminPortalPath(pathname)) {
          return applySecurityHeaders(
            NextResponse.redirect(buildHostRedirectUrl(adminPortalBase, "/admin-login", ""))
          );
        }
      } else if (!publicAndAppAreSameHost && requestHostname === appHostname) {
        if (pathname === "/") {
          return applySecurityHeaders(
            NextResponse.redirect(buildHostRedirectUrl(appAuthBase, "/dashboard", ""))
          );
        }

        if (isPublicSitePath(pathname)) {
          return applySecurityHeaders(
            NextResponse.redirect(buildHostRedirectUrl(publicSiteBase, pathname, search))
          );
        }
      } else if (!publicAndAppAreSameHost && requestHostname === publicHostname) {
        if (isAdminRoutePath(pathname)) {
          return applySecurityHeaders(
            NextResponse.redirect(buildHostRedirectUrl(adminPortalBase, pathname, search))
          );
        }

        if (!isPublicSitePath(pathname)) {
          return applySecurityHeaders(
            NextResponse.redirect(buildHostRedirectUrl(appAuthBase, pathname, search))
          );
        }
      }
    }
  }

  // Endpoints called by the native LicitaCheck Monitor app (no Origin header).
  // These validate via pairingToken or Bearer deviceToken, not session/cookies.
  const nativeAgentEndpoints = new Set([
    "/api/agent/register",
    "/api/agent/heartbeat",
    "/api/agent/messages",
  ]);

  // Endpoints called by the Sniper Comprasnet browser extension (no browser
  // Origin header; requests carry X-API-Key and are validated by requireApiKey).
  // They must be reachable cross-origin, so they bypass the origin gate.
  const sniperExtensionPaths = [
    "/api/v1/sniper/presets",
    "/api/v1/sniper/report",
    "/api/v1/sniper/heartbeat",
  ];

  const isTrustedServerRequest =
    pathname === "/api/billing/stripe/webhook" ||
    pathname === "/api/billing/asaas/webhook" ||
    pathname === "/api/auth/validate-desktop" ||
    pathname === "/api/tools/break-captcha" ||
    sniperExtensionPaths.includes(pathname) ||
    nativeAgentEndpoints.has(pathname) ||
    isCronProtectedApiPath(pathname);

  if (pathname.startsWith("/api/") && isMutationMethod(request.method) && !isTrustedServerRequest) {
    const isTrusted = hasTrustedRequestOrigin({
      requestOrigin: request.headers.get("origin"),
      requestReferer: request.headers.get("referer"),
      allowedOrigins: collectAllowedOrigins(request),
      secFetchSite: request.headers.get("sec-fetch-site")
    });

    if (!isTrusted) {
      return applySecurityHeaders(
        NextResponse.json(
          {
            error: "Origem da requisição não autorizada."
          },
          { status: 403 }
        )
      );
    }
  }

  const nonce = randomBytes(16).toString("base64");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", buildContentSecurityPolicy(isProduction, nonce));

  // CORS para as rotas do Sniper (content script na origem do Comprasnet)
  if (pathname.startsWith("/api/v1/sniper/")) {
    if (request.method === "OPTIONS") {
      return applySecurityHeaders(
        new NextResponse(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "content-type, x-api-key, authorization",
            "Access-Control-Max-Age": "86400",
          },
        }),
        nonce
      );
    }
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(REQUEST_ID_HEADER, requestId);
  if (pathname.startsWith("/api/v1/sniper/")) {
    response.headers.set("Access-Control-Allow-Origin", "*");
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "content-type, x-api-key, authorization");
    response.headers.set("Access-Control-Max-Age", "86400");
  }
  return applySecurityHeaders(response, nonce);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
