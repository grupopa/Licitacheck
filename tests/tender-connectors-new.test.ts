/**
 * Tests for new state portal HTML connector parsers using local fixtures.
 *
 * These tests do NOT require internet access.
 * They validate the parsing logic against known HTML structures.
 *
 * Connectors tested: MG, BA, PA, PE, PB, AM, RS
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";

const FIXTURES_DIR = path.resolve(__dirname, "fixtures/tenders");

// ---------------------------------------------------------------------------
// MG — Portal de Compras Minas Gerais (WordPress-style)
// ---------------------------------------------------------------------------

describe("MG Compras Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses MG WordPress-style posts correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "mg-compras-sample.html"), "utf-8");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => html
    });
    vi.stubGlobal("fetch", mockFetch);

    const { MgComprasConnector } = await import("@/src/tenders/connectors/mgComprasConnector");
    const connector = new MgComprasConnector();

    const results = await connector.search({ keywords: [], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(3);

    // Check PRAD + licenciamento ambiental + mineração entry
    const pradResult = results.find((r) => r.objeto.includes("PRAD"));
    expect(pradResult).toBeDefined();
    expect(pradResult!.relevanceScore).toBeGreaterThan(0);
    expect(pradResult!.sourceId).toBe("mg");
    expect(pradResult!.uf).toBe("MG");

    // Check that material de escritório has low/zero score
    const escritorioResult = results.find((r) => r.objeto.includes("materiais de escrit"));
    expect(escritorioResult).toBeDefined();
    expect(escritorioResult!.relevanceScore).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// BA — Comprasnet Bahia (Drupal-style)
// ---------------------------------------------------------------------------

describe("BA Comprasnet Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses BA comprasnet3 table correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "ba-comprasnet-sample.html"), "utf-8");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => html
    });
    vi.stubGlobal("fetch", mockFetch);

    const { BaComprasnetConnector } = await import("@/src/tenders/connectors/baComprasnetConnector");
    const connector = new BaComprasnetConnector();

    const results = await connector.search({ keywords: [], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(3);

    // Check licenciamento ambiental + mineração entry
    const licResult = results.find((r) => r.objeto.includes("licenciamento ambiental"));
    expect(licResult).toBeDefined();
    expect(licResult!.relevanceScore).toBeGreaterThan(0);
    expect(licResult!.sourceId).toBe("ba");
    expect(licResult!.uf).toBe("BA");
    expect(licResult!.orgao).toContain("SEMA");
    expect(licResult!.modalidade).toBe("Concorrência Pública");
    expect(licResult!.processUrl).toContain("ExibirLicitacao.asp");

    // Check that hospitalar entry has zero mining score
    const hospResult = results.find((r) => r.objeto.includes("hospitalar"));
    expect(hospResult).toBeDefined();
    expect(hospResult!.relevanceScore).toBe(0);
    expect(hospResult!.numero).toBe("009/2026");
  });
});

// ---------------------------------------------------------------------------
// PA — Compras Pará (Drupal-style)
// ---------------------------------------------------------------------------

describe("PA Compras Pará Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses PA Drupal views-row elements correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "pa-compraspara-sample.html"), "utf-8");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => html
    });
    vi.stubGlobal("fetch", mockFetch);

    const { PaComprasParaConnector } = await import("@/src/tenders/connectors/paComprasParaConnector");
    const connector = new PaComprasParaConnector();

    const results = await connector.search({ keywords: [], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(3);

    // Check outorga + mineração + PRAD entry
    const mineracaoResult = results.find((r) => r.objeto.includes("minera"));
    expect(mineracaoResult).toBeDefined();
    expect(mineracaoResult!.relevanceScore).toBeGreaterThan(0);
    expect(mineracaoResult!.sourceId).toBe("pa");
    expect(mineracaoResult!.uf).toBe("PA");

    // Check that medicamentos entry has zero score
    const medResult = results.find((r) => r.objeto.includes("medicamentos"));
    expect(medResult).toBeDefined();
    expect(medResult!.relevanceScore).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// PE — PE Integrado (ASP.NET GridView)
// ---------------------------------------------------------------------------

describe("PE Integrado Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses PE ASP.NET GridView table correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "pe-integrado-sample.html"), "utf-8");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => html
    });
    vi.stubGlobal("fetch", mockFetch);

    const { PeIntegradoConnector } = await import("@/src/tenders/connectors/peIntegradoConnector");
    const connector = new PeIntegradoConnector();

    const results = await connector.search({ keywords: [], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(3);

    // Check PRAD + licenciamento ambiental + ANM entry
    const pradResult = results.find((r) => r.objeto.includes("PRAD"));
    expect(pradResult).toBeDefined();
    expect(pradResult!.relevanceScore).toBeGreaterThan(0);
    expect(pradResult!.sourceId).toBe("pe");
    expect(pradResult!.uf).toBe("PE");

    // Check that informática entry has zero score
    const infoResult = results.find((r) => r.objeto.includes("inform"));
    expect(infoResult).toBeDefined();
    expect(infoResult!.relevanceScore).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// PB — Central de Compras Paraíba (Table-based)
// ---------------------------------------------------------------------------

describe("PB Central de Compras Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses PB table-based layout correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "pb-central-compras-sample.html"), "utf-8");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => html
    });
    vi.stubGlobal("fetch", mockFetch);

    const { PbCentralComprasConnector } = await import("@/src/tenders/connectors/pbCentralComprasConnector");
    const connector = new PbCentralComprasConnector();

    const results = await connector.search({ keywords: [], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(3);

    // Check licenciamento ambiental + PRAD + mineração entry
    const pradResult = results.find((r) => r.objeto.includes("PRAD"));
    expect(pradResult).toBeDefined();
    expect(pradResult!.relevanceScore).toBeGreaterThan(0);
    expect(pradResult!.sourceId).toBe("pb");
    expect(pradResult!.uf).toBe("PB");

    // Check that mobiliário entry has lower score than the mining entry
    const mobResult = results.find((r) => r.objeto.includes("mobili"));
    expect(mobResult).toBeDefined();
    expect(mobResult!.relevanceScore).toBeLessThan(pradResult!.relevanceScore);
  });
});

// ---------------------------------------------------------------------------
// AM — e-Compras Amazonas (.NET GridView)
// ---------------------------------------------------------------------------

describe("AM e-Compras Connector — HTML parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses AM .NET GridView table correctly", async () => {
    const html = await readFile(path.join(FIXTURES_DIR, "am-ecompras-sample.html"), "utf-8");

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => html
    });
    vi.stubGlobal("fetch", mockFetch);

    const { AmEComprasConnector } = await import("@/src/tenders/connectors/amEComprasConnector");
    const connector = new AmEComprasConnector();

    const results = await connector.search({ keywords: [], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(3);

    // Check PRAD + outorga + mineração entry
    const mineracaoResult = results.find((r) => r.objeto.includes("minera"));
    expect(mineracaoResult).toBeDefined();
    expect(mineracaoResult!.relevanceScore).toBeGreaterThan(0);
    expect(mineracaoResult!.sourceId).toBe("am");
    expect(mineracaoResult!.uf).toBe("AM");

    // Check that alimentos/merenda entry has zero score
    const merendaResult = results.find((r) => r.objeto.includes("merenda"));
    expect(merendaResult).toBeDefined();
    expect(merendaResult!.relevanceScore).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// RS — Portal de Compras RS (JSON API - DataTables)
// ---------------------------------------------------------------------------

describe("RS Celic Connector — JSON API parsing", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses RS DataTables JSON response correctly", async () => {
    const apiResponse = {
      iTotalRecords: 5,
      iTotalDisplayRecords: 5,
      draw: 1,
      data: [
        {
          id: 351001,
          biddingType: "COMPETITION_14133",
          biddingTypeName: "Concorrência",
          issuanceNumber: "0046/2026",
          simplifiedIssuanceNumber: "0046-2026",
          processNumber: "24/2000-0160911-8",
          tradeOffice: "CELIC - SUBSECRETARIA DA ADMINISTRAÇÃO CENTRAL DE LICITAÇÕES",
          description: "Contratação de empresa especializada para elaboração de estudos de impacto ambiental e licenciamento ambiental para atividades de mineração no RS",
          startDate: "20/05/2026",
          publishDate: "01/05/2026",
          legalNormType: "LEI_14133"
        },
        {
          id: 351002,
          biddingType: "ELECTRONIC_TRADING_14133",
          biddingTypeName: "Pregão Eletrônico",
          issuanceNumber: "0120/2026",
          simplifiedIssuanceNumber: "0120-2026",
          processNumber: "24/2000-0161234-5",
          tradeOffice: "SECRETARIA DE EDUCAÇÃO",
          description: "Aquisição de notebooks e equipamentos de informática para escolas estaduais",
          startDate: "22/05/2026",
          publishDate: "05/05/2026",
          legalNormType: "LEI_14133"
        },
        {
          id: 351003,
          biddingType: "COMPETITION_14133",
          biddingTypeName: "Concorrência",
          issuanceNumber: "0047/2026",
          simplifiedIssuanceNumber: "0047-2026",
          processNumber: "24/2000-0160999-1",
          tradeOffice: "SECRETARIA DE MEIO AMBIENTE",
          description: "Serviços de recuperação de áreas degradadas por mineração com elaboração de PRAD",
          startDate: "25/05/2026",
          publishDate: "08/05/2026",
          legalNormType: "LEI_14133"
        },
        {
          id: 351004,
          biddingType: "ELECTRONIC_TRADING",
          biddingTypeName: "Pregão Eletrônico",
          issuanceNumber: "0200/2026",
          simplifiedIssuanceNumber: "0200-2026",
          processNumber: "24/2000-0162000-3",
          tradeOffice: "SECRETARIA DE SAÚDE",
          description: "Aquisição de medicamentos e insumos hospitalares para unidades de saúde",
          startDate: "28/05/2026",
          publishDate: "10/05/2026",
          legalNormType: "LEI_8666"
        },
        {
          id: 351005,
          biddingType: "ELECTRONIC_WAIVER",
          biddingTypeName: "Dispensa Eletrônica",
          issuanceNumber: "0300/2026",
          simplifiedIssuanceNumber: "0300-2026",
          processNumber: "24/2000-0163000-7",
          tradeOffice: "SECRETARIA DE OBRAS",
          description: "Contratação de serviços de engenharia para manutenção predial",
          startDate: "30/05/2026",
          publishDate: "12/05/2026",
          legalNormType: "LEI_14133"
        }
      ]
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => apiResponse
    });
    vi.stubGlobal("fetch", mockFetch);

    const { RsCelicConnector } = await import("@/src/tenders/connectors/rsCelicConnector");
    const connector = new RsCelicConnector();

    const results = await connector.search({ keywords: [], maxPages: 1 });

    expect(results.length).toBeGreaterThanOrEqual(3);

    // Check mineração entry
    const mineracaoResult = results.find((r) => r.objeto.includes("minera"));
    expect(mineracaoResult).toBeDefined();
    expect(mineracaoResult!.relevanceScore).toBeGreaterThan(0);
    expect(mineracaoResult!.sourceId).toBe("rs");
    expect(mineracaoResult!.uf).toBe("RS");
    expect(mineracaoResult!.modalidade).toBe("Concorrência");
    expect(mineracaoResult!.processUrl).toContain("351001");

    // Check that notebooks entry has zero score
    const techResult = results.find((r) => r.objeto.includes("notebooks"));
    expect(techResult).toBeDefined();
    expect(techResult!.relevanceScore).toBe(0);
  });
});
