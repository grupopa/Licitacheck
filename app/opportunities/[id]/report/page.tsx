import Link from "next/link";
import { AlertTriangle, ArrowLeft, BarChart3, CheckCircle2, ClipboardCheck, Download, ExternalLink, FileText, ListChecks, Target } from "lucide-react";
import { notFound, redirect } from "next/navigation";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { ReportPrintToolbar } from "@/components/report/report-print-toolbar";
import { CorrectEditalUploadButton } from "@/components/analyses/correct-edital-upload-button";
import {
  AiLabNarrativeReport,
  hasAiLabNarrativeReport
} from "@/components/report/ai-lab-narrative-report";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { Button } from "@/components/ui/button";
import { buildCanonicalFinalDecisionFromAssessment } from "@/lib/final-decision";
import { parseReportSnapshot, readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail, getAnalysisDocumentDiagnostic } from "@/server/services/analysis-service";
import {
  buildBidIntelligence,
  type BidIntelligenceInput,
  type BidIntelligenceRecommendedAction,
  type BidIntelligenceResult
} from "@/server/services/bid-intelligence-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

function decisionClassName(value: "PARTICIPAR" | "ANALISAR" | "DESCARTAR") {
  if (value === "PARTICIPAR") {
    return "border-[#86EFAC] bg-[#ECFDF3] text-[#166534]";
  }

  if (value === "ANALISAR") {
    return "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]";
  }

  return "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]";
}

function decisionReading(value: "PARTICIPAR" | "ANALISAR" | "DESCARTAR" | undefined) {
  if (value === "PARTICIPAR") {
    return "Cenário favorável";
  }

  if (value === "ANALISAR") {
    return "Analisar com cautela";
  }

  return "Não priorizar sem revisão";
}

function renderList(items: string[] | undefined) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-muted-foreground">Sem itens nesta secao.</p>;
  }

  return (
    <ul className="space-y-2 text-sm leading-6 text-[#0B0F1A]">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <span className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[#2563EB]" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function topItems(items: string[] | undefined, count = 3) {
  return (items ?? []).filter(Boolean).slice(0, count);
}

function formatActionLabel(value: BidIntelligenceRecommendedAction) {
  if (value === "PARTICIPAR") return "Vale entrar";
  if (value === "MONITORAR") return "Acompanhar de perto";
  if (value === "PRECISA_COTACAO") return "Cotar antes";
  return "Não priorizar sem revisão";
}

function getActionStyle(value: BidIntelligenceRecommendedAction) {
  if (value === "PARTICIPAR") {
    return {
      badge: "border-[#86EFAC] bg-[#ECFDF3] text-[#166534]",
      panel: "border-[#BBF7D0] bg-[#F0FDF4]",
      accent: "bg-[#16A34A]"
    };
  }

  if (value === "NAO_PARTICIPAR") {
    return {
      badge: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]",
      panel: "border-[#FECACA] bg-[#FEF2F2]",
      accent: "bg-[#DC2626]"
    };
  }

  if (value === "PRECISA_COTACAO") {
    return {
      badge: "border-[#FDBA74] bg-[#FFF7ED] text-[#9A3412]",
      panel: "border-[#FED7AA] bg-[#FFF7ED]",
      accent: "bg-[#EA580C]"
    };
  }

  return {
    badge: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
    panel: "border-[#FDE68A] bg-[#FFFBEB]",
    accent: "bg-[#D97706]"
  };
}

function formatIntelligenceLevel(value: BidIntelligenceResult["intelligenceLevel"]) {
  if (value === "metadata_plus_report") return "Com documentos oficiais";
  if (value === "metadata_plus_history") return "Com histórico";
  if (value === "full") return "Leitura completa";
  return "Com dados oficiais";
}

function formatAnalysisStatusDescription(status?: string | null) {
  if (status === "deep_analysis_partial") {
    return "Análise parcial realizada com documento técnico. As regras de habilitação e condições jurídicas podem estar no edital principal.";
  }

  if (status === "user_uploaded_edital") {
    return "Análise atualizada com edital enviado.";
  }

  if (status === "extraction_failed") {
    return "Não foi possível ler o documento automaticamente. Envie o edital correto para atualizar a análise.";
  }

  return "Análise preliminar concluída. Não foi possível identificar com segurança o edital principal entre os documentos disponíveis automaticamente. Para analisar habilitação, prazos de entrega, exigências especiais e termo de referência completo, envie o edital correto.";
}

function getScoreDescriptor(value: number, inverse = false) {
  if (inverse && value >= 70) return "alto";
  if (inverse && value >= 40) return "atenção";
  if (inverse) return "baixo";
  if (value >= 70) return "alto";
  if (value >= 40) return "médio";
  return "baixo";
}

