import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  searchRadarOpportunities: vi.fn()
}));

vi.mock("@/server/integrations/ai-lab", () => ({
  searchRadarOpportunities: mocks.searchRadarOpportunities
}));

import {
  fetchAiLabRadarOpportunitiesAcrossPages,
  searchRadarOpportunitiesFromAiLab
} from "@/server/services/radar/radar-ai-lab-proxy";

describe("radar-ai-lab-proxy", () => {
  beforeEach(() => {
    mocks.searchRadarOpportunities.mockReset();
  });

  it("normalizes a raw AI Lab opportunity into the LicitaCheck shape", async () => {
    const rawClosingAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    mocks.searchRadarOpportunities.mockResolvedValueOnce({
      items: [
        {
          id: "ai-1",
          source: "licitanet",
          externalId: "EXT-1",
          numeroControlePncp: "12345678000199-1-000042/2026",
          orgao: "Secretaria de Saúde",
          uf: "PR",
          municipio: "Curitiba",
          modality: "Dispensa",
          numero: "42",
          object: "Aquisição de licença",
          estimatedValue: 1250.5,
          openingAt: "2026-06-24T10:00:00.000Z",
          closingAt: rawClosingAt,
          status: null,
          editalAvailable: null,
          linkEdital: "https://example.com/edital.pdf",
          confidence: 0.86
        }
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      stats: {
        openCount: 1,
        closingSoonCount: 1,
        highValueCount: 0,
        totalEstimatedValue: 1250.5,
        sources: { LICITANET: 1 }
      },
      lastSyncAt: "2026-06-23T13:35:11.474Z",
      freshness: "fresh"
    });

    const result = await searchRadarOpportunitiesFromAiLab({
      query: "software",
      uf: "PR",
      city: "Curitiba",
      modalities: ["Dispensa"],
      somenteAbertas: true,
      closingSoon: false,
      daysBack: 30,
      page: 1,
      pageSize: 20,
      selectedCatalog: null
    });

    expect(mocks.searchRadarOpportunities).toHaveBeenCalledWith(
      expect.objectContaining({
        query: "software",
        uf: "PR",
        city: "Curitiba",
        modality: "Dispensa",
        somenteAbertas: true,
        closingSoon: false,
        daysBack: 30,
        page: 1,
        pageSize: 20
      })
    );

    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(20);
    expect(result.lastSyncAt).toBe("2026-06-23T13:35:11.474Z");
    expect(result.freshness).toBe("fresh");
    expect(result.items[0]).toMatchObject({
      numeroControlePncp: "12345678000199-1-000042/2026",
      source: "LICITANET",
      confidence: "HIGH",
      caseName: "Aquisição de licença - 42 - EXT-1",
      pncpVisibleTitle: "Aquisição de licença - 42 - EXT-1",
      editalAvailable: true,
      status: "CLOSED_EXPIRED",
      estimatedValue: 1250.5,
      decisionAction: "PRIORIZAR",
      profileFitTier: "HIGH"
    });
  });

  it("keeps paging until the backend returns a short page", async () => {
    mocks.searchRadarOpportunities
      .mockResolvedValueOnce({
        items: [
          {
            id: "ai-1",
            source: "PNCP",
            numeroControlePncp: "1",
            object: "A"
          },
          {
            id: "ai-2",
            source: "PNCP",
            numeroControlePncp: "2",
            object: "B"
          }
        ],
        total: 3,
        page: 1,
        pageSize: 2,
        stats: null,
        freshness: "fresh"
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: "ai-3",
            source: "PNCP",
            numeroControlePncp: "3",
            object: "C"
          }
        ],
        total: 3,
        page: 2,
        pageSize: 2,
        stats: null,
        freshness: "fresh"
      });

    const result = await fetchAiLabRadarOpportunitiesAcrossPages({
      query: null,
      uf: null,
      ufs: null,
      city: null,
      modality: null,
      modalities: null,
      somenteAbertas: true,
      closingSoon: false,
      daysBack: 7,
      page: 1,
      pageSize: 2,
      selectedCatalog: null,
      maxItems: 3
    });

    expect(mocks.searchRadarOpportunities).toHaveBeenCalledTimes(2);
    expect(result.items).toHaveLength(3);
    expect(result.total).toBe(3);
  });

  it("uses relevanceScore when AI Lab confidence is saturated at 100", async () => {
    mocks.searchRadarOpportunities.mockResolvedValueOnce({
      items: [
        {
          id: "ai-saturated-1",
          source: "PNCP",
          numeroControlePncp: "12345678000199-1-000001/2026",
          object: "Serviço de manutenção",
          confidence: 1,
          relevanceScore: 6.2
        },
        {
          id: "ai-saturated-2",
          source: "PNCP",
          numeroControlePncp: "12345678000199-1-000002/2026",
          object: "Aquisição de materiais",
          confidence: 1,
          relevanceScore: 8.9
        }
      ],
      total: 2,
      page: 1,
      pageSize: 20,
      stats: null,
      freshness: "fresh"
    });

    const result = await searchRadarOpportunitiesFromAiLab({
      query: "manutencao",
      uf: "MG",
      city: "Belo Horizonte",
      modality: "Pregão",
      modalities: ["Pregão"],
      somenteAbertas: true,
      closingSoon: false,
      daysBack: 30,
      page: 1,
      pageSize: 20,
      selectedCatalog: null
    });

    expect(result.items[0]?.decisionConfidence).toBe(62);
    expect(result.items[0]?.profileFitScore).toBe(62);
    expect(result.items[0]?.aiRelevanceScore).toBe(6.2);
    expect(result.items[0]?.decisionAction).toBe("ANALISAR");

    expect(result.items[1]?.decisionConfidence).toBe(89);
    expect(result.items[1]?.profileFitScore).toBe(89);
    expect(result.items[1]?.aiRelevanceScore).toBe(8.9);
    expect(result.items[1]?.decisionAction).toBe("PRIORIZAR");
    expect(result.stats?.avgDecisionConfidence).toBe(75.5);
  });
});
