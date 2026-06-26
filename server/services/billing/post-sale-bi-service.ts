import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

const biLogger = logger.child({ scope: "bi/post-sale" });

export type PostSaleBiSummary = {
  totalContracts: number;
  totalValueCents: number;
  totalPaidCents: number;
  averageMarginPercent: number;
  byAgency: Array<{
    agency: string;
    contracts: number;
    totalValueCents: number;
    averageMarginPercent: number;
  }>;
  byMonth: Array<{
    month: string;
    contracts: number;
    totalValueCents: number;
  }>;
};

/**
 * Calculate post-sale BI: real margin vs estimated, ROI by agency.
 */
export async function getPostSaleBi(userId: string): Promise<PostSaleBiSummary> {
  const contracts = await prisma.contract.findMany({
    where: { userId },
    include: {
      opportunity: {
        select: {
          agency: true,
          pncpEstimatedValue: true,
          opportunityAssessment: {
            select: { estimatedTotalValueCents: true },
          },
        },
      },
      invoices: {
        select: { valueCents: true, status: true },
      },
      paymentSchedule: {
        select: { valueCents: true, paidValueCents: true, status: true },
      },
    },
  });

  let totalValueCents = 0;
  let totalPaidCents = 0;
  const marginSamples: number[] = [];
  const byAgencyMap = new Map<string, {
    contracts: number;
    totalValueCents: number;
    margins: number[];
  }>();
  const byMonthMap = new Map<string, { contracts: number; totalValueCents: number }>();

  for (const contract of contracts) {
    const value = contract.contractValueCents ?? 0;
    totalValueCents += value;

    const paid = contract.paymentSchedule
      .filter((p) => p.status === "PAGO")
      .reduce((sum, p) => sum + (p.paidValueCents ?? p.valueCents ?? 0), 0);
    totalPaidCents += paid;

    // Estimate margin: (contract value - estimated cost) / contract value
    const estimatedCost = contract.opportunity?.opportunityAssessment?.estimatedTotalValueCents ?? 0;
    if (estimatedCost > 0 && value > 0) {
      const margin = ((value - estimatedCost) / value) * 100;
      marginSamples.push(margin);
    }

    // By agency
    const agency = contract.opportunity?.agency ?? "Não informado";
    const existing = byAgencyMap.get(agency) ?? { contracts: 0, totalValueCents: 0, margins: [] };
    existing.contracts++;
    existing.totalValueCents += value;
    if (estimatedCost > 0 && value > 0) {
      existing.margins.push(((value - estimatedCost) / value) * 100);
    }
    byAgencyMap.set(agency, existing);

    // By month
    const month = contract.createdAt.toISOString().slice(0, 7);
    const monthData = byMonthMap.get(month) ?? { contracts: 0, totalValueCents: 0 };
    monthData.contracts++;
    monthData.totalValueCents += value;
    byMonthMap.set(month, monthData);
  }

  const averageMarginPercent = marginSamples.length > 0
    ? marginSamples.reduce((a, b) => a + b, 0) / marginSamples.length
    : 0;

  const byAgency = Array.from(byAgencyMap.entries())
    .map(([agency, data]) => ({
      agency,
      contracts: data.contracts,
      totalValueCents: data.totalValueCents,
      averageMarginPercent: data.margins.length > 0
        ? data.margins.reduce((a, b) => a + b, 0) / data.margins.length
        : 0,
    }))
    .sort((a, b) => b.totalValueCents - a.totalValueCents);

  const byMonth = Array.from(byMonthMap.entries())
    .map(([month, data]) => ({ month, ...data }))
    .sort((a, b) => a.month.localeCompare(b.month));

  biLogger.info("Post-sale BI computed", {
    userId,
    totalContracts: contracts.length,
    totalValueCents,
    averageMarginPercent,
  });

  return {
    totalContracts: contracts.length,
    totalValueCents,
    totalPaidCents,
    averageMarginPercent,
    byAgency,
    byMonth,
  };
}