function getScoreTone(value: number, inverse = false) {
  const high = value >= 70;
  const medium = value >= 40 && value < 70;
  const isAttention = inverse ? high : !medium && !high;
  const isPositive = inverse ? !medium && !high : high;

  if (isPositive) {
    return {
      bar: "bg-[#16A34A]",
      text: "text-[#166534]",
      border: "border-[#BBF7D0]"
    };
  }

  if (isAttention) {
    return {
      bar: "bg-[#DC2626]",
      text: "text-[#991B1B]",
      border: "border-[#FECACA]"
    };
  }

  return {
    bar: "bg-[#D97706]",
    text: "text-[#92400E]",
    border: "border-[#FDE68A]"
  };
}

function ScoreMetricCard({
  label,
  value,
  helper,
  inverse = false
}: {
  label: string;
  value: number;
  helper: string;
  inverse?: boolean;
}) {
  const tone = getScoreTone(value, inverse);

  return (
    <div className={`rounded-2xl border bg-white p-3 shadow-sm ${tone.border}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#64748B]">{label}</p>
          <p className={`mt-1 text-xs font-semibold uppercase ${tone.text}`}>
            {getScoreDescriptor(value, inverse)}
          </p>
        </div>
        <p className="text-2xl font-semibold leading-none text-[#0B0F1A]">{value}</p>
      </div>
      <p className="mt-2 min-h-10 text-xs leading-5 text-[#64748B]">{helper}</p>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-[#E2E8F0]"
        aria-label={`${label}: ${value} de 100, nível ${getScoreDescriptor(value, inverse)}`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={value}
        role="progressbar"
      >
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function humanizeBidText(value: string) {
  return value
    .replace(/Boa aderência comercial ao objeto analisado\./gi, "O edital combina bem com o que a empresa pode oferecer.")
    .replace(/Aderência comercial razoável, com validação necessária\./gi, "A oportunidade parece fazer sentido, mas ainda precisa de conferência.")
    .replace(/Risco operacional e documental controlável nesta leitura\./gi, "Os cuidados com entrega e documentos parecem controláveis.")
    .replace(/Concorrência provável alta; proposta precisa ser agressiva e bem cotada\./gi, "A disputa deve ser forte; o preço precisa estar muito bem calculado.")
    .replace(/Concorrência provável moderada pela especialização ou barreira de execução\./gi, "A disputa pode ser menor porque nem todo concorrente atende bem ao pedido.")
    .replace(/Margem indefinida ou pressionada; cotação obrigatória antes da decisão final\./gi, "O lucro ainda não está claro; é preciso cotar antes de decidir.")
    .replace(/Potencial comercial favorável após ajuste por risco e competição\./gi, "Pode valer financeiramente se preço, custos e cuidados fecharem.")
    .replace(/Prontidão geral adequada para avançar para validação documental\./gi, "A empresa parece pronta para conferir documentos e avançar.")
    .replace(/Valor estimado ausente; margem indefinida\./gi, "O valor estimado não está claro; o lucro também não.")
    .replace(/Datas da disputa ou limite de proposta não estão claras\./gi, "As datas importantes ainda precisam ser confirmadas.")
    .replace(/Risco alto para execução, habilitação ou interpretação do edital\./gi, "Há cuidados importantes com entrega, documentos ou leitura do edital.")
    .replace(/Concorrência provável alta\./gi, "A disputa deve ser forte.")
    .replace(/Margem comercial não pode ser concluída com segurança\./gi, "Ainda não dá para saber se o lucro compensa.")
    .replace(/Documentação deve ser confirmada antes da disputa\./gi, "Confira os documentos antes da disputa.")
    .replace(/Objeto indica exigência técnica, instalação, engenharia ou certificação\./gi, "Pode exigir equipe técnica, instalação, engenharia ou certificado.")
    .replace(/Enriquecimento do edital falhou ou ficou parcial; análise usa metadados e sinais disponíveis\./gi, "A leitura do edital ficou incompleta; usamos os dados oficiais disponíveis.")
    .replace(/Cotação obrigatória com fornecedores ou histórico interno antes de assumir margem\./gi, "Peça cotação ou use histórico interno antes de assumir que há lucro.")
    .replace(/Validar certidões e documentos da empresa antes da disputa\./gi, "Confira certidões e documentos da empresa antes da disputa.")
    .replace(/Revisar habilitação, exigências técnicas e obrigações de execução\./gi, "Revise documentos exigidos, pontos técnicos e obrigações de entrega.")
    .replace(/Simular preço competitivo considerando concorrência provável alta\./gi, "Calcule um preço forte para uma disputa que pode ser apertada.")
    .replace(/Usar o edital\/documentos oficiais para confirmar prazos, itens e habilitação\./gi, "Confira no edital oficial os prazos, itens e documentos exigidos.")
    .replace(/Registrar o motivo da recusa para calibrar próximas oportunidades\./gi, "Registre por que não valeu entrar, para melhorar as próximas escolhas.")
    .replace(/Confirmar agenda interna para proposta, documentos e aprovação comercial\./gi, "Confirme quem vai cuidar da proposta, documentos e aprovação interna.");
}

function buildPlainExecutiveSummary(intelligence: BidIntelligenceResult) {
  const actionText =
    intelligence.recommendedAction === "PARTICIPAR"
      ? "Esta licitação parece uma boa oportunidade para avançar."
      : intelligence.recommendedAction === "MONITORAR"
        ? "Vale acompanhar de perto antes de bater o martelo."
        : intelligence.recommendedAction === "PRECISA_COTACAO"
          ? "A oportunidade pode fazer sentido, mas preço e custo precisam ser confirmados primeiro."
          : "Neste momento, esta licitação não parece uma boa escolha.";
  const careText =
    intelligence.riskScore >= 70
      ? "Há cuidados importantes que podem pesar na decisão."
      : intelligence.competitionScore >= 70
        ? "A disputa tende a ser forte, então o preço precisa ser bem calculado."
        : intelligence.marginScore < 40
          ? "O lucro ainda não está claro."
          : "Os principais pontos parecem administráveis.";

  return `${actionText} ${careText} Use essa leitura para priorizar o esforço, sem tratar a porcentagem como garantia de resultado.`;
}

function InsightSection({
  title,
  icon,
  children
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0B0F1A]">
        {icon}
        {title}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function StrategicReasonsList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p className="text-sm leading-6 text-[#64748B]">Ainda não apareceu um motivo forte nesta leitura.</p>;
  }

  return (
    <ul className="space-y-2 text-sm leading-6 text-[#0B0F1A]">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#16A34A]" aria-hidden="true" />
          <span>{humanizeBidText(item)}</span>
        </li>
      ))}
    </ul>
  );
}

function RedFlagsList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p className="text-sm leading-6 text-[#64748B]">Nenhum ponto grave apareceu nesta etapa.</p>;
  }

  return (
    <ul className="space-y-2 text-sm leading-6 text-[#0B0F1A]">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#D97706]" aria-hidden="true" />
          <span>{humanizeBidText(item)}</span>
        </li>
      ))}
    </ul>
  );
}

function NextActionsList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p className="text-sm leading-6 text-[#64748B]">Nenhum próximo passo definido nesta etapa.</p>;
  }

  return (
    <ol className="space-y-2 text-sm leading-6 text-[#0B0F1A]">
      {items.map((item, index) => (
        <li key={item} className="flex gap-2">
          <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-[#CBD5E1] bg-white text-[11px] font-semibold text-[#334155]">
            {index + 1}
          </span>
          <span>{humanizeBidText(item)}</span>
        </li>
      ))}
    </ol>
  );
}

function BidIntelligenceCard({ intelligence }: { intelligence: BidIntelligenceResult }) {
  const actionStyle = getActionStyle(intelligence.recommendedAction);
  const strategicReasons = topItems(intelligence.strategicReasons);
  const redFlags = topItems(intelligence.redFlags);
  const nextActions = topItems(intelligence.nextBestActions);
  const plainSummary = buildPlainExecutiveSummary(intelligence);

  return (
    <section className="overflow-hidden rounded-[24px] border border-[#D8E2F0] bg-white shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
      <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="panel-label flex items-center gap-2">
              <Target className="h-4 w-4" aria-hidden="true" />
              Vale a pena entrar?
            </p>
            <p className="mt-1 text-sm leading-6 text-[#475569]">
              Uma leitura simples para decidir se essa licitação merece tempo, cotação e documentos.
            </p>
          </div>
          <span className="inline-flex rounded-full border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-semibold text-[#334155]">
            {formatIntelligenceLevel(intelligence.intelligenceLevel)}
          </span>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <div className={`rounded-[20px] border p-4 ${actionStyle.panel}`}>
          <div className="grid gap-4 md:grid-cols-[1fr_180px] md:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#64748B]">
                Nossa sugestão
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span
                  className={`inline-flex rounded-full border px-4 py-2 text-sm font-semibold ${actionStyle.badge}`}
                >
                  {formatActionLabel(intelligence.recommendedAction)}
                </span>
                <span className={`h-2 w-2 rounded-full ${actionStyle.accent}`} aria-hidden="true" />
              </div>
            </div>
            <div className="rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                Chance estimada
              </p>
              <p className="mt-2 text-4xl font-semibold leading-none text-[#0B0F1A]">
                {intelligence.winProbability}%
              </p>
            </div>
          </div>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-[#334155]">
            {plainSummary}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <ScoreMetricCard
            label="Combina com a empresa"
            helper="Quanto o pedido parece fazer sentido para o negócio."
            value={intelligence.fitScore}
          />
          <ScoreMetricCard
            label="Cuidados"
            helper="Quanto pode exigir atenção com prazo, entrega ou documentos."
            value={intelligence.riskScore}
            inverse
          />
          <ScoreMetricCard
            label="Disputa"
            helper="Quanto a licitação tende a atrair concorrentes."
            value={intelligence.competitionScore}
            inverse
          />
          <ScoreMetricCard
            label="Chance de lucro"
            helper="Quanto o preço pode compensar depois dos cuidados."
            value={intelligence.marginScore}
          />
          <ScoreMetricCard
            label="Preparação"
            helper="Quanto a empresa parece pronta para seguir."
            value={intelligence.readinessScore}
          />
        </div>

        <div className="grid gap-3 lg:grid-cols-3">
          <InsightSection
            title="Por que pode valer"
            icon={<CheckCircle2 className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />}
          >
            <StrategicReasonsList items={strategicReasons} />
          </InsightSection>
          <InsightSection
            title="Pontos de atenção"
            icon={<AlertTriangle className="h-4 w-4 text-[#D97706]" aria-hidden="true" />}
          >
            <RedFlagsList items={redFlags} />
          </InsightSection>
          <InsightSection
            title="O que fazer agora"
            icon={<ClipboardCheck className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />}
          >
            <NextActionsList items={nextActions} />
          </InsightSection>
        </div>

        <p className="text-xs font-medium text-[#64748B]">
          Segurança desta leitura: {intelligence.confidence}%
        </p>
      </div>
    </section>
  );
}

function readOfficialLinks(sourceReferences: unknown) {
  if (!Array.isArray(sourceReferences)) {
    return {
      primaryDocument: null as { label: string; url: string } | null,
      pncpUrl: null as string | null,
      processUrl: null as string | null
    };
  }

  const references = sourceReferences
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      label: typeof item.label === "string" ? item.label : "Fonte",
      url:
        typeof item.documentUrl === "string"
          ? item.documentUrl
          : typeof item.url === "string"
            ? item.url
            : "",
      type: typeof item.type === "string" ? item.type : "",
      source: typeof item.source === "string" ? item.source : "",
      fileName: typeof item.fileName === "string" ? item.fileName : "",
      isPrimary: item.isPrimary === true
    }))
    .filter((item) => item.url);
  const primaryDocument =
    references
      .filter((item) => {
        const normalized = `${item.type} ${item.label} ${item.fileName}`.toLowerCase();
        return item.type === "document" || normalized.includes("arquivo") || normalized.includes("edital");
      })
      .sort((left, right) => scoreOfficialDocument(right) - scoreOfficialDocument(left))[0] ?? null;
  const pncpUrl = references.find(
    (item) => item.source === "pncp" || item.label.toLowerCase().includes("pncp")
  )?.url ?? null;
  const processUrl = references.find((item) => item.label.toLowerCase().includes("processo"))?.url ?? null;

  return {
    primaryDocument: primaryDocument ? { label: primaryDocument.label, url: primaryDocument.url } : null,
    pncpUrl,
    processUrl
  };
}

function scoreOfficialDocument(item: {
  label: string;
  type: string;
  fileName: string;
  isPrimary: boolean;
}) {
  const normalized = `${item.type} ${item.label} ${item.fileName}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  let score = item.isPrimary ? 1000 : 0;

  if (normalized.includes("edital")) score += 220;
  if (normalized.includes("instrumento convocatorio")) score += 210;
  if (normalized.includes("aviso de contratacao") || normalized.includes("aviso contratacao")) {
    score += 180;
  }
  if (normalized.includes("termo de referencia") || normalized.includes("termo referencia")) {
    score += 160;
  }
  if (normalized.includes("estudo tecnico") || normalized.includes("etp")) score += 80;
  if (normalized.includes(".pdf")) score += 30;
  if (normalized.includes(".docx") || normalized.includes(".doc")) score += 15;
  if (normalized.includes("declaracao")) score -= 80;
  if (normalized.includes("parentesco") || normalized.includes("menor")) score -= 60;

  return score;
}

function hasStrategyMarker(value: unknown, marker: string) {
  return Array.isArray(value)
    ? value.some((item) => String(item).trim().toLowerCase() === marker)
    : false;
}

function readSourceEnrichmentStatus(sourceReferences: unknown) {
  if (!Array.isArray(sourceReferences)) return null;

  const statuses = sourceReferences
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => (typeof item.edital_fetch_status === "string" ? item.edital_fetch_status : null))
    .filter(Boolean);

  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("completed")) return "completed";
  if (statuses.includes("processing")) return "partial";
  return statuses[0] ?? null;
}

