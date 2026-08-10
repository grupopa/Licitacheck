import { describe, expect, it, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => {
  const requireCurrentUserForApi = vi.fn();
  const handleApiRouteError = vi.fn();
  const generateProfileEmbedding = vi.fn();
  const prisma = {
    userBusinessProfile: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
  };

  return {
    requireCurrentUserForApi,
    handleApiRouteError,
    generateProfileEmbedding,
    prisma,
  };
});

vi.mock("@/server/auth/session", () => ({
  requireCurrentUserForApi: mocks.requireCurrentUserForApi,
}));

vi.mock("@/server/http/api-response", () => ({
  handleApiRouteError: mocks.handleApiRouteError,
}));

vi.mock("@/server/services/embeddings/profile-embedding-pipeline", () => ({
  generateProfileEmbedding: mocks.generateProfileEmbedding,
}));

vi.mock("@/server/infra/database/db", () => ({
  prisma: mocks.prisma,
}));

describe("GET /api/radar/business-profile-matching", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.requireCurrentUserForApi.mockReset();
    mocks.prisma.userBusinessProfile.findUnique.mockReset();
  });

  it("returns empty arrays when no profile exists", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });
    mocks.prisma.userBusinessProfile.findUnique.mockResolvedValue(null);

    const { GET } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await GET(new Request("http://localhost/api/radar/business-profile-matching"));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.keywordHints).toEqual([]);
    expect(data.areasOfExpertise).toEqual([]);
    expect(data.avoidedKeywords).toEqual([]);
  });

  it("returns profile data when profile exists", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });
    mocks.prisma.userBusinessProfile.findUnique.mockResolvedValue({
      keywordHints: ["notebook", "servidor"],
      areasOfExpertise: ["Tecnologia"],
      avoidedKeywords: ["treinamento"],
      profileEmbeddingUpdatedAt: new Date("2026-08-01T00:00:00.000Z"),
    });

    const { GET } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await GET(new Request("http://localhost/api/radar/business-profile-matching"));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.keywordHints).toEqual(["notebook", "servidor"]);
    expect(data.areasOfExpertise).toEqual(["Tecnologia"]);
    expect(data.avoidedKeywords).toEqual(["treinamento"]);
    expect(data.embeddingLastUpdated).toBe("2026-08-01T00:00:00.000Z");
  });
});

describe("PUT /api/radar/business-profile-matching", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.requireCurrentUserForApi.mockReset();
    mocks.prisma.userBusinessProfile.upsert.mockReset();
    mocks.generateProfileEmbedding.mockReset();
  });

  it("creates profile with matching fields when none exists", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });
    mocks.prisma.userBusinessProfile.upsert.mockResolvedValue({
      keywordHints: ["notebook"],
      areasOfExpertise: ["Tecnologia"],
      avoidedKeywords: ["treinamento"],
    });

    const { PUT } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await PUT(
      new Request("http://localhost/api/radar/business-profile-matching", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordHints: ["notebook"],
          areasOfExpertise: ["Tecnologia"],
          avoidedKeywords: ["treinamento"],
        }),
      })
    );

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.ok).toBe(true);
    expect(data.keywordHints).toEqual(["notebook"]);
  });

  it("updates existing profile fields", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });
    mocks.prisma.userBusinessProfile.upsert.mockResolvedValue({
      keywordHints: ["novo-termo"],
      areasOfExpertise: ["Engenharia"],
      avoidedKeywords: [],
    });

    const { PUT } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await PUT(
      new Request("http://localhost/api/radar/business-profile-matching", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordHints: ["novo-termo"],
          areasOfExpertise: ["Engenharia"],
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.prisma.userBusinessProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1" },
        update: expect.objectContaining({
          keywordHints: ["novo-termo"],
          areasOfExpertise: ["Engenharia"],
        }),
      })
    );
  });

  it("normalizes and deduplicates tags on save", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });
    mocks.prisma.userBusinessProfile.upsert.mockImplementation(async ({ update }: { update: { keywordHints: string[] } }) => ({
      ...update,
      keywordHints: update.keywordHints,
      areasOfExpertise: [],
      avoidedKeywords: [],
    }));

    const { PUT } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await PUT(
      new Request("http://localhost/api/radar/business-profile-matching", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordHints: ["notebook", "NOTEBOOK", "Servidor", "notebook"],
        }),
      })
    );

    expect(response.status).toBe(200);

    // Verify the upsert was called
    expect(mocks.prisma.userBusinessProfile.upsert).toHaveBeenCalled();

    // Get the actual call arguments
    const callArgs = mocks.prisma.userBusinessProfile.upsert.mock.calls[0][0];
    const calledKeywordHints = callArgs.update?.keywordHints || callArgs.create?.keywordHints;

    // Deduplication: NOTEBOOK and notebook are duplicates (normalized to lowercase for comparison)
    // But "Servidor" is a different word
    expect(calledKeywordHints).toHaveLength(2);
    const normalized = calledKeywordHints.map(t => t.toLowerCase()).sort();
    expect(normalized).toEqual(["notebook", "servidor"]);
  });

  it("regenerates embedding when requested", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });
    mocks.prisma.userBusinessProfile.upsert.mockResolvedValue({
      keywordHints: ["notebook"],
      areasOfExpertise: [],
      avoidedKeywords: [],
    });
    mocks.generateProfileEmbedding.mockResolvedValue(undefined);

    const { PUT } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await PUT(
      new Request("http://localhost/api/radar/business-profile-matching", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordHints: ["notebook"],
          regenerateEmbedding: true,
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.generateProfileEmbedding).toHaveBeenCalledWith("user-1");
  });

  it("returns error for invalid payload", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await PUT(
      new Request("http://localhost/api/radar/business-profile-matching", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordHints: [""], // empty string not allowed
        }),
      })
    );

    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe("Dados invalidos.");
  });

  it("returns ok when no changes and no regenerate", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/radar/business-profile-matching/route");

    const response = await PUT(
      new Request("http://localhost/api/radar/business-profile-matching", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.prisma.userBusinessProfile.upsert).not.toHaveBeenCalled();
  });
});
