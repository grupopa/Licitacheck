import { beforeEach, describe, expect, it, vi } from "vitest";

const { searchQueridoDiarioMock, upsertMock } = vi.hoisted(() => ({
  searchQueridoDiarioMock: vi.fn(),
  upsertMock: vi.fn(),
}));

vi.mock(
  "@/server/services/radar/querido-diario-connector",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/server/services/radar/querido-diario-connector")
      >();
    return {
      ...actual,
      searchQueridoDiario: searchQueridoDiarioMock,
    };
  },
);

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    officialGazettePublication: {
      upsert: upsertMock,
    },
  },
}));

describe("doe-gazette-connectors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OFFICIAL_GAZETTE_INGEST_ENABLED = "true";
    process.env.DOE_SP_INGEST_ENABLED = "true";
    process.env.DOE_MG_INGEST_ENABLED = "true";
  });

  it("filtra publicações do DOE_SP por estado e mapeia metadados", async () => {
    searchQueridoDiarioMock.mockResolvedValue({
      publications: [
        {
          id: "sp-1",
          source: "QUERIDO_DIARIO",
          sourceRawId: "sp-1",
          sourceUrl: "https://example.com/sp.pdf",
          publicationDate: "2026-06-20",
          diaryName: "DOE SP",
          city: "São Paulo",
          state: "SP",
          title: "Aviso de Pregão Eletrônico",
          text: "Aviso de Pregão Eletrônico nº 123/2026. Objeto: notebooks corporativos.",
          matchedTerms: ["pregao"],
          relatedCnpj: null,
          relatedCompanyName: null,
          publicationType: "BIDDING_NOTICE",
          rawPayload: {},
        },
        {
          id: "mg-1",
          source: "QUERIDO_DIARIO",
          sourceRawId: "mg-1",
          sourceUrl: "https://example.com/mg.pdf",
          publicationDate: "2026-06-20",
          diaryName: "DOE MG",
          city: "Belo Horizonte",
          state: "MG",
          title: "Aviso de Pregão",
          text: "Aviso de Pregão Eletrônico nº 456/2026.",
          matchedTerms: ["pregao"],
          relatedCnpj: null,
          relatedCompanyName: null,
          publicationType: "BIDDING_NOTICE",
          rawPayload: {},
        },
      ],
      warnings: [],
    });

    const { doeSpGazetteConnector } =
      await import("@/server/services/radar/doe-gazette-connectors");

    const result = await doeSpGazetteConnector.fetchEntries({
      date: "2026-06-20",
      maxEntries: 20,
    });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.state).toBe("SP");

    const metadata = doeSpGazetteConnector.extractMetadata(result.entries[0]!);
    expect(metadata.source).toBe("DOE_SP");
    expect(metadata.state).toBe("SP");
    expect(metadata.modality).toBe("Pregão Eletrônico");
    expect(metadata.editalAvailable).toBe(true);
  });

  it("persiste a publicação do DOE_MG no formato oficial", async () => {
    searchQueridoDiarioMock.mockResolvedValue({
      publications: [
        {
          id: "mg-2",
          source: "QUERIDO_DIARIO",
          sourceRawId: "mg-2",
          sourceUrl: "https://example.com/mg-2.txt",
          publicationDate: "2026-06-20",
          diaryName: "DOE MG",
          city: "Belo Horizonte",
          state: "MG",
          title: "Aviso de Licitação",
          text: "Aviso de Licitação - objeto: serviços de limpeza.",
          matchedTerms: ["licitacao"],
          relatedCnpj: null,
          relatedCompanyName: null,
          publicationType: "BIDDING_NOTICE",
          rawPayload: {},
        },
      ],
      warnings: [],
    });

    const { doeMgGazetteConnector } =
      await import("@/server/services/radar/doe-gazette-connectors");
    const [entry] = (
      await doeMgGazetteConnector.fetchEntries({ date: "2026-06-20" })
    ).entries;
    const metadata = doeMgGazetteConnector.extractMetadata(entry!);

    await doeMgGazetteConnector.saveOpportunity(metadata, {
      kind: "NONE",
      matchedId: null,
      matchedSource: null,
      score: 0,
      reason: "no duplicate signal",
    });

    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(upsertMock.mock.calls[0]?.[0]).toMatchObject({
      where: {
        source_contentHash: {
          source: "DOE_MG",
        },
      },
    });
    expect(upsertMock.mock.calls[0]?.[0]?.create?.rawPayload).toMatchObject({
      source: "DOE_MG",
      state: "MG",
    });
  });
});
