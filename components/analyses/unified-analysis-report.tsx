"use client";

import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  FileText,
  Lightbulb,
  ListChecks,
  ListOrdered,
  MessageCircleQuestion,
  Scale,
  Shield,
  ShieldAlert,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  XCircle,
  Zap,
  ExternalLink,
  MessageCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { formatCurrencyBRL, formatDate } from "@/lib/format";

// Guarda contra strings de data inválidas — formatDate lança RangeError
// se new Date(value) resultar em Invalid Date.
function safeFormatDate(value: string | undefined | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  return formatDate(d);
}

// ============================================================================
// Types
// ============================================================================

export type DecisionType = "PARTICIPAR" | "COM_ATENCAO" | "NAO_PARTICIPAR" | "ANALISE_INSUFICIENTE";
export type RiskLevel = "Baixo" | "Médio" | "Alto" | "Crítico";

export interface RiskMatrixItem {
  cause: string;
  level: string;
  risk: string;
  reduceAction: string;
  consequence: string;
}

export interface ItemAnalysis {
  item: string;
  recommendation: string;
  commercialRisk: string;
  description: string;
  practicalNote?: string;
  technicalDifficulty?: string;
  estimatedValue?: string;
  mandatorySpecs?: string[];
}

export interface DocumentChecklistItem {
  category: string;
  document: string;
  practicalTip?: string;
  maxDeadline?: string;
  estimatedCost?: string;
  suggestedStatus: string;
  estimatedTimeToObtain?: string;
}

export interface PregoeiroQuestion {
  subject: string;
  reason: string;
  impact: string;
  question: string;
}

export interface EditalInconsistency {
  level: string;
  problem: string;
  where: string;
  practicalRisk: string;
  whyItMatters: string;
  recommendedAction: string;
  pregoeiroQuestion?: string;
}

export interface UnifiedReportData {
  id: string;
  opportunityTitle: string;
  opportunityNumber?: string;
  agency: string;
  cnpj: string;
  uf: string;
  municipio?: string;
  modality: string;

  decision: DecisionType;
  decisionLabel: string;
  decisionSummary: string;
  confidence: number;
  score: number;

  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  dataSessao?: string;
  diasRestantes?: number;
  horasRestantes?: number;

  valorEstimado?: string;
  criterio?: string;

  topPositiveFactors?: Array<{ text: string; category: string }>;
  topRiskFactors?: Array<{ text: string; severity: RiskLevel }>;
  criticalRequirements?: Array<{ item: string; status: "OK" | "ATENCAO" | "PENDENTE" | "BLOQUEANTE" }>;

  executiveSummary?: string;
  alerts?: Array<{ title: string; description: string; severity: RiskLevel }>;
  actionTimeline?: Array<{ label: string; date?: string; status: string }>;
  financialScenarios?: Array<{ name: string; description: string; risk: "BAIXO" | "MÉDIO" | "ALTO" }>;

  // Dados ricos do AI Lab
  condicaoMinima?: string;
  proximoPasso?: string;
  fraseFinal?: string;
  riskMatrix?: RiskMatrixItem[];
  itemAnalysis?: ItemAnalysis[];
  documentChecklist?: DocumentChecklistItem[];
  pregoeiroQuestions?: PregoeiroQuestion[];
  disputeStrategy?: {
    generalRecommendation: string;
    itemsToAvoid: string[];
    itemsToPrioritize: string[];
    agressiveScenario?: string;
    competitiveScenario?: string;
    conservativeScenario?: string;
  } | null;
  priceStrategy?: {
    guideline: string | null;
    conclusion: string | null;
    priceTable: any;
    researchPlan: any;
  };
  operationalChecklist?: {
    ifWin: string[];
    beforeProposal: any[];
    onDisputeDay: string[];
  } | null;
  editalInconsistencies?: EditalInconsistency[];
  editalClassification?: { category: string; justification: string } | null;
  clarificationDraft?: string;
  commercialViability?: { status: string; message: string; items: any[] } | null;
  clientValueCheck?: Record<string, any> | null;

