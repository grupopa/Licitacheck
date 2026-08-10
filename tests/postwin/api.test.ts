import { describe, expect, it, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => {
  const requireCurrentUser = vi.fn();
  const postWinCaseService = {
    getPostWinCase: vi.fn(),
    listPostWinCases: vi.fn(),
    createPostWinCase: vi.fn(),
    updatePostWinCase: vi.fn(),
    addExecutionItem: vi.fn(),
    addInstrument: vi.fn(),
    createSupplyOrder: vi.fn(),
    addSupplyOrderItem: vi.fn(),
  };

  return {
    requireCurrentUser,
    postWinCaseService,
  };
});

vi.mock("@/server/auth/session", () => ({
  requireCurrentUser: mocks.requireCurrentUser,
}));

vi.mock("@/server/services/postwin/post-win-case-service", () => ({
  postWinCaseService: mocks.postWinCaseService,
}));

describe("POST /api/postwin", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("returns 201 when PostWinCase is created", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.createPostWinCase.mockResolvedValue({
      created: true,
      postWinCase: {
        id: "pw-123",
        userId: "user-1",
        opportunityId: "opp-123",
        caseName: "Test Case",
        status: "DRAFT",
        instruments: [],
        executionItems: [],
        supplyOrders: [],
      },
    });

    const { POST } = await import("@/app/api/postwin/route");

    const response = await POST(
      new Request("http://localhost/api/postwin", {
        method: "POST",
        body: JSON.stringify({
          opportunityId: "opp-123",
          caseName: "Test Case",
          wonValueCents: 50000,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(201);
    const payload = (await response.json()) as { postWinCase?: { id?: string } };
    expect(payload.postWinCase?.id).toBe("pw-123");
  });

  it("returns 200 when PostWinCase already exists (idempotent)", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.createPostWinCase.mockResolvedValue({
      created: false,
      postWinCase: {
        id: "pw-existing",
        userId: "user-1",
        opportunityId: "opp-123",
        caseName: "Existing Case",
        status: "DRAFT",
        instruments: [],
        executionItems: [],
        supplyOrders: [],
      },
    });

    const { POST } = await import("@/app/api/postwin/route");

    const response = await POST(
      new Request("http://localhost/api/postwin", {
        method: "POST",
        body: JSON.stringify({
          opportunityId: "opp-123",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(200);
  });

  it("returns 400 when opportunityId is missing", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/postwin/route");

    const response = await POST(
      new Request("http://localhost/api/postwin", {
        method: "POST",
        body: JSON.stringify({}),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error?: string; details?: unknown };
    expect(payload.error).toBe("Invalid request");
    expect(payload.details).toBeDefined();
  });

  it("returns 400 when opportunityId is empty string", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/postwin/route");

    const response = await POST(
      new Request("http://localhost/api/postwin", {
        method: "POST",
        body: JSON.stringify({
          opportunityId: "",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
  });

  it("returns 400 when wonValueCents is not a positive integer", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/postwin/route");

    const response = await POST(
      new Request("http://localhost/api/postwin", {
        method: "POST",
        body: JSON.stringify({
          opportunityId: "opp-123",
          wonValueCents: -100,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
  });

  it("accepts valid optional fields", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.createPostWinCase.mockResolvedValue({
      created: true,
      postWinCase: {
        id: "pw-123",
        userId: "user-1",
        opportunityId: "opp-123",
        caseName: "Custom Name",
        status: "DRAFT",
        agencyName: "Test Agency",
        agencyCnpj: "12345678000199",
        wonValueCents: 100000,
        wonAt: "2024-01-15T10:00:00.000Z",
        proposalId: "prop-123",
        instruments: [],
        executionItems: [],
        supplyOrders: [],
      },
    });

    const { POST } = await import("@/app/api/postwin/route");

    const response = await POST(
      new Request("http://localhost/api/postwin", {
        method: "POST",
        body: JSON.stringify({
          opportunityId: "opp-123",
          caseName: "Custom Name",
          agencyName: "Test Agency",
          agencyCnpj: "12345678000199",
          wonValueCents: 100000,
          wonAt: "2024-01-15T10:00:00.000Z",
          proposalId: "prop-123",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(201);
  });
});

describe("GET /api/postwin", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("returns list of PostWinCases", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.listPostWinCases.mockResolvedValue({
      items: [
        { id: "pw-1", caseName: "Case 1", status: "DRAFT", _count: { instruments: 0, executionItems: 0, supplyOrders: 0 } },
        { id: "pw-2", caseName: "Case 2", status: "ACTIVE", _count: { instruments: 1, executionItems: 2, supplyOrders: 1 } },
      ],
      total: 2,
    });

    const { GET } = await import("@/app/api/postwin/route");

    const response = await GET(
      new Request("http://localhost/api/postwin")
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { items?: Array<{ id: string }>; total?: number };
    expect(payload.items).toHaveLength(2);
    expect(payload.total).toBe(2);
    expect(payload.items?.[0].id).toBe("pw-1");
  });

  it("returns filtered list by status", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.listPostWinCases.mockResolvedValue({
      items: [
        { id: "pw-1", caseName: "Active Case", status: "ACTIVE", _count: { instruments: 0, executionItems: 0, supplyOrders: 0 } },
      ],
      total: 1,
    });

    const { GET } = await import("@/app/api/postwin/route");

    const response = await GET(
      new Request("http://localhost/api/postwin?status=ACTIVE")
    );

    expect(response.status).toBe(200);
    expect(mocks.postWinCaseService.listPostWinCases).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ status: "ACTIVE" })
    );
  });

  it("returns paginated list", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.listPostWinCases.mockResolvedValue({
      items: [{ id: "pw-1", caseName: "Case 1", status: "DRAFT", _count: { instruments: 0, executionItems: 0, supplyOrders: 0 } }],
      total: 50,
    });

    const { GET } = await import("@/app/api/postwin/route");

    const response = await GET(
      new Request("http://localhost/api/postwin?limit=10&offset=0")
    );

    expect(response.status).toBe(200);
    expect(mocks.postWinCaseService.listPostWinCases).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ limit: 10, offset: 0 })
    );
  });

  it("returns single PostWinCase when id is provided", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.getPostWinCase.mockResolvedValue({
      id: "pw-123",
      userId: "user-1",
      opportunityId: "opp-123",
      caseName: "Test Case",
      status: "DRAFT",
      wonValueCents: 50000,
      wonAt: new Date("2024-01-15"),
      agencyName: "Test Agency",
      agencyCnpj: "12345678000199",
      createdAt: new Date(),
      instruments: [{ id: "inst-1", type: "CONTRACT", number: "001", valueCents: 50000, status: "ACTIVE" }],
      executionItems: [{ id: "exec-1", description: "Item 1", awardedQuantity: 10, deliveredQuantity: 5, status: "IN_PROGRESS" }],
      supplyOrders: [{ id: "so-1", orderNumber: "SO-001", status: "ISSUED", items: [] }],
    });

    const { GET } = await import("@/app/api/postwin/route");

    const response = await GET(
      new Request("http://localhost/api/postwin?id=pw-123")
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { id?: string; instruments?: Array<unknown> };
    expect(payload.id).toBe("pw-123");
    expect(payload.instruments).toHaveLength(1);
  });

  it("returns 404 when single PostWinCase not found", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.getPostWinCase.mockResolvedValue(null);

    const { GET } = await import("@/app/api/postwin/route");

    const response = await GET(
      new Request("http://localhost/api/postwin?id=non-existent")
    );

    expect(response.status).toBe(404);
    const payload = (await response.json()) as { error?: string };
    expect(payload.error).toBe("PostWinCase not found");
  });
});

describe("PUT /api/postwin", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("returns 400 when action is missing", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin", {
        method: "PUT",
        body: JSON.stringify({}),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error?: string };
    expect(payload.error).toBe("Action required");
  });

  it("returns 400 for unknown action", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=unknown", {
        method: "PUT",
        body: JSON.stringify({}),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error?: string };
    expect(payload.error).toBe("Unknown action");
  });

  it("updates PostWinCase with action=update", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.updatePostWinCase.mockResolvedValue({
      id: "pw-123",
      caseName: "Updated Name",
      status: "ACTIVE",
    });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=update", {
        method: "PUT",
        body: JSON.stringify({
          postWinCaseId: "pw-123",
          caseName: "Updated Name",
          status: "ACTIVE",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(200);
    const payload = (await response.json()) as { id?: string; caseName?: string };
    expect(payload.id).toBe("pw-123");
    expect(mocks.postWinCaseService.updatePostWinCase).toHaveBeenCalledWith(
      "user-1",
      "pw-123",
      expect.objectContaining({ caseName: "Updated Name", status: "ACTIVE" })
    );
  });

  it("returns 404 when updating non-existent PostWinCase", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.updatePostWinCase.mockResolvedValue(null);

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=update", {
        method: "PUT",
        body: JSON.stringify({
          postWinCaseId: "non-existent",
          caseName: "Updated Name",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(404);
    const payload = (await response.json()) as { error?: string };
    expect(payload.error).toBe("Not found");
  });

  it("returns 400 when postWinCaseId is missing in update action", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=update", {
        method: "PUT",
        body: JSON.stringify({
          caseName: "Updated Name",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error?: string };
    expect(payload.error).toBe("postWinCaseId required");
  });

  it("adds execution item with action=execution-item", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.addExecutionItem.mockResolvedValue({
      id: "exec-1",
      postWinCaseId: "pw-123",
      description: "New Item",
      status: "PENDING",
    });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=execution-item", {
        method: "PUT",
        body: JSON.stringify({
          postWinCaseId: "pw-123",
          description: "New Item",
          awardedQuantity: 100,
          awardedUnitPrice: 50.00,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(201);
    const payload = (await response.json()) as { id?: string };
    expect(payload.id).toBe("exec-1");
  });

  it("adds instrument with action=instrument", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.addInstrument.mockResolvedValue({
      id: "inst-1",
      postWinCaseId: "pw-123",
      type: "CONTRACT",
      number: "001/2025",
      status: "DRAFT",
    });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=instrument", {
        method: "PUT",
        body: JSON.stringify({
          postWinCaseId: "pw-123",
          type: "CONTRACT",
          number: "001/2025",
          issueDate: "2024-01-15T10:00:00.000Z",
          valueCents: 50000,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(201);
    const payload = (await response.json()) as { id?: string };
    expect(payload.id).toBe("inst-1");
  });

  it("rejects invalid instrument type", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=instrument", {
        method: "PUT",
        body: JSON.stringify({
          postWinCaseId: "pw-123",
          type: "INVALID_TYPE",
          number: "001/2025",
          issueDate: "2024-01-15T10:00:00.000Z",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
  });

  it("rejects missing required fields for execution-item", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=execution-item", {
        method: "PUT",
        body: JSON.stringify({
          postWinCaseId: "pw-123",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as { error?: string; details?: unknown };
    expect(payload.error).toBe("Invalid request");
    expect(payload.details).toBeDefined();
  });

  it("creates supply order with action=supply-order", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.createSupplyOrder.mockResolvedValue({
      id: "so-1",
      postWinCaseId: "pw-123",
      orderNumber: "SO-001",
      status: "DRAFT",
    });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=supply-order", {
        method: "PUT",
        body: JSON.stringify({
          postWinCaseId: "pw-123",
          orderNumber: "SO-001",
          orderDate: "2024-01-15T10:00:00.000Z",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(201);
    const payload = (await response.json()) as { id?: string };
    expect(payload.id).toBe("so-1");
  });

  it("adds supply order item with action=supply-order-item", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.postWinCaseService.addSupplyOrderItem.mockResolvedValue({
      id: "soi-1",
      supplyOrderId: "so-1",
      description: "Item 1",
      requestedQuantity: 10,
      status: "PENDING",
    });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=supply-order-item", {
        method: "PUT",
        body: JSON.stringify({
          supplyOrderId: "so-1",
          description: "Item 1",
          requestedQuantity: 10,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(201);
    const payload = (await response.json()) as { id?: string };
    expect(payload.id).toBe("soi-1");
  });

  it("rejects invalid requestedQuantity for supply-order-item", async () => {
    mocks.requireCurrentUser.mockResolvedValue({ id: "user-1" });

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=supply-order-item", {
        method: "PUT",
        body: JSON.stringify({
          supplyOrderId: "so-1",
          description: "Item 1",
          requestedQuantity: -5,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(400);
  });
});

describe("Authentication", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("requires authentication for GET", async () => {
    mocks.requireCurrentUser.mockRejectedValue(new Error("Unauthorized"));

    const { GET } = await import("@/app/api/postwin/route");

    // When requireCurrentUser throws, the route catches it and returns 500
    // In real Next.js with middleware, it would return 401
    const response = await GET(
      new Request("http://localhost/api/postwin")
    );

    expect(response.status).toBe(500);
  });

  it("requires authentication for POST", async () => {
    mocks.requireCurrentUser.mockRejectedValue(new Error("Unauthorized"));

    const { POST } = await import("@/app/api/postwin/route");

    const response = await POST(
      new Request("http://localhost/api/postwin", {
        method: "POST",
        body: JSON.stringify({ opportunityId: "opp-123" }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(500);
  });

  it("requires authentication for PUT", async () => {
    mocks.requireCurrentUser.mockRejectedValue(new Error("Unauthorized"));

    const { PUT } = await import("@/app/api/postwin/route");

    const response = await PUT(
      new Request("http://localhost/api/postwin?action=update", {
        method: "PUT",
        body: JSON.stringify({ postWinCaseId: "pw-123" }),
        headers: {
          "Content-Type": "application/json",
        },
      })
    );

    expect(response.status).toBe(500);
  });
});
