import type { Route } from "next";
import Link from "next/link";

import { getAnalysisDetailPath, getAnalysisKindLabel } from "@/lib/analysis";
import { formatCompanyIdentifier, formatDate } from "@/lib/format";
import { StatusBadge } from "@/components/shared/status-badge";
import type { DashboardSnapshot } from "@/types/domain";

export function RecentAnalysesTable({
  analyses
}: {
  analyses: DashboardSnapshot["recentAnalyses"];
}) {
  return (
    <div className="space-y-2">
      {analyses.map((analysis) => (
        <Link
          key={analysis.id}
          href={getAnalysisDetailPath(analysis.kind, analysis.id) as Route}
          className="block rounded-lg border border-[#E5E7EB] bg-white p-4 transition-shadow hover:shadow-md"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex rounded-md bg-[#EFF6FF] px-2 py-0.5 text-xs font-medium text-[#2563EB]">
                  {getAnalysisKindLabel(analysis.kind)}
                </span>
                <StatusBadge status={analysis.status as "OPEN" | "PENDING_REVIEW" | "COMPLETED"} />
              </div>
              
              <div>
                <h4 className="font-semibold text-[#0B0F1A]">{analysis.caseName}</h4>
                <p className="mt-0.5 text-xs text-[#9CA3AF]">
                  {analysis.agency} • {analysis.editalNumber}
                </p>
              </div>

              <p className="text-sm text-[#475467]">
                {analysis.kind === "OPPORTUNITY_SCOUT"
                  ? analysis.procurementObject ?? "Objeto ainda não estruturado"
                  : analysis.companyName ?? "Empresa em verificação"}
              </p>

              <p className="text-xs text-[#9CA3AF]">
                Sessão: {formatDate(analysis.sessionDate)}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-2">
              <StatusBadge status={analysis.overallRisk as "LOW" | "MEDIUM" | "HIGH"} />
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
