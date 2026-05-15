/**
 * Tests for HTML connector parsers using local fixtures.
 *
 * These tests do NOT require internet access.
 * They validate the parsing logic against known HTML structures.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";

// We'll test the parsing logic by mocking fetch to return fixture HTML

const FIXTURES_DIR = path.resolve(__dirname, "fixtures/tenders");

describe("SC Portal Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses SC portal table correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "sc-portal-sample.html"), "utf-8");
    const buffer = Buffer.from(html, "utf-8");

    // Mock fetch to return our fixture (SC connector uses arrayBuffer for encoding)
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
    });
    vi.stubGlobal("fetch", mockFetch);

    const { ScPortalComprasConnector } = await import("@/src/tenders/connectors/scPortalComprasConnector");
    const connector = new ScPortalComprasConnector();

    const results = await connector.search({ keywords: ["PRAD"], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(4);

    // Check that PRAD + licenciamento ambiental entry was found
    const pradResult = results.find((r) => r.objeto.includes("PRAD"));
    expect(pradResult).toBeDefined();
    expect(pradResult!.relevanceScore).toBeGreaterThanOrEqual(10);
    expect(pradResult!.uf).toBe("SC");
    expect(pradResult!.sourceId).toBe("sc");

    // Check outorga de poço entry
    const outorgaResult = results.find((r) => r.objeto.includes("outorga de po"));
    expect(outorgaResult).toBeDefined();
    expect(outorgaResult!.relevanceScore).toBeGreaterThanOrEqual(8);

    // Check that material de escritório has low score
    const escritorioResult = results.find((r) => r.objeto.includes("material de escrit"));
    expect(escritorioResult).toBeDefined();
    expect(escritorioResult!.relevanceScore).toBe(0);

    // Check ANM + alvará de pesquisa entry
    const anmResult = results.find((r) => r.objeto.includes("ANM"));
    expect(anmResult).toBeDefined();
    expect(anmResult!.relevanceScore).toBeGreaterThanOrEqual(10);
  });
});

describe("MT SIAG Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses MT SIAG table correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "mt-siag-sample.html"), "utf-8");

    // Mock fetch: first call for discovery, second for actual page
    const mockFetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => html
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => html
      });
    vi.stubGlobal("fetch", mockFetch);

    const { MtSiagConnector } = await import("@/src/tenders/connectors/mtSiagConnector");
    const connector = new MtSiagConnector();

    const results = await connector.search({ keywords: ["licenciamento ambiental"], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(2);

    // Check licenciamento ambiental + mineração entry
    const licResult = results.find((r) => r.objeto.includes("licenciamento ambiental"));
    expect(licResult).toBeDefined();
    expect(licResult!.relevanceScore).toBeGreaterThanOrEqual(6);
    expect(licResult!.uf).toBe("MT");

    // Check CAR entry
    const carResult = results.find((r) => r.objeto.includes("Cadastro Ambiental Rural"));
    expect(carResult).toBeDefined();
    expect(carResult!.relevanceScore).toBeGreaterThanOrEqual(5);
  });
});

describe("RO SUPEL Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses RO SUPEL WordPress-style posts correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "ro-supel-sample.html"), "utf-8");

    // Mock fetch — always return the fixture HTML for any URL
    // The RO connector tries multiple discovery paths before fetching the actual page
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => html
    });
    vi.stubGlobal("fetch", mockFetch);

    const { RoSupelConnector } = await import("@/src/tenders/connectors/roSupelConnector");
    const connector = new RoSupelConnector();

    const results = await connector.search({ keywords: ["outorga"], maxPages: 1 });

    // Should find at least the relevant posts
    expect(results.length).toBeGreaterThanOrEqual(2);

    // Check outorga de uso de água entry
    const outorgaResult = results.find((r) => r.objeto.includes("outorga de uso de"));
    expect(outorgaResult).toBeDefined();
    expect(outorgaResult!.relevanceScore).toBeGreaterThanOrEqual(8);
    expect(outorgaResult!.uf).toBe("RO");
    expect(outorgaResult!.processUrl).toContain("rondonia.ro.gov.br");

    // Check plano de fechamento de mina entry (highest score)
    const minaResult = results.find((r) => r.objeto.includes("plano de fechamento de mina"));
    expect(minaResult).toBeDefined();
    expect(minaResult!.relevanceScore).toBeGreaterThanOrEqual(10);

    // Check that dedetização is penalized
    const dedetResult = results.find((r) => r.objeto.includes("dedetiza"));
    if (dedetResult) {
      expect(dedetResult.relevanceScore).toBeLessThan(3);
    }
  });
});