  linkEdital?: string;
  linkPortal?: string;
}

interface Props {
  data: UnifiedReportData;
  className?: string;
}

// ============================================================================
// Helpers
// ============================================================================

function getDecisionConfig(decision: DecisionType) {
  const configs = {
    PARTICIPAR: {
      label: "PARTICIPAR",
      bgClass: "bg-emerald-50 dark:bg-emerald-900/25",
      borderClass: "border-emerald-200 dark:border-emerald-700",
      badgeClass: "bg-emerald-500 text-white",
      icon: CheckCircle2,
      description: "Recomendamos participar desta licitação"
    },
    COM_ATENCAO: {
      label: "PARTICIPAR COM ATENÇÃO",
      bgClass: "bg-amber-50 dark:bg-amber-900/25",
      borderClass: "border-amber-200 dark:border-amber-700",
      badgeClass: "bg-amber-500 text-white",
      icon: AlertTriangle,
      description: "Participe, mas com cuidado nestes pontos"
    },
    NAO_PARTICIPAR: {
      label: "NÃO PARTICIPAR",
      bgClass: "bg-red-50 dark:bg-red-900/25",
      borderClass: "border-red-200 dark:border-red-700",
      badgeClass: "bg-red-500 text-white",
      icon: XCircle,
      description: "Não recomendamos participar"
    },
    ANALISE_INSUFICIENTE: {
      label: "ANALISAR",
      bgClass: "bg-slate-50 dark:bg-slate-800/30",
      borderClass: "border-slate-200 dark:border-slate-700",
      badgeClass: "bg-slate-500 text-white",
      icon: FileText,
      description: "Análise em andamento ou dados insuficientes"
    },
  };
  return configs[decision] || configs.ANALISE_INSUFICIENTE;
}

function getScoreColor(score: number) {
  if (score >= 7) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 4) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function severityToBadge(sev: string): "default" | "secondary" | "destructive" | "outline" {
  const s = sev.toUpperCase();
  if (s === "CRÍTICO" || s === "CRITICO" || s === "ALTO") return "destructive";
  if (s === "MÉDIO" || s === "MEDIO") return "secondary";
  return "outline";
}

function levelToColor(level: string): string {
  const l = level.toUpperCase();
  if (l === "CRITICO" || l === "CRÍTICO" || l === "ALTO") return "text-red-500";
  if (l === "MEDIO" || l === "MÉDIO") return "text-amber-500";
  return "text-emerald-500";
}

// ============================================================================
// Subcomponentes
// ============================================================================

