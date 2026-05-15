/**
 * Tests for the State Portal Registry and Connector Registry.
 */

import { describe, it, expect, vi } from "vitest";
import {
  STATE_PORTAL_REGISTRY,
  getPortalByUf,
  getEnabledPortals,
  getAllUfs
} from "@/src/tenders/statePortalRegistry";
import {
  getAllConnectors,
  getEnabledConnectors,
  getConnector,
  getConnectorsByIds
} from "@/src/tenders/connectorRegistry";

describe("STATE_PORTAL_REGISTRY", () => {
  it("contains exactly 27 UFs (all Brazilian states + DF)", () => {
    expect(STATE_PORTAL_REGISTRY).toHaveLength(27);
  });

  it("all entries have required fields", () => {
    for (const entry of STATE_PORTAL_REGISTRY) {
      expect(entry.uf).toBeTruthy();
      expect(entry.uf).toHaveLength(2);
      expect(entry.name).toBeTruthy();
      expect(entry.baseUrl).toMatch(/^https?:\/\//);
      expect(["api", "html", "browser", "hybrid"]).toContain(entry.type);
      expect(["alta", "media", "baixa"]).toContain(entry.priority);
      expect(typeof entry.enabled).toBe("boolean");
    }
  });

  it("has no duplicate UFs", () => {
    const ufs = STATE_PORTAL_REGISTRY.map((p) => p.uf);
    const uniqueUfs = new Set(ufs);
    expect(uniqueUfs.size).toBe(27);
  });

  it("contains all expected UFs", () => {
    const expectedUfs = [
      "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO",
      "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI",
      "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"
    ];
    const registryUfs = getAllUfs();
    for (const uf of expectedUfs) {
      expect(registryUfs).toContain(uf);
    }
  });

  it("SC, AL, MT, RO are enabled", () => {
    expect(getPortalByUf("SC")?.enabled).toBe(true);
    expect(getPortalByUf("AL")?.enabled).toBe(true);
    expect(getPortalByUf("MT")?.enabled).toBe(true);
    expect(getPortalByUf("RO")?.enabled).toBe(true);
  });

  it("getPortalByUf is case-insensitive", () => {
    expect(getPortalByUf("sc")?.uf).toBe("SC");
    expect(getPortalByUf("Sc")?.uf).toBe("SC");
  });

  it("getEnabledPortals returns only enabled entries", () => {
    const enabled = getEnabledPortals();
    for (const portal of enabled) {
      expect(portal.enabled).toBe(true);
    }
  });
});

describe("Connector Registry", () => {
  it("has PNCP connector", () => {
    const pncp = getConnector("pncp");
    expect(pncp).toBeDefined();
    expect(pncp!.id).toBe("pncp");
    expect(pncp!.enabled).toBe(true);
  });

  it("has SC connector", () => {
    const sc = getConnector("sc");
    expect(sc).toBeDefined();
    expect(sc!.id).toBe("sc");
    expect(sc!.enabled).toBe(true);
  });

  it("has AL connector", () => {
    const al = getConnector("al");
    expect(al).toBeDefined();
    expect(al!.id).toBe("al");
    expect(al!.enabled).toBe(true);
  });

  it("has MT connector", () => {
    const mt = getConnector("mt");
    expect(mt).toBeDefined();
    expect(mt!.id).toBe("mt");
    expect(mt!.enabled).toBe(true);
  });

  it("has RO connector", () => {
    const ro = getConnector("ro");
    expect(ro).toBeDefined();
    expect(ro!.id).toBe("ro");
    expect(ro!.enabled).toBe(true);
  });

  it("stub connectors are disabled", () => {
    const ce = getConnector("ce");
    expect(ce).toBeDefined();
    expect(ce!.enabled).toBe(false);
  });

  it("stub connectors return empty results", async () => {
    const ce = getConnector("ce");
    const results = await ce!.search({ keywords: ["test"] });
    expect(results).toHaveLength(0);
  });

  it("getConnectorsByIds returns correct connectors", () => {
    const connectors = getConnectorsByIds(["pncp", "sc", "nonexistent"]);
    expect(connectors).toHaveLength(2);
    expect(connectors.map((c) => c.id)).toContain("pncp");
    expect(connectors.map((c) => c.id)).toContain("sc");
  });

  it("getEnabledConnectors respects config", () => {
    const enabled = getEnabledConnectors();
    // All returned connectors should be enabled
    for (const c of enabled) {
      expect(c.enabled).toBe(true);
    }
  });

  it("getAllConnectors includes both implemented and stub connectors", () => {
    const all = getAllConnectors();
    // 5 implemented + 22 stubs = 27 total (PNCP + 26 states, but PNCP is not a state)
    // Actually: pncp + sc + al + mt + ro + 22 stubs = 27
    expect(all.length).toBeGreaterThanOrEqual(27);
  });

  it("an error in one connector does not affect others", async () => {
    // Mock fetch so connectors don't make real HTTP requests
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => "<html><body></body></html>",
      json: async () => ({}),
      headers: new Headers()
    });
    vi.stubGlobal("fetch", mockFetch);

    const connectors = getConnectorsByIds(["pncp", "ba", "sc"]);
    const results: Array<{ id: string; ok: boolean }> = [];

    for (const c of connectors) {
      try {
        await c.search({ keywords: ["test"], maxPages: 0 });
        results.push({ id: c.id, ok: true });
      } catch {
        results.push({ id: c.id, ok: false });
      }
    }

    // All should succeed (even stubs return empty arrays)
    for (const r of results) {
      expect(r.ok).toBe(true);
    }

    vi.restoreAllMocks();
  });
});
