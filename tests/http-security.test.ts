import { describe, expect, it } from "vitest";

import {
  buildContentSecurityPolicy,
  getSecurityHeaders,
  hasTrustedRequestOrigin,
  isMutationMethod
} from "@/lib/security/http-security";

describe("http security helpers", () => {
  it("identifies mutation methods", () => {
    expect(isMutationMethod("POST")).toBe(true);
    expect(isMutationMethod("PATCH")).toBe(true);
    expect(isMutationMethod("GET")).toBe(false);
  });

  it("accepts same-origin requests", () => {
    expect(
      hasTrustedRequestOrigin({
        requestOrigin: "https://licitacheck.app",
        requestReferer: null,
        allowedOrigins: ["https://licitacheck.app"],
        secFetchSite: "same-origin"
      })
    ).toBe(true);
  });

  it("accepts forwarded same-host requests even when protocol differs", () => {
    expect(
      hasTrustedRequestOrigin({
        requestOrigin: "https://licitacheck-production.up.railway.app",
        requestReferer: null,
        allowedOrigins: [
          "http://licitacheck-production.up.railway.app",
          "https://licitacheck-production.up.railway.app"
        ],
        secFetchSite: "same-origin"
      })
    ).toBe(true);
  });

  it("rejects cross-origin requests", () => {
    expect(
      hasTrustedRequestOrigin({
        requestOrigin: "https://evil.example",
        requestReferer: null,
        allowedOrigins: ["https://licitacheck.app"],
        secFetchSite: "cross-site"
      })
    ).toBe(false);
  });

  it("rejects mutation requests when origin metadata is missing", () => {
    expect(
      hasTrustedRequestOrigin({
        requestOrigin: null,
        requestReferer: null,
        allowedOrigins: ["https://licitacheck.app"],
        secFetchSite: null
      })
    ).toBe(false);
  });

  it("builds strict headers", () => {
    const headers = getSecurityHeaders(true);
    const csp = buildContentSecurityPolicy(true);

    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://js.stripe.com");
    expect(csp).toContain("connect-src 'self' https:");
    expect(csp).toContain("frame-src 'self' blob: https:");
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
    expect(headers.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=()"
    );
  });

  it("keeps development headers compatible with Next.js dev server", () => {
    const headers = getSecurityHeaders(false);
    const csp = buildContentSecurityPolicy(false);

    expect(headers.get("Strict-Transport-Security")).toBeNull();
    expect(csp).not.toContain("upgrade-insecure-requests");
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("ws: wss:");
  });
});