function buildBidIntelligenceInput(input: {
  analysis: Awaited<ReturnType<typeof getAnalysisDetail>>;
  finalDecision: ReturnType<typeof buildCanonicalFinalDecisionFromAssessment> | undefined;
  reportSnapshot: ReturnType<typeof parseReportSnapshot> | null;
  aiInsight: ReturnType<typeof readAiInsightFromSnapshot> | null;
}): BidIntelligenceInput {
  const analysis = input.analysis;
  const assessment = analysis?.opportunityAssessment;
  const structured = input.aiInsight?.structuredAnalysis ?? input.reportSnapshot?.opportunity?.structuredAnalysis;
  const enrichmentStatus =
    hasStrategyMarker(assessment?.strategyActions, "analysis_stage:failed_enrichment")
      ? "failed"
      : readSourceEnrichmentStatus(analysis?.sourceReferences) ?? undefined;

  return {
    opportunity: {
      id: analysis?.id ?? "",
      title: analysis?.caseName,
      objeto: assessment?.procurementObject ?? structured?.resumo.objeto ?? null,
      orgao: analysis?.agency ?? structured?.resumo.orgao ?? null,
      modalidade: structured?.resumo.modalidade ?? null,
      valorEstimado:
        typeof assessment?.estimatedTotalValueCents === "number"
          ? assessment.estimatedTotalValueCents / 100
          : null,
      dataDisputa: structured?.prazos.data_sessao ?? analysis?.sessionDate ?? null,
      dataLimiteProposta: structured?.prazos.data_fim_propostas ?? null,
      source: "LicitaCheck"
    },
    assessment: assessment
      ? {
          decision: input.finalDecision?.decision ?? null,
          score: assessment.commercialScore,
          confidence: null,
          reasons: input.finalDecision?.favorPoints ?? [],
          risks: [
            ...(input.finalDecision?.attentionPoints ?? []),
            ...(Array.isArray(assessment.requiredDocumentHighlights)
              ? assessment.requiredDocumentHighlights.filter((item): item is string => typeof item === "string")
              : [])
          ],
          alerts: [
            ...(Array.isArray(assessment.clarificationPoints)
              ? assessment.clarificationPoints.map((item) =>
                  item && typeof item === "object" && "title" in item
                    ? String((item as { title?: unknown }).title ?? "")
                    : ""
                )
              : []),
            ...(Array.isArray(assessment.impugnationPoints)
              ? assessment.impugnationPoints.map((item) =>
                  item && typeof item === "object" && "title" in item
                    ? String((item as { title?: unknown }).title ?? "")
                    : ""
                )
              : [])
          ].filter(Boolean)
        }
      : null,
    report: {
      habilitacao: structured?.analise?.pontos_criticos ?? null,
      riscos: [
        ...(input.aiInsight?.criticalFindings ?? []),
        ...(input.aiInsight?.criticalAlerts ?? []),
        ...(input.finalDecision?.attentionPoints ?? [])
      ],
      prazos: structured?.prazos ?? null,
      itens: assessment?.itemsSnapshot ?? null,
      resumo:
        input.aiInsight?.executiveSummary ??
        input.reportSnapshot?.opportunity?.finalDecision?.summary ??
        null,
      enrichmentStatus
    },
    historicalSignals: null
  };
}

