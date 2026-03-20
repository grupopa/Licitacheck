import type { Route } from "next";
import Link from "next/link";
import { FileSearch2 } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAnalysisKindLabel, getAnalysisReportPath } from "@/lib/analysis";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { getReportsIndex } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const user = await requireCurrentUser();
  const reports = await getReportsIndex(user.id).catch(() => undefined);
  const canAccessCompetitor = user.subscription.plan.key !== "FREE_TRIAL";

  if (reports === undefined) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="space-y-6">
      <section className="hero-panel px-7 py-7">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Relatórios</p>
            <h2 className="mt-3 text-3xl font-semibold md:text-[38px]">
              Relatórios gerados
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground md:text-[15px]">
              Consulte leituras de concorrentes e oportunidades no mesmo índice, com acesso rápido à
              versão imprimível de cada caso.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {canAccessCompetitor ? (
              <Button asChild variant="outline" size="lg">
                <Link href="/analyses/new">Concorrente</Link>
              </Button>
            ) : null}
            <Button asChild size="lg">
              <Link href="/opportunities/new">Oportunidade</Link>
            </Button>
          </div>
        </div>
      </section>

      <Card className="surface-strong">
        <CardHeader className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">Base consolidada</p>
            <CardTitle className="mt-2">Lista de relatórios</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {reports.length === 0 ? (
            <EmptyState
              icon={FileSearch2}
              title="Nenhum relatório encontrado"
              description="Os relatórios aparecerão aqui após o primeiro caso ser criado e processado."
            />
          ) : (
            <div className="overflow-hidden rounded-[30px] border border-border/80 bg-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
              <Table>
                <TableHeader className="bg-slate-50/90">
                  <TableRow className="hover:bg-slate-50/90">
                    <TableHead>Relatório</TableHead>
                    <TableHead>Caso</TableHead>
                    <TableHead>Módulo</TableHead>
                    <TableHead>Alvo da leitura</TableHead>
                    <TableHead>Risco</TableHead>
                    <TableHead>Gerado em</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reports.map((report) => (
                    <TableRow key={report.id}>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-semibold text-slate-900">{report.title}</p>
                          <p className="text-xs leading-5 text-muted-foreground">
                            {report.summary ?? "Sem resumo consolidado"}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-medium">{report.analysis.caseName}</p>
                          <p className="text-xs text-muted-foreground">
                            {report.analysis.editalNumber}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-slate-700">
                        {getAnalysisKindLabel(report.analysis.kind)}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-medium">
                            {report.analysis.kind === "OPPORTUNITY_SCOUT"
                              ? report.analysis.opportunityAssessment?.procurementObject ??
                                "Objeto ainda não estruturado"
                              : report.analysis.companyCheck?.companyName ??
                                "Empresa em verificação"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {report.analysis.kind === "OPPORTUNITY_SCOUT"
                              ? "Leitura do edital e do termo"
                              : formatCompanyIdentifier(report.analysis.competitorCnpj)}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={report.analysis.overallRisk} />
                      </TableCell>
                      <TableCell className="font-medium text-slate-700">
                        {report.generatedAt ? formatDateTime(report.generatedAt) : "Pendente"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={
                            getAnalysisReportPath(
                              report.analysis.kind,
                              report.analysisId
                            ) as Route
                          }
                          className="text-sm font-semibold text-primary transition-colors hover:text-primary/80"
                        >
                          Abrir relatório
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
