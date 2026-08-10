import { Decimal } from "decimal.js";
import { prisma } from "@/server/infra/database/db";

export interface FinancialSummary {
  postWinCaseId: string;
  opportunityId: string;
  wonValueCents: number | null;

  // Revenue layers
  awardedRevenueCents: number;
  orderedRevenueCents: number;
  deliveredRevenueCents: number;
  acceptedRevenueCents: number;
  invoicedRevenueCents: number;
  receivedRevenueCents: number;
  pendingInvoiceCents: number;
  pendingPaymentCents: number;

  // Cost layers
  estimatedPurchaseCostCents: number;
  committedPurchaseCostCents: number;
  actualPurchaseCostCents: number;
  operationalCostsCents: number;
  totalActualCostsCents: number;

  // Profitability
  estimatedProfitCents: number;
  actualProfitCents: number;
  estimatedMarginPercent: number;
  actualMarginPercent: number;
  marginDiffPercent: number;

  // Cash position
  receivedCents: number;
  outstandingCents: number;
  overdueCents: number;

  // Breakdown
  operationalCostBreakdown: Record<string, number>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    totalCents: number;
    status: string;
    issuedAt: string;
    dueDate: string | null;
  }>;
  receivables: Array<{
    id: string;
    receivableNumber: string;
    totalCents: number;
    paidCents: number;
    outstandingCents: number;
    dueDate: string;
    status: string;
    isOverdue: boolean;
  }>;
}

