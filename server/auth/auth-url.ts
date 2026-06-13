import { serverEnv } from "@/server/config/env";

const APP_PUBLIC_BASE = new URL(serverEnv.APP_BASE_URL);
const APP_AUTH_BASE = resolveAppAuthBaseUrl();
const APP_ADMIN_BASE = resolveAdminPortalBaseUrl();

function isLocalhostLikeHostname(hostname: string) {
  const normalized = hostname.toLowerCase().trim();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "0.0.0.0";
}

function isLocalhostLikeUrl(value: string) {
  try {
    return isLocalhostLikeHostname(new URL(value).hostname);
  } catch {
    return true;
  }
}

function resolveAppAuthBaseUrl() {
  const configuredAuthBase = new URL(serverEnv.appAuthBaseUrl);

  if (serverEnv.NODE_ENV === "production" && isLocalhostLikeUrl(serverEnv.appAuthBaseUrl)) {
    return new URL(serverEnv.APP_BASE_URL);
  }

  return configuredAuthBase;
}

function isLocalHostname(hostname: string) {
  const normalized = hostname.toLowerCase().trim();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "0.0.0.0";
}

function isAdminHostname(hostname: string) {
  return hostname.toLowerCase().trim().startsWith("admin.");
}

function resolveAdminPortalBaseUrl() {
  if (serverEnv.appAdminBaseUrlConfigured) {
    return new URL(serverEnv.appAdminBaseUrl);
  }

  const derived = new URL(serverEnv.appAuthBaseUrl);
  const currentHostname = derived.hostname.toLowerCase().trim();

  if (isLocalHostname(currentHostname) || isAdminHostname(currentHostname)) {
    return derived;
  }

  // For app subdomain setups (app.example.com), admin should be admin.example.com
  // and not admin.app.example.com.
  if (currentHostname.startsWith("app.")) {
    derived.hostname = `admin.${currentHostname.slice(4)}`;
    return derived;
  }

  derived.hostname = `admin.${currentHostname}`;
  return derived;
}

function normalizePath(pathname: string) {
  if (!pathname) {
    return "/";
  }

  return pathname.startsWith("/") ? pathname : `/${pathname}`;
}

function parseHostnameFromRawHost(rawHost: string | null | undefined) {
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

function normalizeHost(hostname: string) {
  return hostname.toLowerCase().trim();
}

function getRequestHostname(rawHost: string | null | undefined) {
  return parseHostnameFromRawHost(rawHost);
}

export function buildAppAuthUrl(pathname: string) {
  return new URL(normalizePath(pathname), APP_AUTH_BASE).toString();
}

export function buildPublicSiteUrl(pathname: string) {
  return new URL(normalizePath(pathname), APP_PUBLIC_BASE).toString();
}

export function buildAdminPortalUrl(
  pathname: string,
  rawHost?: string | null | undefined
) {
  const requestHostname = getRequestHostname(rawHost);

  if (requestHostname) {
    const runtimeBase = new URL(APP_ADMIN_BASE.toString());

    if (isAdminHostname(requestHostname)) {
      runtimeBase.hostname = requestHostname;
      return new URL(normalizePath(pathname), runtimeBase).toString();
    }

    if (!isLocalHostname(requestHostname)) {
      runtimeBase.hostname = requestHostname.startsWith("app.")
        ? `admin.${requestHostname.slice(4)}`
        : `admin.${requestHostname}`;
      return new URL(normalizePath(pathname), runtimeBase).toString();
    }

    return new URL(normalizePath(pathname), runtimeBase).toString();
  }

  return new URL(normalizePath(pathname), APP_ADMIN_BASE).toString();
}

export function isAppAuthHost(rawHost: string | null | undefined) {
  const requestHostname = getRequestHostname(rawHost);

  if (!requestHostname) {
    return false;
  }

  return requestHostname === normalizeHost(APP_AUTH_BASE.hostname);
}

export function isAdminPortalHost(rawHost: string | null | undefined) {
  const requestHostname = getRequestHostname(rawHost);

  if (!requestHostname) {
    return false;
  }

  if (requestHostname === normalizeHost(APP_ADMIN_BASE.hostname)) {
    return true;
  }

  return isAdminHostname(requestHostname);
}

export function shouldRedirectToAppAuthHost(rawHost: string | null | undefined) {
  const requestHostname = getRequestHostname(rawHost);

  if (!requestHostname) {
    return false;
  }

  if (requestHostname === normalizeHost(APP_AUTH_BASE.hostname)) {
    return false;
  }

  if (
    requestHostname === normalizeHost(APP_ADMIN_BASE.hostname) ||
    isAdminHostname(requestHostname)
  ) {
    return false;
  }

  return true;
}
