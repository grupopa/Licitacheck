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
  Printer,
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
      bgClass: "bg-emerald-50",
      borderClass: "border-emerald-200/80 shadow-emerald-100/50",
      badgeClass: "bg-emerald-600 text-white",
      icon: CheckCircle2,
      description: "Recomendamos participar desta licitação",
      accentColor: "emerald",
    },
    COM_ATENCAO: {
      label: "PARTICIPAR COM ATENÇÃO",
      bgClass: "bg-amber-50",
      borderClass: "border-amber-200/80 shadow-amber-100/50",
      badgeClass: "bg-amber-600 text-white",
      icon: AlertTriangle,
      description: "Participe, mas com cuidado nestes pontos",
      accentColor: "amber",
    },
    NAO_PARTICIPAR: {
      label: "NÃO PARTICIPAR",
      bgClass: "bg-rose-50",
      borderClass: "border-red-200/80 shadow-red-100/50",
      badgeClass: "bg-rose-600 text-white",
      icon: XCircle,
      description: "Não recomendamos participar",
      accentColor: "red",
    },
    ANALISE_INSUFICIENTE: {
      label: "ANALISAR",
      bgClass: "bg-muted",
      borderClass: "border-border/80 shadow-slate-100/50",
      badgeClass: "bg-slate-600 text-white",
      icon: FileText,
      description: "Análise em andamento ou dados insuficientes",
      accentColor: "slate",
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
  accentBorder,
}: {
  title: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  accent?: string;
  accentBorder?: string;
}) {
  return (
    <Card className={cn("overflow-hidden shadow-sm hover:shadow-md transition-shadow", accentBorder && `border-l-4 ${accentBorder}`)}>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2.5">
          <div className={cn("p-1.5 rounded-lg", accent ? `bg-${accent}/10` : "bg-muted")}>
            <Icon className={cn("w-4 h-4", accent || "text-muted-foreground")} />
          </div>
          {title}
        </CardTitle>
        {description ? <CardDescription className="ml-9">{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="ml-0">{children}</CardContent>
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
    <div className={cn("space-y-6", className)}>

      {/* Print button */}
      <div className="flex justify-end print:hidden">
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.print()}
          className="gap-2 text-muted-foreground hover:text-foreground"
        >
          <Printer className="w-4 h-4" />
          Imprimir / Salvar PDF
        </Button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          HERO DE DECISÃO — gradiente + sombra + badge destacado
      ═══════════════════════════════════════════════════════════════════ */}
      <div className={cn(
        "relative overflow-hidden rounded-2xl border p-6 md:p-8 shadow-lg",
        config.bgClass,
        config.borderClass
      )}>
        <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(circle_at_30%_20%,currentColor_0%,transparent_50%)]" />

        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className={cn("p-4 rounded-2xl shadow-lg", config.badgeClass)}>
              <config.icon className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">{config.label}</h2>
              <p className="text-sm text-muted-foreground mt-1.5 max-w-2xl">{config.description}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 md:flex md:items-center md:gap-8">
            {/* Score gauge visual */}
            <div className="text-center">
              <div className="relative inline-flex items-center justify-center">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
                  <circle cx="36" cy="36" r="30" fill="none" stroke="currentColor" strokeWidth="6" className="text-foreground" />
                  <circle cx="36" cy="36" r="30" fill="none" stroke="currentColor" strokeWidth="6"
                    className={scoreColor}
                    strokeDasharray={`${(data.score / 10) * 188.5} 188.5`}
                    strokeLinecap="round"
                  />
                </svg>
                <span className={cn("absolute text-xl font-bold tabular-nums", scoreColor)}>
                  {data.score.toFixed(1)}
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-1 font-semibold">Score</p>
            </div>

            {data.confidence != null && (
              <div className="text-center">
                <div className="text-3xl font-bold tabular-nums">{Math.round(data.confidence)}%</div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-1 font-semibold">Confiança</p>
              </div>
            )}

            {data.diasRestantes !== undefined && (
              <div className="text-center">
                <div className={cn("text-3xl font-bold tabular-nums", urgente && "text-red-600 animate-pulse")}>
                  {diasRestantes > 0 ? `${diasRestantes}d` : `${data.horasRestantes ?? 0}h`}
                </div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-1 font-semibold">Restam</p>
              </div>
            )}
          </div>
        </div>

        {data.decisionSummary ? (
          <p className="relative mt-5 text-sm text-muted-foreground leading-relaxed max-w-4xl">{data.decisionSummary}</p>
        ) : null}

        {data.fraseFinal ? (
          <div className="relative mt-4 p-4 rounded-xl bg-background/70 backdrop-blur-sm border border-border/60 shadow-sm">
            <p className="text-sm font-medium leading-relaxed text-foreground">{data.fraseFinal}</p>
          </div>
        ) : null}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          SNAPSHOT — info cards com cores e ícones preenchidos
      ═══════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border bg-background p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-blue-50">
              <Shield className="w-3.5 h-3.5 text-blue-500" />
            </div>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Órgão</p>
          </div>
          <p className="text-sm font-semibold text-foreground truncate">{data.agency}</p>
        </div>
        <div className="rounded-xl border bg-background p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-lg bg-purple-50">
              <Scale className="w-3.5 h-3.5 text-purple-500" />
            </div>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Modalidade</p>
          </div>
          <p className="text-sm font-semibold text-foreground truncate">{data.modality}</p>
        </div>
        {data.valorEstimado ? (
          <div className="rounded-xl border bg-emerald-50 p-4 shadow-sm border-emerald-100">
            <div className="flex items-center gap-2 mb-2">
              <div className="p-1.5 rounded-lg bg-emerald-100">
                <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Valor estimado</p>
            </div>
            <p className="text-sm font-bold text-emerald-700">{data.valorEstimado}</p>
          </div>
        ) : null}
        {data.criterio ? (
          <div className="rounded-xl border bg-background p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <div className="p-1.5 rounded-lg bg-indigo-50">
                <Target className="w-3.5 h-3.5 text-indigo-500" />
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Critério</p>
            </div>
            <p className="text-sm font-semibold text-foreground truncate">{data.criterio}</p>
          </div>
        ) : null}
        {data.dataAberturaProposta ? (
          <div className="rounded-xl border bg-background p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <div className="p-1.5 rounded-lg bg-sky-50">
                <Calendar className="w-3.5 h-3.5 text-sky-500" />
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Abertura</p>
            </div>
            <p className="text-sm font-semibold text-foreground">{safeFormatDate(data.dataAberturaProposta)}</p>
          </div>
        ) : null}
        {data.dataEncerramentoProposta ? (
          <div className={cn(
            "rounded-xl border p-4 shadow-sm",
            urgente ? "bg-red-50 border-red-200" : "bg-background"
          )}>
            <div className="flex items-center gap-2 mb-2">
              <div className={cn("p-1.5 rounded-lg", urgente ? "bg-red-100" : "bg-orange-50")}>
                <CalendarClock className={cn("w-3.5 h-3.5", urgente ? "text-red-500" : "text-orange-500")} />
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Encerramento</p>
            </div>
            <p className={cn("text-sm font-bold", urgente ? "text-red-600" : "text-foreground")}>{safeFormatDate(data.dataEncerramentoProposta)}</p>
          </div>
        ) : null}
        {data.dataSessao ? (
          <div className="rounded-xl border bg-background p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <div className="p-1.5 rounded-lg bg-violet-50">
                <Clock className="w-3.5 h-3.5 text-violet-500" />
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Sessão</p>
            </div>
            <p className="text-sm font-semibold text-foreground">{safeFormatDate(data.dataSessao)}</p>
          </div>
        ) : null}
        {data.editalClassification ? (
          <div className="rounded-xl border bg-background p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <div className="p-1.5 rounded-lg bg-teal-50">
                <FileText className="w-3.5 h-3.5 text-teal-500" />
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">Classificação</p>
            </div>
            <p className="text-sm font-semibold text-foreground truncate">{data.editalClassification.category}</p>
          </div>
        ) : null}
      </div>

      {/* Condição mínima + próximo passo */}
      {(data.condicaoMinima || data.proximoPasso) && (
        <div className="grid gap-4 md:grid-cols-2">
          {data.condicaoMinima ? (
            <div className="rounded-xl border-l-4 border-l-amber-400 border border-amber-100 bg-amber-50 p-5 shadow-sm">
              <p className="text-xs text-amber-700 uppercase tracking-widest font-bold flex items-center gap-2">
                <div className="p-1 rounded-md bg-amber-100">
                  <Target className="w-3.5 h-3.5 text-amber-600" />
                </div>
                Condição mínima para participar
              </p>
              <p className="text-sm mt-3 leading-relaxed text-foreground">{data.condicaoMinima}</p>
            </div>
          ) : null}
          {data.proximoPasso ? (
            <div className="rounded-xl border-l-4 border-l-blue-400 border border-blue-100 bg-blue-50 p-5 shadow-sm">
              <p className="text-xs text-blue-700 uppercase tracking-widest font-bold flex items-center gap-2">
                <div className="p-1 rounded-md bg-blue-100">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                </div>
                Próximo passo recomendado
              </p>
              <p className="text-sm mt-3 leading-relaxed text-foreground">{data.proximoPasso}</p>
            </div>
          ) : null}
        </div>
      )}

      {/* Resumo executivo */}
      {data.executiveSummary ? (
        <SectionCard title="Resumo executivo" icon={Lightbulb} accent="text-amber-500" accentBorder="border-l-amber-400">
          <p className="text-sm leading-relaxed text-foreground">{data.executiveSummary}</p>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          DECISÃO — pontos positivos / atenção (redesenhados)
      ═══════════════════════════════════════════════════════════════════ */}
      <div className="grid gap-4 md:grid-cols-2">
        <SectionCard title="Pontos positivos" icon={CheckCircle2} accent="text-emerald-500" accentBorder="border-l-emerald-400">
          <div className="space-y-2.5">
            {data.topPositiveFactors?.length ? (
              data.topPositiveFactors.map((f, i) => (
                <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-sm">
                  <div className="p-1 rounded-full bg-emerald-100 mt-0.5 shrink-0">
                    <Check className="w-3 h-3 text-emerald-600" />
                  </div>
                  <span className="text-foreground">{f.text}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground italic">Nenhum fator positivo identificado.</p>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Pontos de atenção" icon={AlertTriangle} accent="text-amber-500" accentBorder="border-l-amber-400">
          <div className="space-y-2.5">
            {data.topRiskFactors?.length ? (
              data.topRiskFactors.map((f, i) => (
                <div key={i} className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border text-sm",
                  f.severity === "Alto" || f.severity === "Crítico"
                    ? "bg-red-50 border-red-100"
                    : "bg-amber-50 border-amber-100"
                )}>
                  <div className={cn("p-1 rounded-full mt-0.5 shrink-0", f.severity === "Alto" || f.severity === "Crítico" ? "bg-red-100" : "bg-amber-100")}>
                    <AlertTriangle className={cn("w-3 h-3", f.severity === "Alto" || f.severity === "Crítico" ? "text-red-600" : "text-amber-600")} />
                  </div>
                  <div>
                    <p className="text-foreground">{f.text}</p>
                    <Badge variant={severityToBadge(f.severity)} className="mt-1.5 text-[10px] font-semibold">{f.severity}</Badge>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground italic">Nenhum fator de risco identificado.</p>
            )}
          </div>
        </SectionCard>
      </div>

      {/* Matriz de riscos (rica) */}
      {hasRiskMatrix ? (
        <SectionCard title="Matriz de riscos" description="Riscos identificados no edital com plano de mitigação" icon={ShieldAlert} accent="text-red-500" accentBorder="border-l-red-400">
          <div className="space-y-3">
            {data.riskMatrix!.map((m, i) => (
              <div key={i} className="rounded-xl border bg-background p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <p className="text-sm font-semibold text-foreground">{m.risk}</p>
                  <Badge variant={severityToBadge(m.level)} className="text-[10px] font-semibold">{m.level}</Badge>
                </div>
                <div className="grid gap-3 text-xs md:grid-cols-3">
                  <div className="p-2.5 rounded-lg bg-red-50/60 border border-red-100">
                    <span className="font-bold text-red-700 block mb-0.5">Causa</span>
                    <span className="text-muted-foreground">{m.cause}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-100">
                    <span className="font-bold text-amber-700 block mb-0.5">Consequência</span>
                    <span className="text-muted-foreground">{m.consequence}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-100">
                    <span className="font-bold text-emerald-700 block mb-0.5">Como reduzir</span>
                    <span className="text-muted-foreground">{m.reduceAction}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Alertas/armadilhas */}
      {data.alerts?.length ? (
        <SectionCard title="Alertas e armadilhas" icon={Zap} accent="text-amber-500" accentBorder="border-l-amber-400">
          <div className="space-y-2.5">
            {data.alerts.map((alert, i) => (
              <div key={i} className={cn(
                "p-4 rounded-xl border shadow-sm",
                alert.severity === "Crítico" || alert.severity === "Alto"
                  ? "bg-red-50 border-red-100"
                  : "bg-amber-50 border-amber-100"
              )}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-sm text-foreground">{alert.title}</p>
                  <Badge variant={severityToBadge(alert.severity)} className="text-[10px] font-semibold">{alert.severity}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{alert.description}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Inconsistências do edital */}
      {hasInconsistencies ? (
        <SectionCard title="Inconsistências do edital" description="Problemas que podem gerar perguntas ao pregoeiro" icon={AlertTriangle} accent="text-amber-500" accentBorder="border-l-orange-400">
          <div className="space-y-3">
            {data.editalInconsistencies!.map((inc, i) => (
              <div key={i} className="rounded-xl border bg-background p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <p className="text-sm font-semibold text-foreground">{inc.problem}</p>
                  <Badge variant={severityToBadge(inc.level)} className="text-[10px] font-semibold">{inc.level}</Badge>
                </div>
                <div className="space-y-1.5 text-xs">
                  <p className="text-muted-foreground"><span className="font-bold text-foreground">Onde:</span> {inc.where}</p>
                  <p className="text-muted-foreground"><span className="font-bold text-foreground">Risco prático:</span> {inc.practicalRisk}</p>
                </div>
                {inc.recommendedAction ? (
                  <div className="mt-3 p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-100">
                    <p className="text-xs text-emerald-700"><span className="font-bold">Ação recomendada:</span> {inc.recommendedAction}</p>
                  </div>
                ) : null}
                {inc.pregoeiroQuestion ? (
                  <div className="mt-2 p-2.5 rounded-lg bg-blue-50/60 border border-blue-100">
                    <p className="text-xs text-blue-700"><span className="font-bold">Pergunta sugerida:</span> {inc.pregoeiroQuestion}</p>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Cenários financeiros */}
      {data.financialScenarios?.length ? (
        <SectionCard title="Simulação de cenários" description="Cenários financeiros projetados pela IA" icon={TrendingUp} accent="text-emerald-500" accentBorder="border-l-emerald-400">
          <div className="grid gap-3 md:grid-cols-3">
            {data.financialScenarios.map((s, i) => (
              <div key={i} className={cn(
                "rounded-xl border p-4 shadow-sm transition-shadow hover:shadow-md",
                s.risk === "ALTO" ? "border-red-200 bg-red-50" :
                s.risk === "MÉDIO" ? "border-amber-200 bg-amber-50" :
                "border-emerald-200 bg-emerald-50"
              )}>
                <Badge variant={severityToBadge(s.risk === "ALTO" ? "Alto" : s.risk === "MÉDIO" ? "Médio" : "Baixo")} className="text-[10px] font-semibold mb-2.5">{s.risk}</Badge>
                <p className="text-sm font-semibold text-foreground">{s.name}</p>
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{s.description}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          ANÁLISE ITEM-A-ITEM
      ═══════════════════════════════════════════════════════════════════ */}
      {hasItemAnalysis ? (
        <SectionCard title="Análise item a item" description="Recomendações comerciais e técnicas por item" icon={ListOrdered} accent="text-blue-500" accentBorder="border-l-blue-400">
          <div className="space-y-3">
            {data.itemAnalysis!.map((it, i) => (
              <div key={i} className="rounded-xl border bg-background p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <p className="text-sm font-bold text-foreground">Item {it.item || i + 1}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline" className="text-[10px] font-semibold">{it.recommendation}</Badge>
                    {it.commercialRisk ? (
                      <Badge variant={severityToBadge(it.commercialRisk)} className="text-[10px] font-semibold">Risco: {it.commercialRisk}</Badge>
                    ) : null}
                    {it.technicalDifficulty ? (
                      <Badge variant="secondary" className="text-[10px] font-semibold">Dif: {it.technicalDifficulty}</Badge>
                    ) : null}
                    {it.estimatedValue ? (
                      <Badge variant="default" className="text-[10px] font-semibold">{it.estimatedValue}</Badge>
                    ) : null}
                  </div>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">{it.description}</p>
                {it.practicalNote ? (
                  <div className="text-xs mt-3 p-3 rounded-lg bg-muted border border-border">
                    <span className="font-bold text-foreground">Observação:</span>{" "}
                    <span className="text-muted-foreground">{it.practicalNote}</span>
                  </div>
                ) : null}
                {it.mandatorySpecs?.length ? (
                  <div className="mt-3">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-1.5">Especificações obrigatórias</p>
                    <ul className="text-xs space-y-1 list-disc pl-4 text-muted-foreground">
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
        <SectionCard title="Checklist documental" description="Documentos exigidos com prazos, custo e status" icon={ListChecks} accent="text-blue-500" accentBorder="border-l-blue-400">
          <div className="space-y-2.5">
            {data.documentChecklist!.map((c, i) => {
              const statusCfg: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; bgClass: string }> = {
                obter_urgente: { label: "Obter urgente", variant: "destructive", bgClass: "bg-red-50 border-red-100" },
                obrigatorio: { label: "Obrigatório", variant: "default", bgClass: "bg-background" },
                recomendado: { label: "Recomendado", variant: "secondary", bgClass: "bg-background" },
                opcional: { label: "Opcional", variant: "outline", bgClass: "bg-background" },
              };
              const cfg = statusCfg[c.suggestedStatus] || { label: c.suggestedStatus, variant: "outline" as const, bgClass: "bg-background" };
              return (
                <div key={i} className={cn("rounded-xl border p-4 shadow-sm hover:shadow-md transition-shadow", cfg.bgClass)}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-foreground">{c.document}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5 uppercase tracking-widest font-semibold">{c.category}</p>
                    </div>
                    <Badge variant={cfg.variant} className="text-[10px] font-semibold">{cfg.label}</Badge>
                  </div>
                  {c.practicalTip ? (
                    <div className="text-xs mt-3 p-2.5 rounded-lg bg-muted border border-border">
                      <span className="font-bold text-foreground">Dica:</span>{" "}
                      <span className="text-muted-foreground">{c.practicalTip}</span>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-3 gap-3 mt-3 text-xs">
                    {c.maxDeadline ? (
                      <div className="p-2 rounded-lg bg-muted border border-border">
                        <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Prazo</span>
                        <span className="font-semibold text-foreground">{c.maxDeadline}</span>
                      </div>
                    ) : null}
                    {c.estimatedCost ? (
                      <div className="p-2 rounded-lg bg-muted border border-border">
                        <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Custo</span>
                        <span className="font-semibold text-foreground">{c.estimatedCost}</span>
                      </div>
                    ) : null}
                    {c.estimatedTimeToObtain ? (
                      <div className="p-2 rounded-lg bg-muted border border-border">
                        <span className="text-muted-foreground block text-[10px] uppercase tracking-wider font-semibold">Tempo</span>
                        <span className="font-semibold text-foreground">{c.estimatedTimeToObtain}</span>
                      </div>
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
        <SectionCard title="Requisitos críticos" description="Verifique antes de participar" icon={ShieldAlert} accent="text-red-500" accentBorder="border-l-red-400">
          <div className="grid gap-2.5 md:grid-cols-2">
            {data.criticalRequirements.map((req, i) => (
              <div key={i} className={cn(
                "flex items-center gap-3 p-3.5 rounded-xl border text-sm shadow-sm",
                req.status === "OK" ? "bg-emerald-50 border-emerald-100" :
                req.status === "BLOQUEANTE" ? "bg-red-50 border-red-100" :
                "bg-amber-50 border-amber-100"
              )}>
                <div className={cn("p-1.5 rounded-full shrink-0",
                  req.status === "OK" ? "bg-emerald-100" :
                  req.status === "BLOQUEANTE" ? "bg-red-100" : "bg-amber-100"
                )}>
                  {req.status === "OK" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> :
                   req.status === "BLOQUEANTE" ? <XCircle className="w-3.5 h-3.5 text-red-600" /> :
                   <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                </div>
                <span className="flex-1 text-foreground">{req.item}</span>
                <Badge variant={req.status === "OK" ? "default" : req.status === "BLOQUEANTE" ? "destructive" : "outline"} className="text-[10px] font-semibold">{req.status}</Badge>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          PERGUNTAS AO PREGOEIRO
      ═══════════════════════════════════════════════════════════════════ */}
      {hasPregoeiroQ ? (
        <SectionCard title="Perguntas ao pregoeiro" description="Sugestões de perguntas formais antes do certame" icon={MessageCircleQuestion} accent="text-blue-500" accentBorder="border-l-indigo-400">
          <div className="space-y-3">
            {data.pregoeiroQuestions!.map((p, i) => (
              <div key={i} className="rounded-xl border bg-background p-4 shadow-sm hover:shadow-md transition-shadow">
                <p className="text-sm font-bold text-foreground mb-2">{p.subject}</p>
                <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-100 mt-2">
                  <p className="text-sm italic text-indigo-900 leading-relaxed">&quot;{p.question}&quot;</p>
                </div>
                <div className="grid gap-2 mt-3 text-xs">
                  <p className="text-muted-foreground"><span className="font-bold text-foreground">Motivo:</span> {p.reason}</p>
                  <p className="text-muted-foreground"><span className="font-bold text-foreground">Impacto:</span> {p.impact}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-3 h-7 text-xs text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50"
                  onClick={() => copyToClipboard(p.question)}
                >
                  <Copy className="w-3 h-3 mr-1.5" /> Copiar pergunta
                </Button>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Minuta pedido de esclarecimento */}
      {hasClarification ? (
        <SectionCard title="Minuta de pedido de esclarecimento" description="Texto pronto para envio ao pregoeiro" icon={FileText} accent="text-blue-500" accentBorder="border-l-blue-400">
          <div className="rounded-xl border border-border bg-muted p-5 text-sm leading-relaxed whitespace-pre-wrap text-foreground shadow-inner">
            {data.clarificationDraft}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-4 gap-2"
            onClick={() => copyToClipboard(data.clarificationDraft!)}
          >
            <Copy className="w-4 h-4" /> Copiar minuta completa
          </Button>
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          ESTRATÉGIA DE DISPUTA
      ═══════════════════════════════════════════════════════════════════ */}
      {hasDisputeStrategy && data.disputeStrategy ? (
        <SectionCard title="Estratégia de disputa" description="O que priorizar e evitar no certame" icon={Target} accent="text-indigo-500" accentBorder="border-l-indigo-400">
          {data.disputeStrategy.generalRecommendation ? (
            <p className="text-sm mb-4 text-foreground leading-relaxed">{data.disputeStrategy.generalRecommendation}</p>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2">
            {data.disputeStrategy.itemsToPrioritize.length > 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
                <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-widest mb-3 flex items-center gap-2">
                  <div className="p-1 rounded bg-emerald-100"><Check className="w-3 h-3 text-emerald-600" /></div>
                  Priorizar
                </p>
                <ul className="text-sm space-y-2 list-none">
                  {data.disputeStrategy.itemsToPrioritize.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-foreground">
                      <span className="text-emerald-500 mt-0.5">•</span>{x}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {data.disputeStrategy.itemsToAvoid.length > 0 ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm">
                <p className="text-[10px] font-bold text-red-700 uppercase tracking-widest mb-3 flex items-center gap-2">
                  <div className="p-1 rounded bg-red-100"><XCircle className="w-3 h-3 text-red-600" /></div>
                  Evitar
                </p>
                <ul className="text-sm space-y-2 list-none">
                  {data.disputeStrategy.itemsToAvoid.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-foreground">
                      <span className="text-red-500 mt-0.5">•</span>{x}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          {(data.disputeStrategy.agressiveScenario || data.disputeStrategy.conservativeScenario) ? (
            <div className="grid gap-3 md:grid-cols-2 mt-4">
              {data.disputeStrategy.agressiveScenario ? (
                <div className="rounded-xl border border-orange-100 bg-orange-50 p-3.5 text-xs">
                  <span className="font-bold text-orange-700">Cenário agressivo:</span>{" "}
                  <span className="text-muted-foreground">{data.disputeStrategy.agressiveScenario}</span>
                </div>
              ) : null}
              {data.disputeStrategy.conservativeScenario ? (
                <div className="rounded-xl border border-sky-100 bg-sky-50 p-3.5 text-xs">
                  <span className="font-bold text-sky-700">Cenário conservador:</span>{" "}
                  <span className="text-muted-foreground">{data.disputeStrategy.conservativeScenario}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </SectionCard>
      ) : null}

      {/* Estratégia de preços */}
      {data.priceStrategy && (data.priceStrategy.guideline || data.priceStrategy.conclusion) ? (
        <SectionCard title="Estratégia de preços" description="Diretriz e plano de pesquisa recomendado" icon={DollarSign} accent="text-emerald-500" accentBorder="border-l-emerald-400">
          {data.priceStrategy.guideline ? (
            <div className="text-sm mb-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-100">
              <span className="font-bold text-emerald-700">Diretriz:</span>{" "}
              <span className="text-foreground">{data.priceStrategy.guideline}</span>
            </div>
          ) : null}
          {data.priceStrategy.conclusion ? (
            <p className="text-sm text-foreground"><span className="font-bold text-foreground">Conclusão:</span> {data.priceStrategy.conclusion}</p>
          ) : null}
        </SectionCard>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════
          CHECKLIST OPERACIONAL
      ═══════════════════════════════════════════════════════════════════ */}
      {hasOperationalChecklist && data.operationalChecklist ? (
        <SectionCard title="Checklist operacional" description="Ações por fase do certame" icon={ListChecks} accent="text-indigo-500" accentBorder="border-l-indigo-400">
          <div className="grid gap-4 md:grid-cols-3">
            {data.operationalChecklist.beforeProposal.length > 0 ? (
              <div className="rounded-xl border bg-background p-4 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest mb-3 text-muted-foreground flex items-center gap-2">
                  <div className="p-1 rounded bg-muted"><Clock className="w-3 h-3 text-muted-foreground" /></div>
                  Antes da proposta
                </p>
                <ul className="text-sm space-y-2 list-none">
                  {data.operationalChecklist.beforeProposal.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-foreground">
                      <span className="text-muted-foreground mt-0.5">•</span>
                      {typeof x === "string" ? x : x?.item || JSON.stringify(x)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {data.operationalChecklist.onDisputeDay.length > 0 ? (
              <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest mb-3 text-amber-700 flex items-center gap-2">
                  <div className="p-1 rounded bg-amber-100"><Zap className="w-3 h-3 text-amber-600" /></div>
                  No dia da disputa
                </p>
                <ul className="text-sm space-y-2 list-none">
                  {data.operationalChecklist.onDisputeDay.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-foreground">
                      <span className="text-amber-400 mt-0.5">•</span>{x}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {data.operationalChecklist.ifWin.length > 0 ? (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-widest mb-3 text-emerald-700 flex items-center gap-2">
                  <div className="p-1 rounded bg-emerald-100"><CheckCircle2 className="w-3 h-3 text-emerald-600" /></div>
                  Se vencer
                </p>
                <ul className="text-sm space-y-2 list-none">
                  {data.operationalChecklist.ifWin.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-foreground">
                      <span className="text-emerald-400 mt-0.5">•</span>{x}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {/* Timeline de ações */}
      {data.actionTimeline?.length ? (
        <SectionCard title="Timeline de ações" icon={Timer} accent="text-blue-500" accentBorder="border-l-blue-400">
          <div className="space-y-1">
            {data.actionTimeline.map((a, i) => (
              <div key={i} className="flex items-center gap-4 p-2.5 rounded-xl hover:bg-muted/80 transition-colors">
                <div className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 shadow-sm",
                  a.status === "CONCLUIDO" ? "bg-emerald-500 text-white" :
                  a.status === "EM_ANDAMENTO" ? "bg-amber-500 text-white" :
                  a.status === "ATRASADO" ? "bg-red-500 text-white" : "bg-muted text-muted-foreground border border-border"
                )}>
                  {a.status === "CONCLUIDO" ? "✓" : i + 1}
                </div>
                {i < (data.actionTimeline?.length ?? 0) - 1 && (
                  <div className="absolute ml-4 mt-10 w-px h-4 bg-muted" />
                )}
                <div className="flex-1">
                  <p className="text-sm font-semibold text-foreground">{a.label}</p>
                  {a.date && <p className="text-xs text-muted-foreground mt-0.5">{a.date}</p>}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Links */}
      <div className="flex flex-wrap gap-3 pt-4 border-t border-border">
        {data.linkEdital ? (
          <Button variant="outline" size="sm" className="gap-2 shadow-sm hover:shadow-md transition-shadow rounded-xl" asChild>
            <a href={data.linkEdital} target="_blank" rel="noopener noreferrer">
              <FileText className="w-4 h-4" /> Baixar Edital
            </a>
          </Button>
        ) : null}
        {data.linkPortal ? (
          <Button variant="outline" size="sm" className="gap-2 shadow-sm hover:shadow-md transition-shadow rounded-xl" asChild>
            <a href={data.linkPortal} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-4 h-4" /> Ver no Portal
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export default UnifiedAnalysisReport;