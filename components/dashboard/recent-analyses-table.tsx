import Link from "next/link";

import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCompanyIdentifier, formatDate } from "@/lib/format";
import type { DashboardSnapshot } from "@/types/domain";

export function RecentAnalysesTable({
  analyses
}: {
  analyses: DashboardSnapshot["recentAnalyses"];
}) {
  return (
    <div className="overflow-hidden rounded-[30px] border border-border/80 bg-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
      <Table>
        <TableHeader className="bg-slate-50/90">
          <TableRow className="hover:bg-slate-50/90">
            <TableHead>Caso</TableHead>
            <TableHead>Competidor</TableHead>
            <TableHead>Sessão</TableHead>
            <TableHead>Risco</TableHead>
            <TableHead>Status</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {analyses.map((analysis) => (
            <TableRow key={analysis.id}>
              <TableCell>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">{analysis.caseName}</p>
                  <p className="text-xs text-muted-foreground">
                    {analysis.agency} • {analysis.editalNumber}
                  </p>
                </div>
              </TableCell>
              <TableCell>
                <div className="space-y-1">
                  <p className="font-medium">
                    {analysis.companyName ?? "Empresa em verificação"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatCompanyIdentifier(analysis.competitorCnpj)}
                  </p>
                </div>
              </TableCell>
              <TableCell className="font-medium text-slate-700">
                {formatDate(analysis.sessionDate)}
              </TableCell>
              <TableCell>
                <StatusBadge status={analysis.overallRisk as "LOW" | "MEDIUM" | "HIGH"} />
              </TableCell>
              <TableCell>
                <StatusBadge status={analysis.status as "OPEN" | "PENDING_REVIEW" | "COMPLETED"} />
              </TableCell>
              <TableCell className="text-right">
                <Link
                  href={`/analyses/${analysis.id}`}
                  className="text-sm font-semibold text-primary transition-colors hover:text-primary/80"
                >
                  Abrir caso
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
