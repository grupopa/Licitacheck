import Link from "next/link";
import { BriefcaseBusiness, FileSearch2 } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage() {
  const user = await requireCurrentUser();
  const analyses = await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="space-y-6">
      <section className="hero-panel px-7 py-7">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl">
            <p className="panel-label">Oportunidades</p>
            <h2 className="mt-3 text-3xl font-semibold md:text-[38px]">
              Analises de participacao
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground md:text-[15px]">
              Centralize leituras de edital para decidir entrada, revisar habilitacao, mapear
              competitividade e estruturar esclarecimentos ou impugnacoes.
            </p>
          </div>
          <Button asChild>
            <Link href="/opportunities/new">Nova oportunidade</Link>
          </Button>
        </div>
      </section>

      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Base de oportunidades</p>
          <CardTitle className="mt-2">Leituras em andamento</CardTitle>
        </CardHeader>
        <CardContent>
          {analyses.length === 0 ? (
            <EmptyState
              icon={BriefcaseBusiness}
              title="Nenhuma oportunidade aberta"
              description="Abra uma nova leitura para enviar edital, termo de referencia e avaliar se vale participar do certame."
            />
          ) : (
            <div className="overflow-hidden rounded-[30px] border border-border/80 bg-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
              <Table>
                <TableHeader className="bg-slate-50/90">
                  <TableRow className="hover:bg-slate-50/90">
                    <TableHead>Caso</TableHead>
                    <TableHead>Objeto / mercado</TableHead>
                    <TableHead>Leitura comercial</TableHead>
                    <TableHead>Status executivo</TableHead>
                    <TableHead>Sessao</TableHead>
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
                            {analysis.opportunityAssessment?.procurementObject ??
                              "Objeto ainda nao estruturado"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {analysis.opportunityAssessment?.estimatedTotalValueCents
                              ? `Referencia: ${formatCurrencyBRL(analysis.opportunityAssessment.estimatedTotalValueCents)}`
                              : "Sem referencia consolidada"}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-medium text-slate-900">
                            {typeof analysis.opportunityAssessment?.commercialScore === "number"
                              ? `${analysis.opportunityAssessment.commercialScore}/100`
                              : "Sem score"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {analysis.opportunityAssessment?.commercialRecommendation ??
                              "A recomendacao aparecera quando o edital e o termo forem processados."}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-medium text-slate-900">
                            {mapExecutiveStatusLabel(
                              analysis.opportunityAssessment?.executiveStatus ?? null
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {analysis.opportunityAssessment?.marketSourceSummary ??
                              "A origem da leitura comercial aparecera quando a base de mercado for consolidada."}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-slate-700">
                        {formatDateTime(analysis.sessionDate)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={analysis.overallRisk} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={analysis.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/opportunities/${analysis.id}`}
                          className="text-sm font-semibold text-primary transition-colors hover:text-primary/80"
                        >
                          Abrir leitura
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

      <Card className="surface overflow-hidden">
        <CardHeader className="pb-3">
          <p className="panel-label">Proximo passo</p>
          <CardTitle className="mt-2 text-xl">Ler um novo edital</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
            Comece com edital e termo de referencia. Depois revise quantitativos, exigencias de
            habilitacao, preco de mercado e pontos de esclarecimento antes de decidir a entrada.
          </p>
          <Button asChild variant="outline">
            <Link href="/opportunities/new" className="gap-2">
              Abrir oportunidade
              <FileSearch2 className="h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function mapExecutiveStatusLabel(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null
) {
  if (status === "PRIORIZAR") {
    return "Priorizar";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "Entrar com cautela";
  }

  if (status === "NAO_PRIORIZAR") {
    return "Nao priorizar";
  }

  return "Aguardando leitura";
}
