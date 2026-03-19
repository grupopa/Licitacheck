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
        allowedOrigin: "https://licitacheck.app",
        secFetchSite: "same-origin"
      })
    ).toBe(true);
  });

  it("rejects cross-origin requests", () => {
    expect(
      hasTrustedRequestOrigin({
        requestOrigin: "https://evil.example",
        requestReferer: null,
        allowedOrigin: "https://licitacheck.app",
        secFetchSite: "cross-site"
      })
    ).toBe(false);
  });

  it("builds strict headers", () => {
    const headers = getSecurityHeaders(true);

    expect(buildContentSecurityPolicy(true)).toContain("frame-ancestors 'none'");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
  });
});