function humanScoreTone(value: number, max: number) {
  const ratio = max > 0 ? value / max : 0;

  if (ratio >= 0.75) {
    return "Favorável";
  }

  if (ratio >= 0.45) {
    return "Vale revisar";
  }

  return "Ponto de atenção";
}

function ScoreBreakdown({
  breakdown
}: {
  breakdown:
    | {
        compatibilidade: number;
        complexidade: number;
        habilitacao: number;
        margem: number;
        concorrencia: number;
        riscoJuridico: number;
        operacional: number;
      }
    | undefined;
}) {
  if (!breakdown) {
    return <p className="text-sm text-muted-foreground">Sem detalhes comerciais nesta rodada.</p>;
  }

  const rows = [
    ["Objeto", humanScoreTone(breakdown.compatibilidade, 20)],
    ["Complexidade", humanScoreTone(15 - breakdown.complexidade, 15)],
    ["Habilitação", humanScoreTone(breakdown.habilitacao, 15)],
    ["Margem", humanScoreTone(breakdown.margem, 20)],
    ["Concorrência", humanScoreTone(10 - breakdown.concorrencia, 10)],
    ["Risco jurídico", humanScoreTone(10 - breakdown.riscoJuridico, 10)],
    ["Operação", humanScoreTone(breakdown.operacional, 10)]
  ] as const;

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="rounded-lg border border-border/80 bg-white px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#98A2B3]">{label}</p>
          <p className="mt-1 text-sm font-semibold text-[#0B0F1A]">{value}</p>
        </div>
      ))}
    </div>
  );
}

