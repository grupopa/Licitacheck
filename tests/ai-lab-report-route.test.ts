import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  return {
    requireCurrentUserForApi: vi.fn(),
    getAnalysisDetail: vi.fn(),
    readAiInsightFromSnapshot: vi.fn(),
    getOrProvisionAiLabKey: vi.fn(),
    downloadAiLabEditalReportPdf: vi.fn(),
  };
});

vi.mock("@/server/auth/session", () => ({
  requireCurrentUserForApi: mocks.requireCurrentUserForApi,
}));

vi.mock("@/server/services/analysis-service", () => ({
  getAnalysisDetail: mocks.getAnalysisDetail,
}));

vi.mock("@/lib/report-snapshot", () => ({
  readAiInsightFromSnapshot: mocks.readAiInsightFromSnapshot,
}));

vi.mock("@/server/services/ai/ai-lab-client", () => ({
  getOrProvisionAiLabKey: mocks.getOrProvisionAiLabKey,
  downloadAiLabEditalReportPdf: mocks.downloadAiLabEditalReportPdf,
}));

describe("GET /api/analyses/[id]/ai-lab-report.pdf", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.requireCurrentUserForApi.mockReset();
    mocks.getAnalysisDetail.mockReset();
    mocks.readAiInsightFromSnapshot.mockReset();
    mocks.getOrProvisionAiLabKey.mockReset();
    mocks.downloadAiLabEditalReportPdf.mockReset();
  });

  it("retorna 404 quando análise não pertence ao usuário ou não existe", async () => {
    const { GET } = await import("@/app/api/analyses/[id]/ai-lab-report.pdf/route");

    mocks.requireCurrentUserForApi.mockResolvedValue({
      id: "user-1",
      name: "Usuário",
      email: "user@example.com",
      aiLabApiKey: null,
      subscription: { plan: { key: "PRO" } },
    });
    mocks.getAnalysisDetail.mockResolvedValue(null);

    const response = await GET(new Request("http://localhost/api/analyses/a1/ai-lab-report.pdf"), {
      params: Promise.resolve({ id: "a1" }),
    });

    expect(response.status).toBe(404);
  });

  it("retorna PDF quando análise e payload AI LAB estão disponíveis", async () => {
    const { GET } = await import("@/app/api/analyses/[id]/ai-lab-report.pdf/route");

    mocks.requireCurrentUserForApi.mockResolvedValue({
      id: "user-1",
      name: "Usuário",
      email: "user@example.com",
      aiLabApiKey: "stored-key",
      subscription: { plan: { key: "PRO" } },
    });
    mocks.getAnalysisDetail.mockResolvedValue({
      generatedReports: [{ contentSnapshot: { ok: true } }],
    });
    mocks.readAiInsightFromSnapshot.mockReturnValue({
      aiLabAnalysisRunId: "run-55",
      aiLabProfessionalReport: { resumo: "ok" },
      aiLabRawResponse: { professionalReport: { resumo: "ok" } },
    });
    mocks.getOrProvisionAiLabKey.mockResolvedValue("effective-key");
    mocks.downloadAiLabEditalReportPdf.mockResolvedValue({
      filename: "relatorio-analise-edital-a1.pdf",
      content: Buffer.from([1, 2, 3]),
    });

    const response = await GET(new Request("http://localhost/api/analyses/a1/ai-lab-report.pdf"), {
      params: Promise.resolve({ id: "a1" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toContain("relatorio-analise-edital-a1.pdf");
    expect(mocks.downloadAiLabEditalReportPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        analysisId: "a1",
        analysisRunId: "run-55",
      })
    );
  });
});
