import type { Route } from "next";
import Link from "next/link";

import { getAnalysisDetailPath, getAnalysisKindLabel } from "@/lib/analysis";
import { formatCompanyIdentifier, formatDate } from "@/lib/format";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
            <TableHead>Tipo</TableHead>
            <TableHead>Alvo da leitura</TableHead>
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
              <TableCell className="font-medium text-slate-700">
                {getAnalysisKindLabel(analysis.kind)}
              </TableCell>
              <TableCell>
                <div className="space-y-1">
                  <p className="font-medium">
                    {analysis.kind === "OPPORTUNITY_SCOUT"
                      ? analysis.procurementObject ?? "Objeto ainda não estruturado"
                      : analysis.companyName ?? "Empresa em verificação"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {analysis.kind === "OPPORTUNITY_SCOUT"
                      ? "Leitura do edital e do termo"
                      : formatCompanyIdentifier(analysis.competitorCnpj)}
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
                  href={getAnalysisDetailPath(analysis.kind, analysis.id) as Route}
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