export default async function OpportunityReportPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const analysis = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (analysis === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!analysis) {
    notFound();
  }

  if (analysis.kind !== "OPPORTUNITY_SCOUT") {
    redirect(`/analyses/${analysis.id}/report`);
  }

  const latestReport = analysis.generatedReports[0];
  const aiInsight = latestReport?.contentSnapshot
    ? readAiInsightFromSnapshot(latestReport.contentSnapshot)
    : null;
  const reportSnapshot = latestReport?.contentSnapshot
    ? parseReportSnapshot(latestReport.contentSnapshot)
    : null;
  const extractedSignals = aiInsight?.extractedSignals;
  const objectDiagnostics = reportSnapshot?.opportunity?.objectDiagnostics;
  const sectionAnalyses = reportSnapshot?.opportunity?.sectionAnalyses ?? [];
  const assessmentFinalDecision = analysis.opportunityAssessment
    ? buildCanonicalFinalDecisionFromAssessment(analysis.opportunityAssessment, {
        agency: analysis.agency,
        sessionDate: analysis.sessionDate.toISOString()
      })
    : null;
  const aiLabFinalDecision = aiInsight?.model === "ai-lab" ? aiInsight.finalDecision : null;
  const finalDecision =
    aiLabFinalDecision ??
    assessmentFinalDecision ??
    reportSnapshot?.opportunity?.finalDecision ??
    aiInsight?.finalDecision;
  const structuredAnalysisSource =
    aiInsight?.structuredAnalysis ?? reportSnapshot?.opportunity?.structuredAnalysis;
  const structuredAnalysis =
    structuredAnalysisSource && finalDecision
      ? {
          ...structuredAnalysisSource,
          decisao: finalDecision
        }
      : structuredAnalysisSource;
  const hasPartialDocumentEnrichment = hasStrategyMarker(
    analysis.opportunityAssessment?.strategyActions,
    "analysis_stage:failed_enrichment"
  );
  const documentDiagnostic = await getAnalysisDocumentDiagnostic(user.id, id).catch(() => null);
  const needsCorrectEditalUpload =
    documentDiagnostic?.manualCorrectionAction === "UPLOAD_CORRECT_EDITAL";
  const bidIntelligence = buildBidIntelligence(
    buildBidIntelligenceInput({
      analysis,
      finalDecision,
      reportSnapshot,
      aiInsight
    })
  );

  const fullReport = aiInsight?.fullReport?.trim() ?? "";
  const hasAiNarrative = hasAiLabNarrativeReport(aiInsight, fullReport);
  const reportReady = fullReport.length > 0 || Boolean(finalDecision?.summary) || hasAiNarrative;
  const officialLinks = readOfficialLinks(analysis.sourceReferences);

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Relatório da licitação</p>
            <h1 className="mt-1 text-2xl font-semibold text-foreground">
              Decisão da licitação
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Visão curta, objetiva e pronta para decisão.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {officialLinks.primaryDocument ? (
              <Button asChild>
                <a href={officialLinks.primaryDocument.url} target="_blank" rel="noreferrer" className="gap-2">
                  <Download className="h-4 w-4" />
                  Baixar edital
                </a>
              </Button>
            ) : null}
            {officialLinks.processUrl ? (
              <Button asChild variant="outline">
                <a href={officialLinks.processUrl} target="_blank" rel="noreferrer" className="gap-2">
                  <ExternalLink className="h-4 w-4" />
                  Processo
                </a>
              </Button>
            ) : null}
            {officialLinks.pncpUrl ? (
              <Button asChild variant="outline">
                <a href={officialLinks.pncpUrl} target="_blank" rel="noreferrer" className="gap-2">
                  <ExternalLink className="h-4 w-4" />
                  Página oficial
                </a>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Link>
            </Button>
            <GenerateAiReportButton
              analysisId={analysis.id}
              idleLabel={hasAiNarrative ? "Atualizar AI Lab" : "Gerar com AI Lab"}
              pendingLabel="Analisando edital..."
              variant="outline"
              className="border-border"
              errorClassName="max-w-[220px]"
            />
            <ReportPrintToolbar />
          </div>
        </div>
      </section>

      <section className="surface rounded-[24px] border border-border/70 p-4 sm:p-6 print:border-none print:bg-white print:p-0">
        {!reportReady ? (
          <div className="min-h-[360px] rounded-[16px] border border-dashed border-border bg-card/70 p-6">
            <h2 className="text-lg font-semibold text-foreground">Nenhuma análise gerada</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Clique em <span className="font-semibold">Reprocessar análise</span> na tela da licitação para atualizar a leitura.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-[#F8FAFC] p-5 dark:border-border dark:bg-none dark:from-transparent dark:to-transparent dark:bg-card/60">
              <p className="panel-label">Decisão executiva</p>
              <h2 className="mt-1 text-xl font-semibold text-foreground">
                {finalDecision?.decision ?? aiInsight?.executiveHeadline ?? "ANALISAR"}
              </h2>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">
                {finalDecision?.summary ??
                  aiInsight?.executiveSummary ??
                  "Sem resumo consolidado nesta rodada."}
              </p>
              {hasPartialDocumentEnrichment ? (
                <p className="mt-3 inline-flex rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#92400E]">
                  Análise preliminar concluída. A recomendação considera as informações oficiais disponíveis.
                </p>
              ) : null}
              {needsCorrectEditalUpload ? (
                <div className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3">
                  <p className="text-sm font-semibold text-[#92400E]">
                    {formatAnalysisStatusDescription(documentDiagnostic.documentAnalysisStatus)}
                  </p>
                  <div className="mt-3">
                    <CorrectEditalUploadButton analysisId={analysis.id} variant="default" />
                  </div>
                </div>
              ) : null}
            </div>

            {aiInsight && hasAiNarrative ? (
              <AiLabNarrativeReport aiInsight={aiInsight} fullReport={fullReport} />
            ) : null}

            <div className={hasAiNarrative ? "hidden" : ""}>
              <BidIntelligenceCard intelligence={bidIntelligence} />
            </div>

            <div className={`grid gap-3 md:grid-cols-3 ${hasAiNarrative ? "hidden" : ""}`}>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Decisão</p>
                <span
                  className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${decisionClassName(finalDecision?.decision ?? "ANALISAR")}`}
                >
                  {finalDecision?.decision ?? "ANALISAR"}
                </span>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Resumo</p>
                <p className="mt-2 text-sm font-medium text-[#0B0F1A]">
                  {finalDecision?.summary ?? aiInsight?.riskOutlook ?? "Não informado"}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label">Leitura geral</p>
                <p className="mt-2 text-sm font-medium text-[#0B0F1A]">
                  {decisionReading(finalDecision?.decision)}
                </p>
              </div>
            </div>

            {structuredAnalysis ? (
              <div className={`grid gap-3 lg:grid-cols-2 ${hasAiNarrative ? "hidden" : ""}`}>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">1. Resumo do edital</p>
                  <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                    {Object.entries({
                      "Órgão": structuredAnalysis.resumo.orgao,
                      "Edital": structuredAnalysis.resumo.numero_edital,
                      "Modalidade": structuredAnalysis.resumo.modalidade,
                      "Objeto": structuredAnalysis.resumo.objeto,
                      "Valor estimado": structuredAnalysis.resumo.valor_estimado,
                      "Critério": structuredAnalysis.resumo.criterio_julgamento,
                      "Modo disputa": structuredAnalysis.resumo.modo_disputa,
                      "Plataforma": structuredAnalysis.resumo.plataforma
                    }).map(([label, value]) => (
                      <p key={label}><span className="font-semibold">{label}:</span> {value ?? "Não localizado"}</p>
                    ))}
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">2. Como funciona a execução</p>
                  <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">{structuredAnalysis.execucao}</p>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">3. Prazos</p>
                  <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                    <p><span className="font-semibold">Início propostas:</span> {structuredAnalysis.prazos.data_inicio_propostas ?? "Não localizado"}</p>
                    <p><span className="font-semibold">Fim propostas:</span> {structuredAnalysis.prazos.data_fim_propostas ?? "Não localizado"}</p>
                    <p><span className="font-semibold">Sessão:</span> {structuredAnalysis.prazos.data_sessao ?? "Não localizada"}</p>
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">4. Classificação</p>
                  <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                    <p><span className="font-semibold">Exclusivo ME/EPP:</span> {structuredAnalysis.classificacao.exclusivo_me_epp ?? "Não localizado"}</p>
                    <p><span className="font-semibold">Dividido em itens/lotes:</span> {structuredAnalysis.classificacao.dividido_itens ?? "Não localizado"}</p>
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">5. Pontos críticos</p>
                  <div className="mt-2">{renderList(structuredAnalysis.analise.pontos_criticos)}</div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">6. Pontos favoráveis</p>
                  <div className="mt-2">{renderList(structuredAnalysis.analise.pontos_favoraveis)}</div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">7. Lacunas</p>
                  <div className="mt-2">{renderList(structuredAnalysis.analise.lacunas)}</div>
                </div>
                <div className="rounded-2xl border border-border bg-white p-4">
                  <p className="panel-label">8. Decisão final</p>
                  <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">{structuredAnalysis.decisao.decision}</p>
                  <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">{structuredAnalysis.decisao.summary}</p>
                </div>
              </div>
            ) : null}

            <div className={`grid gap-3 lg:grid-cols-2 ${hasAiNarrative ? "hidden" : ""}`}>
              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2">
                  <ListChecks className="h-4 w-4" />
                  Fatores-chave (top 5)
                </p>
                <div className="mt-2">
                  {renderList(finalDecision?.favorPoints ?? aiInsight?.evidenceHighlights)}
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-white p-4">
                <p className="panel-label flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  Riscos críticos
                </p>
                <div className="mt-2">
                  {renderList(finalDecision?.attentionPoints ?? aiInsight?.criticalAlerts)}
                </div>
              </div>
            </div>

            <div className={`rounded-2xl border border-border bg-white p-4 ${hasAiNarrative ? "hidden" : ""}`}>
              <p className="panel-label flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />Conclusão final</p>
              <p className="mt-2 text-sm leading-7 text-[#0B0F1A]">
                {aiInsight?.finalConclusion ??
                  finalDecision?.summary ??
                  aiInsight?.riskOutlook ??
                  "Sem conclusão consolidada nesta rodada."}
              </p>
            </div>

            <details className={`rounded-2xl border border-border bg-white p-4 print:hidden ${hasAiNarrative ? "hidden" : ""}`}>
              <summary className="cursor-pointer list-none text-sm font-semibold text-[#0B0F1A] flex items-center gap-2">
                <ListChecks className="h-4 w-4" /> Detalhes avançados
              </summary>
              <div className="mt-3 grid gap-3 border-t border-border pt-3 lg:grid-cols-2">
                <div className="rounded-xl border border-border bg-white p-3">
                  <p className="panel-label">Informações gerais</p>
                  <div className="mt-2 grid gap-1 text-sm text-[#0B0F1A]">
                    <p><span className="font-semibold">Objeto:</span> {finalDecision?.basicInfo.objeto ?? aiInsight?.generalInfo?.objeto ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Órgão:</span> {finalDecision?.basicInfo.orgao ?? aiInsight?.generalInfo?.orgao ?? analysis.agency}</p>
                    <p><span className="font-semibold">Modalidade:</span> {aiInsight?.generalInfo?.modalidade ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Data:</span> {finalDecision?.basicInfo.dataSessao ?? aiInsight?.generalInfo?.data ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                    <p><span className="font-semibold">Valor estimado:</span> {finalDecision?.basicInfo.valorEstimado ?? aiInsight?.generalInfo?.valorEstimado ?? "NÃO LOCALIZADO COM CLAREZA NO EDITAL"}</p>
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-white p-3">
                  <p className="panel-label">Detalhes comerciais</p>
                  <div className="mt-2">
                    <ScoreBreakdown breakdown={aiInsight?.scoreBreakdown} />
                  </div>
                </div>
                {extractedSignals ? (
                  <div className="rounded-xl border border-border bg-white p-3 lg:col-span-2">
                    <p className="panel-label">Pontos encontrados</p>
                    <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A] sm:grid-cols-3">
                      <p>
                        <span className="font-semibold">Complexidade técnica:</span>{" "}
                        {extractedSignals.technicalComplexity}
                      </p>
                      <p>
                        <span className="font-semibold">Margem estimada:</span>{" "}
                        {extractedSignals.estimatedMargin}
                      </p>
                      <p>
                        <span className="font-semibold">Competição estimada:</span>{" "}
                        {extractedSignals.estimatedCompetition}
                      </p>
                    </div>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div>
                        <p className="panel-label">Requisitos e prazos críticos</p>
                        <div className="mt-2">
                          {renderList([
                            ...extractedSignals.criticalRequirements,
                            ...extractedSignals.deadlines
                          ])}
                        </div>
                      </div>
                      <div>
                        <p className="panel-label">Riscos de extração</p>
                        <div className="mt-2">
                          {renderList([
                            ...extractedSignals.qualificationRisks,
                            ...extractedSignals.operationalRisks,
                            ...extractedSignals.legalRisks,
                            ...extractedSignals.targetingSignals
                          ])}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
                {objectDiagnostics ? (
                  <div className="rounded-xl border border-border bg-white p-3">
                    <p className="panel-label">Legibilidade do objeto</p>
                    <div className="mt-2 grid gap-2 text-sm text-[#0B0F1A]">
                      <p>
                        <span className="font-semibold">Nível:</span>{" "}
                        {objectDiagnostics.readabilityLevel}
                      </p>
                      <p>
                        <span className="font-semibold">Clareza:</span>{" "}
                        {humanScoreTone(objectDiagnostics.clarityScore, 100)}
                      </p>
                      <p className="leading-6 text-[#334155]">{objectDiagnostics.summary}</p>
                    </div>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div>
                        <p className="panel-label">Pontos fortes</p>
                        <div className="mt-2">{renderList(objectDiagnostics.strengths)}</div>
                      </div>
                      <div>
                        <p className="panel-label">Riscos do objeto</p>
                        <div className="mt-2">{renderList(objectDiagnostics.risks)}</div>
                      </div>
                    </div>
                  </div>
                ) : null}
                {sectionAnalyses.length > 0 ? (
                  <div className="rounded-xl border border-border bg-white p-3 lg:col-span-2">
                    <p className="panel-label">Leitura por seções</p>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      {sectionAnalyses.map((section) => (
                        <div
                          key={`${section.section}-${section.summary}`}
                          className="rounded-xl border border-border bg-white p-3"
                        >
                          <p className="text-sm font-semibold text-[#0B0F1A]">{section.section}</p>
                          <p className="mt-2 text-sm leading-6 text-[#334155]">
                            {section.summary}
                          </p>
                          <div className="mt-2">{renderList(section.evidence)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </details>

            {!hasAiNarrative ? (
            <details className="rounded-2xl border border-border bg-white p-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-[#0B0F1A] flex items-center gap-2">
                <FileText className="h-4 w-4" /> Ver relatório completo
              </summary>
              <div className="mt-3 whitespace-pre-wrap border-t border-border pt-3 text-sm leading-7 text-[#0B0F1A]">
                {fullReport}
              </div>
            </details>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
