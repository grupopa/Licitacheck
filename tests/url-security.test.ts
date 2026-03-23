import { describe, expect, it } from "vitest";

import { normalizeSafeExternalUrl } from "@/lib/security/url";

describe("url security", () => {
  it("accepts http and https URLs", () => {
    expect(normalizeSafeExternalUrl("https://pncp.gov.br/app/editais")).toBe(
      "https://pncp.gov.br/app/editais"
    );
    expect(normalizeSafeExternalUrl("http://example.com/path?q=1")).toBe(
      "http://example.com/path?q=1"
    );
  });

  it("rejects javascript and data schemes", () => {
    expect(normalizeSafeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeSafeExternalUrl("data:text/html,boom")).toBeNull();
  });

  it("rejects URLs with embedded credentials", () => {
    expect(normalizeSafeExternalUrl("https://user:pass@example.com")).toBeNull();
  });

  it("rejects invalid URL strings", () => {
    expect(normalizeSafeExternalUrl("nota-url")).toBeNull();
  });
});
