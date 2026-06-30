import { randomBytes } from "node:crypto";

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

// ─── Scanner / pentest path blocking ─────────────────────────────────────────
const SCANNER_PATTERNS = [
  /^\/.env(\b|$)/i,
  /^\/.git(\/|$)/i,
  /^\/\.svn(\/|$)/i,
  /^\/wp-(admin|login|config|content|includes)(\/|$)/i,
  /^\/administrator(\/|$)/i,
  /^\/phpmyadmin(\/|$)/i,
  /^\/phpinfo/i,
  /^\/xmlrpc\.php/i,
  /^\/config\.(yml|yaml|json|php|rb|py)/i,
  /^\/(etc|proc|sys)\//i,
  /^\/cgi-bin\//i,
];

function isScannerPath(pathname: string) {
  return SCANNER_PATTERNS.some((p) => p.test(pathname));
}

// ─── In-memory rate limit (per-process) for /api/auth/* ──────────────────────
interface RLBucket { count: number; resetAt: number }
const RL_STORE = new Map<string, RLBucket>();
const RL_WINDOW_MS = 60_000;
const RL_MAX_REQUESTS = 20;

function getRealIp(request: NextRequest): string {
  return (
    request.headers.get("fly-client-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

function checkAuthRateLimit(request: NextRequest): boolean {
  const now = Date.now();
  const ip = getRealIp(request);
  const key = `auth:${ip}`;

  if (RL_STORE.size > 5000) {
    for (const [k, v] of RL_STORE) if (v.resetAt < now) RL_STORE.delete(k);
  }

  const bucket = RL_STORE.get(key);
  if (!bucket || bucket.resetAt < now) {
    RL_STORE.set(key, { count: 1, resetAt: now + RL_WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= RL_MAX_REQUESTS;
}

import {
  buildContentSecurityPolicy,
  getSecurityHeaderEntries,
  hasTrustedRequestOrigin,
  isMutationMethod
} from "@/lib/security/http-security";

const isProduction = process.env.NODE_ENV === "production";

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
  "/api/opportunities/bidding/automation",
  "/api/opportunities/cleanup",
  "/api/radar/daily",
  "/api/radar/digest",
  "/api/radar/document-validity-alerts",
  "/api/radar/opportunity-email",
  "/api/radar/sync"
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
  const forwardedProto = request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "");

  // HTTPS redirect (antes de qualquer outra lógica)
  if (isProduction && forwardedProto === "http") {
    const httpsUrl = new URL(request.url);
    httpsUrl.protocol = "https:";
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    if (host) {
      httpsUrl.host = host;
    }
    return applySecurityHeaders(NextResponse.redirect(httpsUrl, 301));
  }

  const pathname = normalizePathname(request.nextUrl.pathname);

  // Bloquear scanners / ferramentas de pentest imediatamente
  if (isScannerPath(pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  // Rate limit em /api/auth/* antes de chegar no banco
  if (pathname.startsWith("/api/auth/") && request.method !== "GET") {
    if (!checkAuthRateLimit(request)) {
      return NextResponse.json(
        { error: "Muitas tentativas. Tente novamente em alguns minutos." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
  }
  const search = request.nextUrl.search;
  const requestHostname = getRequestHostname(request);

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
    const publicHostname = publicSiteBase.hostname.toLowerCase();
    const appHostname = appAuthBase.hostname.toLowerCase();
    const adminHostname = adminPortalBase.hostname.toLowerCase();
    const publicAndAppAreSameHost = publicHostname === appHostname;
    const adminSharesLocalAppHost =
      isLocalHostname(requestHostname) &&
      requestHostname === adminHostname &&
      (requestHostname === publicHostname || requestHostname === appHostname);

    if (!adminSharesLocalAppHost && (requestHostname === adminHostname || isAdminHostname(requestHostname))) {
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

  // Endpoints called by the native LicitaCheck Monitor app (no Origin header).
  // These validate via pairingToken or Bearer deviceToken, not session/cookies.
  const nativeAgentEndpoints = new Set([
    "/api/agent/register",
    "/api/agent/heartbeat",
    "/api/agent/messages",
  ]);

  const isTrustedServerRequest =
    pathname === "/api/billing/stripe/webhook" ||
    pathname === "/api/billing/asaas/webhook" ||
    pathname === "/api/auth/validate-desktop" ||
    pathname === "/api/tools/break-captcha" ||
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
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", buildContentSecurityPolicy(isProduction, nonce));

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  return applySecurityHeaders(response, nonce);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
