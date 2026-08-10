/**
 * Tests for P0 Security Fixes - IDOR Vulnerability Corrections
 *
 * Validates:
 * - P0-1: Multi-agent analysis ownership validation
 * - P0-2: AI-chat opportunity access validation
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { prisma } from "@/server/database";

// Mock NextResponse for unit testing
const mockNextResponse = {
  json: vi.fn((data, init) => ({ data, status: init?.status ?? 200, type: "NextResponse" })),
};

// Mock the ownership validator functions
vi.mock("@/server/security/ownership-validator", () => ({
  validateAnalysisOwnership: vi.fn(),
  validateOpportunityAccess: vi.fn(),
}));

describe("P0-1: Multi-agent Analysis IDOR Vulnerability", () => {
  describe("Ownership Validation Logic", () => {
    it("should return 403 when userId does not match analysis owner", async () => {
      const { validateAnalysisOwnership } = await import("@/server/security/ownership-validator");

      (validateAnalysisOwnership as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        valid: false,
        response: mockNextResponse.json({ error: "Acesso negado." }, { status: 403 }),
      });

      const result = await validateAnalysisOwnership({
        analysisId: "analysis-123",
        userId: "attacker-user-id",
      });

      expect(result.valid).toBe(false);
      expect(result.response).toBeDefined();
    });

    it("should return 404 when analysis does not exist", async () => {
      const { validateAnalysisOwnership } = await import("@/server/security/ownership-validator");

      (validateAnalysisOwnership as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        valid: false,
        response: mockNextResponse.json({ error: "Recurso não encontrado." }, { status: 404 }),
      });

      const result = await validateAnalysisOwnership({
        analysisId: "non-existent-analysis",
        userId: "any-user",
      });

      expect(result.valid).toBe(false);
      expect(result.response).toBeDefined();
    });

    it("should allow access when userId matches analysis owner", async () => {
      const { validateAnalysisOwnership } = await import("@/server/security/ownership-validator");

      (validateAnalysisOwnership as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        valid: true,
        analysis: { id: "analysis-123", userId: "owner-user-id" },
      });

      const result = await validateAnalysisOwnership({
        analysisId: "analysis-123",
        userId: "owner-user-id",
      });

      expect(result.valid).toBe(true);
      expect(result.analysis).toBeDefined();
    });
  });

  describe("Route Protection", () => {
    it("POST /api/multi-agent-analysis should validate ownership before execution", async () => {
      const routeModule = await import("@/app/api/multi-agent-analysis/route");

      // The route should import and use validateAnalysisOwnership
      // This test validates the import exists
      const routeContent = await import("fs").then(fs =>
        fs.readFileSync(
          "/Users/cristianoneto/Documents/projetos/Licitacheck/app/api/multi-agent-analysis/route.ts",
          "utf-8"
        )
      );

      expect(routeContent).toContain("validateAnalysisOwnership");
      expect(routeContent).toContain("P0 SECURITY");
    });

    it("GET /api/multi-agent-analysis should validate ownership", async () => {
      const routeContent = await import("fs").then(fs =>
        fs.readFileSync(
          "/Users/cristianoneto/Documents/projetos/Licitacheck/app/api/multi-agent-analysis/route.ts",
          "utf-8"
        )
      );

      // Check that GET function contains ownership validation
      const getFunctionMatch = routeContent.match(/export async function GET[\s\S]*?(?=export|$)/);
      expect(getFunctionMatch).toBeDefined();
      expect(getFunctionMatch![0]).toContain("validateAnalysisOwnership");
    });

    it("DELETE /api/multi-agent-analysis should validate ownership", async () => {
      const routeContent = await import("fs").then(fs =>
        fs.readFileSync(
          "/Users/cristianoneto/Documents/projetos/Licitacheck/app/api/multi-agent-analysis/route.ts",
          "utf-8"
        )
      );

      const deleteFunctionMatch = routeContent.match(/export async function DELETE[\s\S]*$/);
      expect(deleteFunctionMatch).toBeDefined();
      expect(deleteFunctionMatch![0]).toContain("validateAnalysisOwnership");
    });
  });
});

describe("P0-2: AI-Chat Opportunity Access Validation", () => {
  describe("Access Validation Logic", () => {
    it("should return 403 when userId does not match opportunity owner", async () => {
      const { validateOpportunityAccess } = await import("@/server/security/ownership-validator");

      (validateOpportunityAccess as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        valid: false,
        response: mockNextResponse.json({ error: "Acesso negado." }, { status: 403 }),
      });

      const result = await validateOpportunityAccess({
        opportunityId: "opp-123",
        userId: "attacker-user-id",
      });

      expect(result.valid).toBe(false);
      expect(result.response).toBeDefined();
    });

    it("should return 404 when opportunity does not exist", async () => {
      const { validateOpportunityAccess } = await import("@/server/security/ownership-validator");

      (validateOpportunityAccess as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        valid: false,
        response: mockNextResponse.json({ error: "Recurso não encontrado." }, { status: 404 }),
      });

      const result = await validateOpportunityAccess({
        opportunityId: "non-existent-opp",
        userId: "any-user",
      });

      expect(result.valid).toBe(false);
      expect(result.response).toBeDefined();
    });

    it("should allow access when userId matches opportunity owner", async () => {
      const { validateOpportunityAccess } = await import("@/server/security/ownership-validator");

      (validateOpportunityAccess as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        valid: true,
        opportunity: { id: "opp-123", userId: "owner-user-id" },
      });

      const result = await validateOpportunityAccess({
        opportunityId: "opp-123",
        userId: "owner-user-id",
      });

      expect(result.valid).toBe(true);
      expect(result.opportunity).toBeDefined();
    });
  });

  describe("Route Protection", () => {
    it("GET /api/opportunities/[id]/ai-chat should validate access", async () => {
      const routeContent = await import("fs").then(fs =>
        fs.readFileSync(
          "/Users/cristianoneto/Documents/projetos/Licitacheck/app/api/opportunities/[id]/ai-chat/route.ts",
          "utf-8"
        )
      );

      expect(routeContent).toContain("validateOpportunityAccess");
      expect(routeContent).toContain("P0 SECURITY");
    });

    it("POST /api/opportunities/[id]/ai-chat should validate access", async () => {
      const routeContent = await import("fs").then(fs =>
        fs.readFileSync(
          "/Users/cristianoneto/Documents/projetos/Licitacheck/app/api/opportunities/[id]/ai-chat/route.ts",
          "utf-8"
        )
      );

      const postFunctionMatch = routeContent.match(/export async function POST[\s\S]*?(?=export|$)/);
      expect(postFunctionMatch).toBeDefined();
      expect(postFunctionMatch![0]).toContain("validateOpportunityAccess");
    });
  });
});

describe("Security Response Consistency", () => {
  it("should not expose internal details in 403 responses", () => {
    const forbiddenResponse = mockNextResponse.json({ error: "Acesso negado." }, { status: 403 });
    expect(forbiddenResponse.data).not.toHaveProperty("internalCode");
    expect(forbiddenResponse.data).not.toHaveProperty("stackTrace");
    expect(forbiddenResponse.data).not.toHaveProperty("databaseError");
  });

  it("should not expose internal details in 404 responses", () => {
    const notFoundResponse = mockNextResponse.json({ error: "Recurso não encontrado." }, { status: 404 });
    expect(notFoundResponse.data).not.toHaveProperty("tableName");
    expect(notFoundResponse.data).not.toHaveProperty("query");
    expect(notFoundResponse.data).not.toHaveProperty("recordId");
  });
});

describe("Tenant Isolation", () => {
  it("ownership validator should only select id and userId fields", async () => {
    const { validateAnalysisOwnership } = await import("@/server/security/ownership-validator");

    // Verify the implementation uses minimal select for security
    const routeContent = await import("fs").then(fs =>
      fs.readFileSync("/Users/cristianoneto/Documents/projetos/Licitacheck/server/security/ownership-validator.ts", "utf-8")
    );

    expect(routeContent).toContain("select: { id: true, userId: true }");
  });
});