export class FinancialResultService {
  /**
   * Calculate complete financial summary for a PostWinCase
   * This is the single source of truth for financial calculations
   */
  async getFinancialSummary(userId: string, postWinCaseId: string): Promise<FinancialSummary> {
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
      include: {
        executionItems: {
          include: {
            supplyOrderItems: {
              include: {
                purchaseOrderItems: {
                  include: { receiptItems: { include: { inboundReceipt: true } } },
                },
                deliveryItems: {
                  include: { acceptances: true },
                },
              },
            },
            invoiceItems: {
              where: { invoice: { status: { in: ["DRAFT", "ISSUED"] } } },
            },
          },
        },
        invoices: {
          where: { status: { in: ["DRAFT", "ISSUED"] } },
          include: { receivables: true },
        },
        operationalCosts: true,
      },
    });

    if (!postWinCase) {
      throw new Error("Caso não encontrado");
    }

    // Calculate revenue layers
    let awardedRevenueCents = 0;
    let acceptedRevenueCents = 0;
    let deliveredRevenueCents = 0;

    for (const item of postWinCase.executionItems) {
      // Awarded = awardedQuantity * awardedUnitPrice
      const qty = Number(item.awardedQuantity ?? 0);
      const price = Number(item.awardedUnitPrice ?? 0);
      awardedRevenueCents += Math.round(qty * price * 100);

      // Delivered = sum of DeliveryItem quantities * unit value
      for (const soi of item.supplyOrderItems) {
        for (const di of soi.deliveryItems) {
          deliveredRevenueCents += (di.unitValueCents ?? 0) * Number(di.deliveredQuantity);

          // Accepted = sum of acceptance acceptedQuantity
          for (const acc of di.acceptances) {
            acceptedRevenueCents += (di.unitValueCents ?? 0) * Number(acc.acceptedQuantity ?? 0);
          }
        }
      }
    }

    // Invoiced revenue
    const invoicedRevenueCents = postWinCase.invoices.reduce(
      (sum, inv) => sum + inv.totalCents,
      0
    );

    // Calculate costs
    let committedPurchaseCostCents = 0;
    let actualPurchaseCostCents = 0;

    for (const item of postWinCase.executionItems) {
      for (const soi of item.supplyOrderItems) {
        for (const poi of soi.purchaseOrderItems) {
          // Committed = totalCost of all POs
          committedPurchaseCostCents += poi.totalCostCents;

          // Actual = receivedQuantity * unitCost (only for received items)
          if (poi.status === "RECEIVED" || poi.status === "PARTIALLY_RECEIVED") {
            actualPurchaseCostCents += poi.totalCostCents;
          }
        }
      }
    }

    // Operational costs
    const operationalCostsCents = postWinCase.operationalCosts.reduce(
      (sum, cost) => sum + cost.amountCents,
      0
    );

    const totalActualCostsCents = actualPurchaseCostCents + operationalCostsCents;

    // Received revenue from payments
    let receivedRevenueCents = 0;
    let pendingPaymentCents = 0;
    let overdueCents = 0;
    const now = new Date();
    const receivables: FinancialSummary["receivables"] = [];

    for (const invoice of postWinCase.invoices) {
      for (const rec of invoice.receivables) {
        if (rec.status !== "CANCELLED") {
          receivedRevenueCents += rec.paidCents;
          pendingPaymentCents += rec.outstandingCents;

          if (rec.status === "OPEN" && rec.outstandingCents > 0 && rec.dueDate < now) {
            overdueCents += rec.outstandingCents;
          }

          receivables.push({
            id: rec.id,
            receivableNumber: rec.receivableNumber,
            totalCents: rec.totalCents,
            paidCents: rec.paidCents,
            outstandingCents: rec.outstandingCents,
            dueDate: rec.dueDate.toISOString(),
            status: rec.status,
            isOverdue: rec.status === "OPEN" && rec.outstandingCents > 0 && rec.dueDate < now,
          });
        }
      }
    }

    // Profitability calculations
    // Use invoiced revenue as base for profitability (not received, because delays don't affect margin)
    const revenueForMargin = invoicedRevenueCents > 0 ? invoicedRevenueCents : acceptedRevenueCents;

    const estimatedProfitCents = awardedRevenueCents - committedPurchaseCostCents;
    const actualProfitCents = revenueForMargin - totalActualCostsCents;

    const estimatedMarginPercent = awardedRevenueCents > 0
      ? new Decimal(estimatedProfitCents).dividedBy(awardedRevenueCents).times(100).toDecimalPlaces(2).toNumber()
      : 0;

    const actualMarginPercent = revenueForMargin > 0
      ? new Decimal(actualProfitCents).dividedBy(revenueForMargin).times(100).toDecimalPlaces(2).toNumber()
      : 0;

    const marginDiffPercent = actualMarginPercent - estimatedMarginPercent;

    // Operational cost breakdown
    const operationalCostBreakdown: Record<string, number> = {};
    for (const cost of postWinCase.operationalCosts) {
      operationalCostBreakdown[cost.category] =
        (operationalCostBreakdown[cost.category] || 0) + cost.amountCents;
    }

    return {
      postWinCaseId: postWinCase.id,
      opportunityId: postWinCase.opportunityId,
      wonValueCents: postWinCase.wonValueCents,

      awardedRevenueCents,
      orderedRevenueCents: 0, // Would need SupplyOrder totals
      deliveredRevenueCents,
      acceptedRevenueCents,
      invoicedRevenueCents,
      receivedRevenueCents,
      pendingInvoiceCents: acceptedRevenueCents - invoicedRevenueCents,
      pendingPaymentCents,

      estimatedPurchaseCostCents: committedPurchaseCostCents,
      committedPurchaseCostCents,
      actualPurchaseCostCents,
      operationalCostsCents,
      totalActualCostsCents,

      estimatedProfitCents,
      actualProfitCents,
      estimatedMarginPercent,
      actualMarginPercent,
      marginDiffPercent,

      receivedCents: receivedRevenueCents,
      outstandingCents: pendingPaymentCents,
      overdueCents,

      operationalCostBreakdown,
      invoices: postWinCase.invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        totalCents: inv.totalCents,
        status: inv.status,
        issuedAt: inv.issuedAt.toISOString(),
        dueDate: inv.dueDate?.toISOString() ?? null,
      })),
      receivables,
    };
  }

  /**
   * Get Command Center signals
   */
  async getCommandCenterSignals(userId: string): Promise<{
    totalReceivableCents: number;
    totalOverdueCents: number;
    totalPendingInvoiceCents: number;
    expectedToday: Array<{ postWinCaseId: string; receivableNumber: string; amountCents: number; dueDate: string }>;
    lowMarginCases: Array<{ postWinCaseId: string; marginPercent: number }>;
  }> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const receivables = await prisma.receivable.findMany({
      where: {
        receivable: {
          invoice: { postWinCase: { userId } },
        },
        status: { in: ["OPEN", "PARTIALLY_PAID"] },
      },
      include: {
        invoice: {
          include: { postWinCase: true },
        },
      },
    });

    let totalReceivableCents = 0;
    let totalOverdueCents = 0;
    let totalPendingInvoiceCents = 0;
    const expectedToday: Array<{ postWinCaseId: string; receivableNumber: string; amountCents: number; dueDate: string }> = [];
    const caseMargins = new Map<string, number>();

    for (const rec of receivables) {
      totalReceivableCents += rec.outstandingCents;

      if (rec.dueDate < today) {
        totalOverdueCents += rec.outstandingCents;
      }

      // Today
      if (rec.dueDate >= today && rec.dueDate < tomorrow) {
        expectedToday.push({
          postWinCaseId: rec.invoice.postWinCaseId,
          receivableNumber: rec.receivableNumber,
          amountCents: rec.outstandingCents,
          dueDate: rec.dueDate.toISOString(),
        });
      }
    }

    // Get pending invoices
    const pendingInvoices = await prisma.invoice.findMany({
      where: {
        postWinCase: { userId },
        status: { in: ["DRAFT", "ISSUED"] },
      },
    });
    for (const inv of pendingInvoices) {
      totalPendingInvoiceCents += inv.totalCents;
    }

    // Calculate margins for cases
    const postWinCases = await prisma.postWinCase.findMany({
      where: { userId, status: "ACTIVE" },
    });

    for (const pwc of postWinCases) {
      try {
        const summary = await this.getFinancialSummary(userId, pwc.id);
        if (summary.actualMarginPercent < 10) {
          caseMargins.set(pwc.id, summary.actualMarginPercent);
        }
      } catch {
        // Skip cases with errors
      }
    }

    return {
      totalReceivableCents,
      totalOverdueCents,
      totalPendingInvoiceCents,
      expectedToday,
      lowMarginCases: Array.from(caseMargins.entries()).map(([id, margin]) => ({
        postWinCaseId: id,
        marginPercent: margin,
      })),
    };
  }
}

export const financialResultService = new FinancialResultService();
