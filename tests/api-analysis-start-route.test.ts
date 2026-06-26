import { describe, expect, it, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => {
  const revalidatePath = vi.fn();
  const createUserNotification = vi.fn();
  const requireCurrentUserForApi = vi.fn();
  const startRadarOpportunityAnalysis = vi.fn();
  const getRadarAnalysisStatus = vi.fn();
  const handleApiRouteError = vi.fn();

  return {
    revalidatePath,
    createUserNotification,
    requireCurrentUserForApi,
    startRadarOpportunityAnalysis,
    getRadarAnalysisStatus,
    handleApiRouteError,
  };
});

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/server/auth/session", () => ({
  requireCurrentUserForApi: mocks.requireCurrentUserForApi,
}));

vi.mock("@/server/http/api-response", () => ({
  handleApiRouteError: mocks.handleApiRouteError,
}));

vi.mock("@/server/services/notifications/user-notification-service", () => ({
  createUserNotification: mocks.createUserNotification,
}));

vi.mock("@/server/services/radar/radar-opportunity-service", () => ({
  getRadarAnalysisStatus: mocks.getRadarAnalysisStatus,
  startRadarOpportunityAnalysis: mocks.startRadarOpportunityAnalysis,
}));

describe("POST /api/analysis/start", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.revalidatePath.mockReset();
    mocks.createUserNotification.mockReset();
    mocks.requireCurrentUserForApi.mockReset();
    mocks.startRadarOpportunityAnalysis.mockReset();
    mocks.getRadarAnalysisStatus.mockReset();
    mocks.handleApiRouteError.mockReset();
  });

  it("returns 202 Accepted while the analysis is processing", async () => {
    mocks.requireCurrentUserForApi.mockResolvedValue({ id: "user-1" });
    mocks.startRadarOpportunityAnalysis.mockResolvedValue({
      editalId: "12345678000199-1-000123/2025",
      analysisId: "analysis-1",
      status: "PROCESSING",
      message: "Edital enviado para analise.",
    });
    mocks.getRadarAnalysisStatus.mockResolvedValue({
      analysisId: "analysis-1",
      analysisRunId: "run-1",
      jobId: "job-1",
      lifecycleStatus: "processing",
      pipelineStatus: "PROCESSING",
      reportSource: "snapshot",
      reportReady: false,
      pdfAvailable: false,
      reportUrl: "/opportunities/analysis-1",
      pdfUrl: null,
      decision: null,
      summary: null,
      professionalReport: null,
      analysisDocumentBundle: null,
      updatedAt: "2026-06-23T15:00:00.000Z",
    });

    const { POST } = await import("@/app/api/analysis/start/route");

    const response = await POST(
      new Request("http://localhost/api/analysis/start", {
        method: "POST",
        body: JSON.stringify({
          editalId: "12345678000199-1-000123/2025",
          reanalyze: false,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(202);
    expect(response.headers.get("Location")).toBe("/api/analysis/status/analysis-1");
    expect(response.headers.get("Retry-After")).toBe("5");

    const payload = (await response.json()) as {
      analysisId?: string;
      pollUrl?: string | null;
      status?: string;
      jobId?: string | null;
    };

    expect(payload.analysisId).toBe("analysis-1");
    expect(payload.pollUrl).toBe("/api/analysis/status/analysis-1");
    expect(payload.status).toBe("processing");
    expect(payload.jobId).toBe("job-1");
    expect(mocks.createUserNotification).toHaveBeenCalledTimes(1);
  });
});
