import type { Route } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  FileSearch,
  ShieldAlert,
  TriangleAlert
} from "lucide-react";

import { AnalysisDetailTabs } from "@/components/analyses/analysis-detail-tabs";
import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  RiskIndicator,
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export default async function AnalysisDetailPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const detail = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (detail === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!detail) {
    notFound();
  }

  if (detail.kind === "OPPORTUNITY_SCOUT") {
    redirect(`/opportunities/${detail.id}`);
  }

  const analysis = serializeAnalysisDetail(detail);
  const company = analysis.companyCheck;
  const warningSources = analysis.publicSourceChecks.filter(
    (source) => source.status === "ALERT" || source.status === "RESTRICTED"
  );
  const pendingDocumentRead = analysis.uploadedDocuments.filter(
    (document) => document.extractionStatus !== "EXTRACTED" || document.unreadable
  ).length;
  const nonCompliantCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.requirementMatch?.status === "NON_COMPLIANT"
  ).length;

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Avaliar"
        title={analysis.caseName}
        description={`${analysis.agency} | Edital ${analysis.editalNumber} | Sessao ${formatDateTime(analysis.sessionDate)}`}
        actions={
          <>
            <Button asChild variant="outline" className="border-[#E5E7EB]">
              <Link href={"/analyses" as Route} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar para analises
              </Link>
            </Button>
            <RerunAnalysisButton analysisId={analysis.id} size="default" />
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_360px]">
        <div className="space-y-4">
          <SectionCard
            title="Visao forense do concorrente"
            subtitle="Leitura cadastral e sinais para auditoria de CNPJ."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={analysis.status} />
                <StatusBadge status={analysis.overallRisk} />
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <InfoBlock
                  icon={Building2}
                  label="Razao social"
                  value={company?.companyName ?? "Nao localizado"}
                />
                <InfoBlock
                  icon={FileSearch}
                  label="CNPJ"
                  value={company?.cnpj ?? formatCompanyIdentifier(analysis.competitorCnpj)}
                />
                <InfoBlock
                  icon={ShieldAlert}
                  label="Situacao cadastral"
                  value={company?.registrationStatus ?? "Nao informada"}
                />
                <InfoBlock
                  icon={TriangleAlert}
                  label="Consultado em"
                  value={company ? formatDateTime(company.checkedAt) : "Sem consulta registrada"}
                />
              </div>

              <TextBlock
                title="Resumo empresarial"
                value={
                  company?.riskSummary ??
                  "Nao ha resumo consolidado. Reexecute a consulta para atualizar sinais do CNPJ."
                }
              />

              <TextBlock
                title="Observacoes do caso"
                value={analysis.notes ?? "Sem observacoes adicionais registradas."}
              />
            </div>
          </SectionCard>

          <SectionCard
            title="Sinais encontrados na documentacao"
            subtitle="Alertas relevantes para challenge, diligencia e tomada de decisao."
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-sm font-semibold text-[#0B0F1A]">Red flags</p>
                {company?.redFlags.length ? (
                  <ul className="space-y-2">
                    {company.redFlags.map((flag) => (
                      <li
                        key={flag}
                        className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-sm text-[#92400E]"
                      >
                        {flag}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] px-3 py-3 text-sm text-[#475467]">
                    Nenhum red flag adicional registrado ate agora.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-[#0B0F1A]">Fontes publicas consultadas</p>
                {analysis.publicSourceChecks.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F8FAFC] px-3 py-3 text-sm text-[#475467]">
                    Nenhuma fonte consolidada nesta rodada.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {analysis.publicSourceChecks.map((source) => (
                      <article
                        key={source.id}
                        className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0B0F1A]">{source.source}</p>
                            <p className="mt-1 text-sm text-[#475467]">{source.summary}</p>
                          </div>
                          <StatusBadge status={source.status} />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard
            title="Painel de risco"
            subtitle="Indicadores para revisar o caso como auditoria."
          >
            <div className="space-y-3">
              <RiskIndicator level={mapRiskLevel(analysis.overallRisk)} />
              <KpiTile label="Fontes com alerta/restricao" value={String(warningSources.length)} />
              <KpiTile label="Leitura documental pendente" value={String(pendingDocumentRead)} />
              <KpiTile label="Requisitos nao conformes" value={String(nonCompliantCount)} />
            </div>
          </SectionCard>

          <SectionCard
            title="Encaminhamento"
            subtitle="Proxima acao recomendada para o time."
          >
            <div className="space-y-3">
              <p className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3 text-sm text-[#475467]">
                Priorize a revisao dos itens nao conformes, valide red flags em fontes oficiais e
                consolide notas antes de emitir recomendacao final.
              </p>
              <Button asChild variant="outline" className="w-full border-[#E5E7EB]">
                <Link href={`/analyses/${analysis.id}/report`} className="gap-2">
                  Abrir relatorio executivo
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Evidencias, checklist e trilha de auditoria"
        subtitle="Use as abas para documentos, requisitos, conformidade, assistente e relatorio."
      >
        <AnalysisDetailTabs analysis={analysis} />
      </SectionCard>
    </WorkspacePage>
  );
}

function InfoBlock({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-3">
      <div className="flex items-center gap-2 text-[#475467]">
        <Icon className="h-4 w-4 text-[#2563EB]" />
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">{label}</p>
      </div>
      <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">{value}</p>
    </div>
  );
}

function TextBlock({
  title,
  value
}: {
  title: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[#475467]">{value}</p>
    </div>
  );
}

function KpiTile({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">{label}</p>
      <p className="mt-2 text-xl font-semibold text-[#0B0F1A]">{value}</p>
    </div>
  );
}

function mapRiskLevel(value: "LOW" | "MEDIUM" | "HIGH") {
  if (value === "LOW") {
    return "LOW" as const;
  }

  if (value === "HIGH") {
    return "HIGH" as const;
  }

  return "MEDIUM" as const;
}