function SectionCard({
  title,
  description,
  icon: Icon,
  children,
  accent,
}: {
  title: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  accent?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Icon className={cn("w-4 h-4", accent || "text-neutral-500")} />
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

// ============================================================================
// Componente principal
// ============================================================================

export function UnifiedAnalysisReport({ data, className }: Props) {
  const config = getDecisionConfig(data.decision);
  const scoreColor = getScoreColor(data.score);
  const diasRestantes = data.diasRestantes ?? 0;
  const urgente = diasRestantes <= 3;

  const hasRiskMatrix = (data.riskMatrix?.length ?? 0) > 0;
  const hasItemAnalysis = (data.itemAnalysis?.length ?? 0) > 0;
  const hasDocChecklist = (data.documentChecklist?.length ?? 0) > 0;
  const hasPregoeiroQ = (data.pregoeiroQuestions?.length ?? 0) > 0;
  const hasInconsistencies = (data.editalInconsistencies?.length ?? 0) > 0;
  const hasDisputeStrategy = Boolean(data.disputeStrategy);
  const hasOperationalChecklist = Boolean(data.operationalChecklist);
  const hasClarification = Boolean(data.clarificationDraft);

  const copyToClipboard = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
  };

  return (
    <div className={cn("space-y-5", className)}>

      {/* ═══════════════════════════════════════════════════════════════════
          HERO DE DECISÃO
      ═══════════════════════════════════════════════════════════════════ */}
      <div className={cn(
        "relative overflow-hidden rounded-2xl border-2 p-6 md:p-8",
        config.bgClass,
        config.borderClass
      )}>
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className={cn("p-4 rounded-full shadow-sm", config.badgeClass)}>
              <config.icon className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight">{config.label}</h2>
              <p className="text-sm text-neutral-500 mt-1 max-w-2xl">{config.description}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:flex md:items-center md:gap-6">
            <div className="text-center">
              <div className={cn("text-4xl md:text-5xl font-bold tabular-nums", scoreColor)}>
                {data.score.toFixed(1)}
              </div>
              <p className="text-xs text-neutral-500 uppercase tracking-wider mt-1">Score / 10</p>
            </div>

            {data.confidence != null && (
              <div className="text-center">
                <div className="text-2xl font-semibold">{Math.round(data.confidence)}%</div>
                <p className="text-xs text-neutral-500 uppercase tracking-wider mt-1">Confiança</p>
              </div>
            )}

            {data.diasRestantes !== undefined && (
              <div className="text-center">
                <div className={cn("text-2xl font-semibold tabular-nums", urgente && "text-red-600")}>
                  {diasRestantes > 0 ? `${diasRestantes}d` : `${data.horasRestantes ?? 0}h`}
                </div>
                <p className="text-xs text-neutral-500 uppercase tracking-wider mt-1">Restam</p>
              </div>
            )}
          </div>
        </div>

        {data.decisionSummary ? (
          <p className="mt-4 text-sm text-neutral-500 leading-relaxed max-w-4xl">{data.decisionSummary}</p>
        ) : null}

        {data.fraseFinal ? (
          <div className="mt-4 p-3 rounded-lg bg-neutral-50/60 backdrop-blur-sm border border-neutral-200/50">
            <p className="text-sm font-medium leading-relaxed">{data.fraseFinal}</p>
          </div>
        ) : null}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          SNAPSHOT — infos rápidas em grid
      ═══════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-lg border bg-white p-3">
          <p className="text-xs text-neutral-500 uppercase tracking-wider">Órgão</p>
          <p className="text-sm font-medium mt-1 truncate">{data.agency}</p>
        </div>
        <div className="rounded-lg border bg-white p-3">
          <p className="text-xs text-neutral-500 uppercase tracking-wider">Modalidade</p>
          <p className="text-sm font-medium mt-1 truncate">{data.modality}</p>
        </div>
        {data.valorEstimado ? (
          <div className="rounded-lg border bg-white p-3">
            <p className="text-xs text-neutral-500 uppercase tracking-wider">Valor estimado</p>
            <p className="text-sm font-semibold mt-1">{data.valorEstimado}</p>
          </div>
        ) : null}
        {data.criterio ? (
          <div className="rounded-lg border bg-white p-3">
            <p className="text-xs text-neutral-500 uppercase tracking-wider">Critério</p>
            <p className="text-sm font-medium mt-1 truncate">{data.criterio}</p>
          </div>
        ) : null}
        {data.dataAberturaProposta ? (
          <div className="rounded-lg border bg-white p-3">
            <p className="text-xs text-neutral-500 uppercase tracking-wider">Abertura propostas</p>
            <p className="text-sm font-medium mt-1">{safeFormatDate(data.dataAberturaProposta)}</p>
          </div>
        ) : null}
        {data.dataEncerramentoProposta ? (
          <div className={cn("rounded-lg border bg-white p-3", urgente && "border-red-300 bg-red-50/40")}>
            <p className="text-xs text-neutral-500 uppercase tracking-wider">Encerramento</p>
            <p className={cn("text-sm font-medium mt-1", urgente && "text-red-600")}>{safeFormatDate(data.dataEncerramentoProposta)}</p>
          </div>
        ) : null}
        {data.dataSessao ? (
          <div className="rounded-lg border bg-white p-3">
            <p className="text-xs text-neutral-500 uppercase tracking-wider">Sessão</p>
            <p className="text-sm font-medium mt-1">{safeFormatDate(data.dataSessao)}</p>
          </div>
        ) : null}
        {data.editalClassification ? (
          <div className="rounded-lg border bg-white p-3">
            <p className="text-xs text-neutral-500 uppercase tracking-wider">Classificação</p>
            <p className="text-sm font-medium mt-1 truncate">{data.editalClassification.category}</p>
          </div>
        ) : null}
      </div>

      {/* Condição mínima + próximo passo */}
      {(data.condicaoMinima || data.proximoPasso) && (
        <div className="grid gap-3 md:grid-cols-2">
          {data.condicaoMinima ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 dark:bg-amber-900/20 p-4">
              <p className="text-xs text-amber-700 dark:text-amber-400 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" /> Condição mínima para participar
              </p>
              <p className="text-sm mt-2 leading-relaxed">{data.condicaoMinima}</p>
            </div>
          ) : null}
          {data.proximoPasso ? (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 dark:bg-blue-900/20 p-4">
              <p className="text-xs text-blue-700 dark:text-blue-400 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Próximo passo recomendado
              </p>
              <p className="text-sm mt-2 leading-relaxed">{data.proximoPasso}</p>
            </div>
          ) : null}
        </div>
      )}

      {/* Resumo executivo */}
      {data.executiveSummary ? (
        <SectionCard title="Resumo executivo" icon={Lightbulb} accent="text-amber-500">
          <p className="text-sm leading-relaxed">{data.executiveSummary}</p>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          DECISÃO — pontos positivos / atenção
      ═══════════════════════════════════════════════════════════════════ */}
      <div className="grid gap-4 md:grid-cols-2">
        <SectionCard title="Pontos positivos" icon={CheckCircle2} accent="text-emerald-500">
          <div className="space-y-2">
            {data.topPositiveFactors?.length ? (
              data.topPositiveFactors.map((f, i) => (
                <div key={i} className="flex items-start gap-2 p-2.5 rounded-lg border bg-emerald-50/60 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-700 text-sm">
                  <Check className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                  <span>{f.text}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-neutral-500">Nenhum fator positivo identificado.</p>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Pontos de atenção" icon={AlertTriangle} accent="text-amber-500">
          <div className="space-y-2">
            {data.topRiskFactors?.length ? (
              data.topRiskFactors.map((f, i) => (
                <div key={i} className={cn(
                  "flex items-start gap-2 p-2.5 rounded-lg border text-sm",
                  f.severity === "Alto" || f.severity === "Crítico"
                    ? "bg-red-50/60 dark:bg-red-900/20 border-red-200 dark:border-red-700"
                    : "bg-amber-50/60 dark:bg-amber-900/20 border-amber-200 dark:border-amber-700"
                )}>
                  <AlertTriangle className={cn("w-4 h-4 mt-0.5 shrink-0", f.severity === "Alto" || f.severity === "Crítico" ? "text-red-500" : "text-amber-500")} />
                  <div>
                    <p>{f.text}</p>
                    <Badge variant={severityToBadge(f.severity)} className="mt-1 text-[10px]">{f.severity}</Badge>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-neutral-500">Nenhum fator de risco identificado.</p>
            )}
          </div>
        </SectionCard>
      </div>

      {/* Matriz de riscos (rica) */}
      {hasRiskMatrix ? (
        <SectionCard title="Matriz de riscos" description="Riscos identificados no edital com plano de mitigação" icon={ShieldAlert} accent="text-red-500">
          <div className="space-y-2">
            {data.riskMatrix!.map((m, i) => (
              <div key={i} className="rounded-lg border bg-white p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-medium">{m.risk}</p>
                  <Badge variant={severityToBadge(m.level)} className="text-[10px]">{m.level}</Badge>
                </div>
                <div className="grid gap-2 text-xs text-neutral-500 md:grid-cols-3">
                  <div><span className="font-semibold text-neutral-900">Causa:</span> {m.cause}</div>
                  <div><span className="font-semibold text-neutral-900">Consequência:</span> {m.consequence}</div>
                  <div><span className="font-semibold text-neutral-900">Como reduzir:</span> {m.reduceAction}</div>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Alertas/armadilhas */}
      {data.alerts?.length ? (
        <SectionCard title="Alertas e armadilhas" icon={Zap} accent="text-amber-500">
          <div className="space-y-2">
            {data.alerts.map((alert, i) => (
              <div key={i} className={cn(
                "p-3 rounded-lg border",
                alert.severity === "Crítico" || alert.severity === "Alto"
                  ? "bg-red-50/60 dark:bg-red-900/20 border-red-200 dark:border-red-700"
                  : "bg-amber-50/60 dark:bg-amber-900/20 border-amber-200 dark:border-amber-700"
              )}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm">{alert.title}</p>
                  <Badge variant={severityToBadge(alert.severity)} className="text-[10px]">{alert.severity}</Badge>
                </div>
                <p className="text-xs text-neutral-500 mt-1.5 leading-relaxed">{alert.description}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Inconsistências do edital */}
      {hasInconsistencies ? (
        <SectionCard title="Inconsistências do edital" description="Problemas que podem gerar perguntas ao pregoeiro" icon={AlertTriangle} accent="text-amber-500">
          <div className="space-y-2">
            {data.editalInconsistencies!.map((inc, i) => (
              <div key={i} className="rounded-lg border bg-white p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-medium">{inc.problem}</p>
                  <Badge variant={severityToBadge(inc.level)} className="text-[10px]">{inc.level}</Badge>
                </div>
                <p className="text-xs text-neutral-500"><span className="font-semibold text-neutral-900">Onde:</span> {inc.where}</p>
                <p className="text-xs text-neutral-500 mt-1"><span className="font-semibold text-neutral-900">Risco prático:</span> {inc.practicalRisk}</p>
                {inc.recommendedAction ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1.5"><span className="font-semibold">Ação:</span> {inc.recommendedAction}</p>
                ) : null}
                {inc.pregoeiroQuestion ? (
                  <p className="text-xs text-blue-700 dark:text-blue-400 mt-1.5"><span className="font-semibold">Pergunta sugerida:</span> {inc.pregoeiroQuestion}</p>
                ) : null}
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Cenários financeiros */}
      {data.financialScenarios?.length ? (
        <SectionCard title="Simulação de cenários" description="Cenários financeiros projetados pela IA" icon={TrendingUp} accent="text-emerald-500">
          <div className="grid gap-2 md:grid-cols-3">
            {data.financialScenarios.map((s, i) => (
              <div key={i} className={cn(
                "rounded-lg border p-3",
                s.risk === "ALTO" ? "border-red-200 bg-red-50/40 dark:bg-red-900/20" :
                s.risk === "MÉDIO" ? "border-amber-200 bg-amber-50/40 dark:bg-amber-900/20" :
                "border-emerald-200 bg-emerald-50/40 dark:bg-emerald-900/20"
              )}>
                <Badge variant={severityToBadge(s.risk === "ALTO" ? "Alto" : s.risk === "MÉDIO" ? "Médio" : "Baixo")} className="text-[10px] mb-2">{s.risk}</Badge>
                <p className="text-sm font-medium">{s.name}</p>
                <p className="text-xs text-neutral-500 mt-1 leading-relaxed">{s.description}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          ANÁLISE ITEM-A-ITEM
      ═══════════════════════════════════════════════════════════════════ */}
      {hasItemAnalysis ? (
        <SectionCard title="Análise item a item" description="Recomendações comerciais e técnicas por item" icon={ListOrdered} accent="text-blue-500">
          <div className="space-y-3">
            {data.itemAnalysis!.map((it, i) => (
              <div key={i} className="rounded-lg border bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-semibold">Item {it.item || i + 1}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline" className="text-[10px]">{it.recommendation}</Badge>
                    {it.commercialRisk ? (
                      <Badge variant={severityToBadge(it.commercialRisk)} className="text-[10px]">Risco: {it.commercialRisk}</Badge>
                    ) : null}
                    {it.technicalDifficulty ? (
                      <Badge variant="secondary" className="text-[10px]">Dif: {it.technicalDifficulty}</Badge>
                    ) : null}
                    {it.estimatedValue ? (
                      <Badge variant="default" className="text-[10px]">{it.estimatedValue}</Badge>
                    ) : null}
                  </div>
                </div>
                <p className="text-sm text-neutral-500 leading-relaxed">{it.description}</p>
                {it.practicalNote ? (
                  <p className="text-xs mt-2 p-2 rounded bg-neutral-100"><span className="font-semibold">Observação:</span> {it.practicalNote}</p>
                ) : null}
                {it.mandatorySpecs?.length ? (
                  <div className="mt-2">
                    <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-1">Especificações obrigatórias</p>
                    <ul className="text-xs space-y-1 list-disc pl-4">
                      {it.mandatorySpecs.map((s, j) => <li key={j}>{s}</li>)}
                    </ul>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          CHECKLIST DOCUMENTAL
      ═══════════════════════════════════════════════════════════════════ */}
      {hasDocChecklist ? (
        <SectionCard title="Checklist documental" description="Documentos exigidos com prazos, custo e status" icon={ListChecks} accent="text-blue-500">
          <div className="space-y-2">
            {data.documentChecklist!.map((c, i) => {
              const statusCfg: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
                obter_urgente: { label: "Obter urgente", variant: "destructive" },
                obrigatorio: { label: "Obrigatório", variant: "default" },
                recomendado: { label: "Recomendado", variant: "secondary" },
                opcional: { label: "Opcional", variant: "outline" },
              };
              const cfg = statusCfg[c.suggestedStatus] || { label: c.suggestedStatus, variant: "outline" as const };
              return (
                <div key={i} className="rounded-lg border bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{c.document}</p>
                      <p className="text-xs text-neutral-500 mt-0.5 uppercase tracking-wider">{c.category}</p>
                    </div>
                    <Badge variant={cfg.variant} className="text-[10px]">{cfg.label}</Badge>
                  </div>
                  {c.practicalTip ? (
                    <p className="text-xs mt-2 text-neutral-500"><span className="font-semibold text-neutral-900">Dica:</span> {c.practicalTip}</p>
                  ) : null}
                  <div className="grid grid-cols-3 gap-2 mt-2 text-xs">
                    {c.maxDeadline ? (
                      <div><span className="text-neutral-500">Prazo:</span> <span className="font-medium text-neutral-900">{c.maxDeadline}</span></div>
                    ) : null}
                    {c.estimatedCost ? (
                      <div><span className="text-neutral-500">Custo:</span> <span className="font-medium text-neutral-900">{c.estimatedCost}</span></div>
                    ) : null}
                    {c.estimatedTimeToObtain ? (
                      <div><span className="text-neutral-500">Tempo:</span> <span className="font-medium text-neutral-900">{c.estimatedTimeToObtain}</span></div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>
      ) : null}

      {/* Requisitos críticos (legado summary) */}
      {data.criticalRequirements?.length ? (
        <SectionCard title="Requisitos críticos" description="Verifique antes de participar" icon={ShieldAlert} accent="text-red-500">
          <div className="grid gap-2 md:grid-cols-2">
            {data.criticalRequirements.map((req, i) => (
              <div key={i} className={cn(
                "flex items-center gap-2 p-2.5 rounded-lg border text-sm",
                req.status === "OK" ? "bg-emerald-50/60 dark:bg-emerald-900/20" :
                req.status === "BLOQUEANTE" ? "bg-red-50/60 dark:bg-red-900/20" :
                "bg-amber-50/60 dark:bg-amber-900/20"
              )}>
                {req.status === "OK" ? <Check className="w-4 h-4 text-emerald-500" /> :
                 req.status === "BLOQUEANTE" ? <XCircle className="w-4 h-4 text-red-500" /> :
                 <AlertTriangle className="w-4 h-4 text-amber-500" />}
                <span className="flex-1">{req.item}</span>
                <Badge variant={req.status === "OK" ? "default" : req.status === "BLOQUEANTE" ? "destructive" : "outline"} className="text-[10px]">{req.status}</Badge>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          PERGUNTAS AO PREGOEIRO
      ═══════════════════════════════════════════════════════════════════ */}
      {hasPregoeiroQ ? (
        <SectionCard title="Perguntas ao pregoeiro" description="Sugestões de perguntas formais antes do certame" icon={MessageCircleQuestion} accent="text-blue-500">
          <div className="space-y-2">
            {data.pregoeiroQuestions!.map((p, i) => (
              <div key={i} className="rounded-lg border bg-white p-3">
                <p className="text-sm font-semibold mb-1">{p.subject}</p>
                <p className="text-sm italic text-neutral-900 bg-neutral-50 p-2 rounded mt-1">"{p.question}"</p>
                <div className="grid gap-1.5 mt-2 text-xs text-neutral-500">
                  <p><span className="font-semibold text-neutral-900">Motivo:</span> {p.reason}</p>
                  <p><span className="font-semibold text-neutral-900">Impacto:</span> {p.impact}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 h-7 text-xs"
                  onClick={() => copyToClipboard(p.question)}
                >
                  <Copy className="w-3 h-3 mr-1" /> Copiar pergunta
                </Button>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Minuta pedido de esclarecimento */}
      {hasClarification ? (
        <SectionCard title="Minuta de pedido de esclarecimento" description="Texto pronto para envio ao pregoeiro" icon={FileText} accent="text-blue-500">
          <div className="rounded-lg border bg-neutral-50 p-4 text-sm leading-relaxed whitespace-pre-wrap">
            {data.clarificationDraft}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => copyToClipboard(data.clarificationDraft!)}
          >
            <Copy className="w-4 h-4 mr-1" /> Copiar minuta completa
          </Button>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          ESTRATÉGIA DE DISPUTA
      ═══════════════════════════════════════════════════════════════════ */}
      {hasDisputeStrategy && data.disputeStrategy ? (
        <SectionCard title="Estratégia de disputa" description="O que priorizar e evitar no certame" icon={Target} accent="text-indigo-500">
          {data.disputeStrategy.generalRecommendation ? (
            <p className="text-sm mb-3">{data.disputeStrategy.generalRecommendation}</p>
          ) : null}
          <div className="grid gap-3 md:grid-cols-2">
            {data.disputeStrategy.itemsToPrioritize.length > 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-900/20 p-3">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider mb-2">Priorizar</p>
                <ul className="text-sm space-y-1 list-disc pl-4">
                  {data.disputeStrategy.itemsToPrioritize.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
            ) : null}
            {data.disputeStrategy.itemsToAvoid.length > 0 ? (
              <div className="rounded-lg border border-red-200 bg-red-50/40 dark:bg-red-900/20 p-3">
                <p className="text-xs font-semibold text-red-700 dark:text-red-400 uppercase tracking-wider mb-2">Evitar</p>
                <ul className="text-sm space-y-1 list-disc pl-4">
                  {data.disputeStrategy.itemsToAvoid.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
            ) : null}
          </div>
          {(data.disputeStrategy.agressiveScenario || data.disputeStrategy.conservativeScenario) ? (
            <div className="grid gap-2 md:grid-cols-2 mt-3 text-xs">
              {data.disputeStrategy.agressiveScenario ? (
                <div className="rounded border p-2"><span className="font-semibold">Agressivo:</span> {data.disputeStrategy.agressiveScenario}</div>
              ) : null}
              {data.disputeStrategy.conservativeScenario ? (
                <div className="rounded border p-2"><span className="font-semibold">Conservador:</span> {data.disputeStrategy.conservativeScenario}</div>
              ) : null}
            </div>
          ) : null}
        </SectionCard>
      ) : null}

      {/* Estratégia de preços */}
      {data.priceStrategy && (data.priceStrategy.guideline || data.priceStrategy.conclusion) ? (
        <SectionCard title="Estratégia de preços" description="Diretriz e plano de pesquisa recomendado" icon={DollarSign} accent="text-emerald-500">
          {data.priceStrategy.guideline ? (
            <p className="text-sm mb-2 p-2 rounded bg-neutral-100"><span className="font-semibold">Diretriz:</span> {data.priceStrategy.guideline}</p>
          ) : null}
          {data.priceStrategy.conclusion ? (
            <p className="text-sm"><span className="font-semibold">Conclusão:</span> {data.priceStrategy.conclusion}</p>
          ) : null}
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          CHECKLIST OPERACIONAL
      ═══════════════════════════════════════════════════════════════════ */}
      {hasOperationalChecklist && data.operationalChecklist ? (
        <SectionCard title="Checklist operacional" description="Ações por fase do certame" icon={ListChecks} accent="text-indigo-500">
          <div className="grid gap-3 md:grid-cols-3">
            {data.operationalChecklist.beforeProposal.length > 0 ? (
              <div className="rounded-lg border bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wider mb-2">Antes da proposta</p>
                <ul className="text-sm space-y-1.5 list-disc pl-4">
                  {data.operationalChecklist.beforeProposal.map((x, i) => (
                    <li key={i}>{typeof x === "string" ? x : x?.item || JSON.stringify(x)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {data.operationalChecklist.onDisputeDay.length > 0 ? (
              <div className="rounded-lg border bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wider mb-2">No dia da disputa</p>
                <ul className="text-sm space-y-1.5 list-disc pl-4">
                  {data.operationalChecklist.onDisputeDay.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
            ) : null}
            {data.operationalChecklist.ifWin.length > 0 ? (
              <div className="rounded-lg border bg-emerald-50/40 dark:bg-emerald-900/20 p-3">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider mb-2">Se vencer</p>
                <ul className="text-sm space-y-1.5 list-disc pl-4">
                  {data.operationalChecklist.ifWin.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {/* Timeline de ações */}
      {data.actionTimeline?.length ? (
        <SectionCard title="Timeline de ações" icon={Timer} accent="text-blue-500">
          <div className="space-y-2">
            {data.actionTimeline.map((a, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className={cn(
                  "w-7 h-7 rounded-full flex items-center justify-center text-xs shrink-0",
                  a.status === "CONCLUIDO" ? "bg-emerald-500 text-white" :
                  a.status === "EM_ANDAMENTO" ? "bg-amber-500 text-white" :
                  a.status === "ATRASADO" ? "bg-red-500 text-white" : "bg-neutral-100 text-neutral-500"
                )}>
                  {a.status === "CONCLUIDO" ? "✓" : i + 1}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium">{a.label}</p>
                  {a.date && <p className="text-xs text-neutral-500">{a.date}</p>}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Datas (tab resumido removido — já inline no topo) */}

      {/* Links */}
      <div className="flex flex-wrap gap-2 pt-2 border-t">
        {data.linkEdital ? (
          <Button variant="outline" size="sm" asChild>
            <a href={data.linkEdital} target="_blank" rel="noopener noreferrer">
              <FileText className="w-4 h-4 mr-2" /> Baixar Edital
            </a>
          </Button>
        ) : null}
        {data.linkPortal ? (
          <Button variant="outline" size="sm" asChild>
            <a href={data.linkPortal} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-4 h-4 mr-2" /> Ver no Portal
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export default UnifiedAnalysisReport;