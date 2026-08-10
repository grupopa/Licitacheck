import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { postWinCaseService } from "@/server/services/postwin/post-win-case-service";
import { z } from "zod";

const CreatePostWinCaseSchema = z.object({
  opportunityId: z.string().min(1),
  caseName: z.string().optional(),
  agencyName: z.string().optional(),
  agencyCnpj: z.string().optional(),
  wonValueCents: z.number().int().positive().optional(),
  wonAt: z.string().datetime().optional(),
  proposalId: z.string().optional(),
});

const AddExecutionItemSchema = z.object({
  postWinCaseId: z.string().min(1),
  opportunityItemId: z.string().optional(),
  proposalItemId: z.string().optional(),
  itemNumber: z.string().optional(),
  description: z.string().min(1),
  unit: z.string().optional(),
  awardedQuantity: z.number().positive().optional(),
  awardedUnitPrice: z.number().positive().optional(),
  awardedTaxRate: z.number().min(0).max(1).optional(),
});

const AddInstrumentSchema = z.object({
  postWinCaseId: z.string().min(1),
  type: z.enum([
    "CONTRACT",
    "PRICE_REGISTRATION",
    "COMMITMENT",
    "SUPPLY_AUTHORIZATION",
    "OTHER",
  ]),
  number: z.string().min(1),
  description: z.string().optional(),
  issueDate: z.string().datetime(),
  effectiveDate: z.string().datetime().optional(),
  expirationDate: z.string().datetime().optional(),
  valueCents: z.number().int().positive().optional(),
  counterpartyName: z.string().optional(),
  counterpartyDocument: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const CreateSupplyOrderSchema = z.object({
  postWinCaseId: z.string().min(1),
  orderNumber: z.string().min(1),
  orderDate: z.string().datetime().optional(),
  expectedDelivery: z.string().datetime().optional(),
  notes: z.string().optional(),
});

const AddSupplyOrderItemSchema = z.object({
  supplyOrderId: z.string().min(1),
  executionItemId: z.string().optional(),
  description: z.string().min(1),
  unit: z.string().optional(),
  requestedQuantity: z.number().positive(),
  targetUnitPrice: z.number().positive().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUser();
    const { searchParams } = new URL(request.url);

    const postWinCaseId = searchParams.get("id");
    const status = searchParams.get("status") || undefined;
    const limit = searchParams.get("limit")
      ? parseInt(searchParams.get("limit")!)
      : undefined;
    const offset = searchParams.get("offset")
      ? parseInt(searchParams.get("offset")!)
      : undefined;

    if (postWinCaseId) {
      // Get single PostWinCase
      const result = await postWinCaseService.getPostWinCase(
        user.id,
        postWinCaseId
      );
      if (!result) {
        return NextResponse.json({ error: "PostWinCase not found" }, { status: 404 });
      }
      return NextResponse.json(result);
    }

    // List all for user
    const result = await postWinCaseService.listPostWinCases(user.id, {
      status,
      limit,
      offset,
    });
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/postwin error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUser();
    const body = await request.json();
    const parsed = CreatePostWinCaseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const result = await postWinCaseService.createPostWinCase({
      userId: user.id,
      opportunityId: parsed.data.opportunityId,
      caseName: parsed.data.caseName,
      agencyName: parsed.data.agencyName,
      agencyCnpj: parsed.data.agencyCnpj,
      wonValueCents: parsed.data.wonValueCents,
      wonAt: parsed.data.wonAt ? new Date(parsed.data.wonAt) : undefined,
      proposalId: parsed.data.proposalId,
    });

    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (error) {
    console.error("POST /api/postwin error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireCurrentUser();
    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action");

    if (!action) {
      return NextResponse.json(
        { error: "Action required" },
        { status: 400 }
      );
    }

    const body = await request.json();

    switch (action) {
      case "execution-item": {
        const parsed = AddExecutionItemSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json(
            { error: "Invalid request", details: parsed.error.issues },
            { status: 400 }
          );
        }
        const result = await postWinCaseService.addExecutionItem(user.id, parsed.data.postWinCaseId, {
          opportunityItemId: parsed.data.opportunityItemId,
          proposalItemId: parsed.data.proposalItemId,
          itemNumber: parsed.data.itemNumber,
          description: parsed.data.description,
          unit: parsed.data.unit,
          awardedQuantity: parsed.data.awardedQuantity,
          awardedUnitPrice: parsed.data.awardedUnitPrice,
          awardedTaxRate: parsed.data.awardedTaxRate,
        });
        return NextResponse.json(result, { status: 201 });
      }

      case "instrument": {
        const parsed = AddInstrumentSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json(
            { error: "Invalid request", details: parsed.error.issues },
            { status: 400 }
          );
        }
        const result = await postWinCaseService.addInstrument(user.id, parsed.data.postWinCaseId, {
          type: parsed.data.type,
          number: parsed.data.number,
          description: parsed.data.description,
          issueDate: new Date(parsed.data.issueDate),
          effectiveDate: parsed.data.effectiveDate ? new Date(parsed.data.effectiveDate) : undefined,
          expirationDate: parsed.data.expirationDate ? new Date(parsed.data.expirationDate) : undefined,
          valueCents: parsed.data.valueCents,
          counterpartyName: parsed.data.counterpartyName,
          counterpartyDocument: parsed.data.counterpartyDocument,
          metadata: parsed.data.metadata,
        });
        return NextResponse.json(result, { status: 201 });
      }

      case "supply-order": {
        const parsed = CreateSupplyOrderSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json(
            { error: "Invalid request", details: parsed.error.issues },
            { status: 400 }
          );
        }
        const result = await postWinCaseService.createSupplyOrder(user.id, parsed.data.postWinCaseId, {
          orderNumber: parsed.data.orderNumber,
          orderDate: parsed.data.orderDate ? new Date(parsed.data.orderDate) : undefined,
          expectedDelivery: parsed.data.expectedDelivery ? new Date(parsed.data.expectedDelivery) : undefined,
          notes: parsed.data.notes,
        });
        return NextResponse.json(result, { status: 201 });
      }

      case "supply-order-item": {
        const parsed = AddSupplyOrderItemSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json(
            { error: "Invalid request", details: parsed.error.issues },
            { status: 400 }
          );
        }
        const result = await postWinCaseService.addSupplyOrderItem(user.id, parsed.data.supplyOrderId, {
          executionItemId: parsed.data.executionItemId,
          description: parsed.data.description,
          unit: parsed.data.unit,
          requestedQuantity: parsed.data.requestedQuantity,
          targetUnitPrice: parsed.data.targetUnitPrice,
        });
        return NextResponse.json(result, { status: 201 });
      }

      case "update": {
        const { postWinCaseId, ...updateData } = body;
        if (!postWinCaseId) {
          return NextResponse.json(
            { error: "postWinCaseId required" },
            { status: 400 }
          );
        }
        const result = await postWinCaseService.updatePostWinCase(
          user.id,
          postWinCaseId,
          updateData
        );
        if (!result) {
          return NextResponse.json({ error: "Not found" }, { status: 404 });
        }
        return NextResponse.json(result);
      }

      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (error) {
    console.error("PUT /api/postwin error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
