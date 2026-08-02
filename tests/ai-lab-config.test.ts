import { describe, expect, it } from "vitest";

import { aiLabConfig } from "@/server/infra/clients/ai-lab/config";

describe("aiLabConfig", () => {
  it("baseUrl returns a string", () => {
    expect(typeof aiLabConfig.baseUrl()).toBe("string");
    expect(aiLabConfig.baseUrl()).toMatch(/^https?:\/\//);
  });

  it("apiKey returns a string", () => {
    expect(typeof aiLabConfig.apiKey()).toBe("string");
  });

  it("adminKey returns a string", () => {
    expect(typeof aiLabConfig.adminKey()).toBe("string");
  });

  it("enabled returns a boolean", () => {
    expect(typeof aiLabConfig.enabled()).toBe("boolean");
  });

  it("chatEnabled returns a boolean", () => {
    expect(typeof aiLabConfig.chatEnabled()).toBe("boolean");
  });

  it("analysisEnabled returns a boolean", () => {
    expect(typeof aiLabConfig.analysisEnabled()).toBe("boolean");
  });

  it("recursoEnabled returns a boolean", () => {
    expect(typeof aiLabConfig.recursoEnabled()).toBe("boolean");
  });

  it("searchEnabled returns a boolean", () => {
    expect(typeof aiLabConfig.searchEnabled()).toBe("boolean");
  });

  it("pncpEnabled returns a boolean", () => {
    expect(typeof aiLabConfig.pncpEnabled()).toBe("boolean");
  });

  it("chatTimeoutMs returns a number", () => {
    expect(typeof aiLabConfig.chatTimeoutMs()).toBe("number");
    expect(aiLabConfig.chatTimeoutMs()).toBeGreaterThan(0);
  });

  it("analysisTimeoutMs returns 15 minutes", () => {
    expect(aiLabConfig.analysisTimeoutMs()).toBe(900_000);
  });

  it("jobPollIntervalMs is 3 seconds", () => {
    expect(aiLabConfig.jobPollIntervalMs).toBe(3_000);
  });

  it("jobMaxWaitMs is 15 minutes", () => {
    expect(aiLabConfig.jobMaxWaitMs).toBe(900_000);
  });

  it("defaultHeaders includes X-API-Key", () => {
    const headers = aiLabConfig.defaultHeaders("test-key");
    expect(headers["X-API-Key"]).toBe("test-key");
    expect(headers["Content-Type"]).toBe("application/json");
  });
});
