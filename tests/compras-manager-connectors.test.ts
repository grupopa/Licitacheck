import { beforeEach, describe, expect, it, vi } from "vitest";

describe("Compras Manager connectors", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("uses the LicitarDigital endpoint and maps successful results", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "success",
          data: [
            {
              id: 123,
              auctionType: "E",
              auctionNumber: "045/2026",
              simpleDescription: "Contratacao de servicos de licenciamento ambiental para mineracao",
              auctionStartDate: "2026-07-01T10:00:00.000Z",
              organizationName: "Prefeitura Municipal X",
              organizationUnitName: "Secretaria de Meio Ambiente"
            }
          ],
          meta: {
            count: 1,
            limit: 20,
            offset: 0
          }
        }),
        {
          status: 201,
          headers: {
            "content-type": "application/json"
          }
        }
      )
    );

    vi.stubGlobal("fetch", fetchMock);

    const { LicitarDigitalConnector } = await import(
      "@/server/services/radar/portal-connectors/connectors/licitarDigitalConnector"
    );

    const connector = new LicitarDigitalConnector();
    const results = await connector.search({
      keywords: ["licenciamento"],
      maxPages: 1
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [requestedUrl, requestInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(requestedUrl).toBe("https://api-manager-compras.licitardigital.com.br/auction-notice/doSearchAuctionNotice");
    expect((requestInit.headers as Record<string, string>).Referer).toBe("https://app2.licitardigital.com.br/");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      sourceId: "licitardigital",
      sourceName: "Licitar Digital",
      modalidade: "Pregão",
      numero: "045/2026",
      orgao: "Prefeitura Municipal X - Secretaria de Meio Ambiente"
    });
    expect(results[0]?.processUrl).toContain("https://app2.licitardigital.com.br/pesquisa/123");
  });
});
