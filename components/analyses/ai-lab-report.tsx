"use client";

import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  Lightbulb,
  Plus,
  Send,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AiLabReportData {
  title: string;
  subtitle: string;
  decision: {
    label: string;
    summary: string;
    confidence: number;
    category: string;
  };
  quickSummary: Array<{ text: string; type: "positive" | "warning" | "negative" }>;
  nextAction: string;
  topOpportunity: string;
  topRisk: string;
  timeSavings: {
    manual: string;
    withLicitacheck: string;
    savingsPercent: number;
  };
  executiveScores: Array<{
    label: string;
    score: number;
    description: string;
    icon?: string;
  }>;
  favorableFactors: Array<{ text: string; category: string }>;
  riskFactors: Array<{ text: string; severity: "Crítico" | "Alto" | "Médio" }>;
  advisoryOpinion: string;
  eliminationFactors: Array<{
    title: string;
    severity: "Crítico" | "Alto" | "Médio";
    description: string;
  }>;
  qualificationAudit: Array<{
    item: string;
    status: "Atendido" | "Atenção" | "Pendente";
  }>;
  riskExposure: Array<{
    label: string;
    score: number;
    description: string;
  }>;
  executiveSummary: string;
  financialPanel: {
    estimatedValue: string;
    criterion: string;
    proposalValidity: string;
    status: string;
    recommendation: string;
    scenarios: Array<{
      name: string;
      description: string;
      risk: "BAIXO" | "MÉDIO" | "ALTO";
    }>;
  };
  timeline: Array<{
    label: string;
    value: string;
    active?: boolean;
  }>;
  alerts: Array<{
    severity: "Crítico" | "Alto" | "Médio";
    title: string;
    description: string;
    recommendation: string;
  }>;
  competitiveIntelligence: Array<{
    text: string;
    type: "positive" | "warning" | "neutral";
  }>;
  actionPlan: string[];
  detailedSections: Array<{
    title: string;
    content: string;
    items?: string[];
  }>;
}

interface AiLabReportProps {
  data: AiLabReportData;
  professionalReport?: Record<string, unknown>;
  onSendMessage?: (message: string) => void;
  quickActions?: Array<{ label: string; message: string }>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function confidenceColor(score: number): string {
  if (score >= 70) return "emerald";
  if (score >= 40) return "amber";
  return "red";
}

function severityColor(severity: string): string {
  if (severity === "Crítico" || severity === "ALTO") return "red";
  if (severity === "Alto" || severity === "MÉDIO") return "amber";
  return "emerald";
}

function decisionBorderColor(decision: string): string {
  if (decision.includes("NÃO") || decision.includes("NAO")) return "border-l-red-500";
  if (decision.includes("COM RESSALVAS") || decision.includes("ATENÇÃO") || decision.includes("ATENCAO")) return "border-l-amber-500";
  return "border-l-emerald-500";
}

function decisionBadgeClasses(decision: string): string {
  if (decision.includes("NÃO") || decision.includes("NAO")) {
    return "border border-red-500/40 bg-red-50 text-destructive shadow-lg shadow-red-500/20";
  }
  if (decision.includes("COM RESSALVAS") || decision.includes("ATENÇÃO") || decision.includes("ATENCAO")) {
    return "border border-amber-200 bg-amber-50 text-warning shadow-lg shadow-amber-500/20";
  }
  return "border border-emerald-200 bg-emerald-50 text-success shadow-lg shadow-emerald-500/20";
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ScoreBar({ score, color = "emerald" as "emerald" | "amber" | "red" }: { score: number; color?: "emerald" | "amber" | "red" }) {
  const bgClasses = {
    emerald: "bg-emerald-500",
    amber: "bg-amber-500",
    red: "bg-red-500",
  };
  return (
    <div className="w-full rounded-full overflow-hidden bg-card" style={{ height: 5 }}>
      <div
        className={`h-full rounded-full ${bgClasses[color]}`}
        style={{ width: `${score}%` }}
      />
    </div>
  );
}

function ScoreCircle({ score, size = 64 }: { score: number; size?: number }) {
  const color = confidenceColor(score);
  const circumference = 2 * Math.PI * 28;
  const offset = circumference - (score / 100) * circumference;
  const colorClass = color === "emerald" ? "text-emerald-500" : color === "amber" ? "text-amber-500" : "text-red-500";

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg className="w-full h-full -rotate-90" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" strokeWidth="5" className="text-foreground" />
        <circle
          cx="32"
          cy="32"
          r="28"
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={colorClass}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-sm font-bold text-foreground">{score}%</span>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: "Atendido" | "Atenção" | "Pendente" }) {
  const colors = {
    Atendido: "text-success bg-emerald-50 border-emerald-200",
    Atenção: "text-warning bg-amber-50 border-amber-200",
    Pendente: "text-muted-foreground bg-muted/10 border-border",
  };
  const icons = {
    Atendido: <CheckCircle2 className="w-3 h-3" />,
    Atenção: <AlertTriangle className="w-3 h-3" />,
    Pendente: <Clock className="w-3 h-3" />,
  };

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${colors[status]}`}>
      {icons[status]}
      {status}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  const color = severityColor(severity);
  const classes: Record<string, string> = {
    red: "text-destructive bg-red-50 border-red-200",
    amber: "text-warning bg-amber-50 border-amber-200",
    emerald: "text-success bg-emerald-50 border-emerald-200",
  };
  return (
    <span className={`inline-flex items-center rounded-full border text-xs font-medium px-2 py-0.5 ${classes[color] || classes.amber}`}>
      {severity}
    </span>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function humanizeKey(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function renderReportValue(value: unknown, depth = 0): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">Não informado</span>;
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return <span className="whitespace-pre-wrap break-words">{String(value)}</span>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted-foreground">Não informado</span>;

    return (
      <div className="space-y-2">
        {value.map((item, index) => (
          <div key={index} className="rounded-lg border border-border bg-background/50 p-3">
            {isRecord(item) ? (
              <div className="space-y-2">
                {Object.entries(item).map(([key, entry]) => (
                  <div key={key} className={depth > 1 ? "space-y-1" : "grid gap-1 sm:grid-cols-[150px_1fr]"}>
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{humanizeKey(key)}</span>
                    <div className="text-sm leading-6 text-foreground">{renderReportValue(entry, depth + 1)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm leading-6 text-foreground">{renderReportValue(item, depth + 1)}</div>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (isRecord(value)) {
    return (
      <div className="space-y-2">
        {Object.entries(value).map(([key, entry]) => (
          <div key={key} className={depth > 1 ? "space-y-1" : "grid gap-1 sm:grid-cols-[160px_1fr]"}>
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{humanizeKey(key)}</span>
            <div className="text-sm leading-6 text-foreground">{renderReportValue(entry, depth + 1)}</div>
          </div>
        ))}
      </div>
    );
  }

  return <span className="break-words">{String(value)}</span>;
}

function ReportObjectSection({ title, value }: { title: string; value: unknown }) {
  if (!value) return null;

  return (
    <div className="bg-background border border-border rounded-xl p-6">
      <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-3">{title}</p>
      <div className="rounded-lg bg-background/40 border border-border p-4 text-sm text-foreground">
        {renderReportValue(value)}
      </div>
    </div>
  );
}

function QuickActionChip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
    >
      <Plus className="w-3 h-3" />
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function AiLabReport({ data, professionalReport, onSendMessage, quickActions = [] }: AiLabReportProps) {
  const [chatInput, setChatInput] = useState("");
  const [expandedSections, setExpandedSections] = useState<Set<number>>(new Set());

  const toggleSection = useCallback((index: number) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }, []);

  const handleSend = useCallback(() => {
    if (chatInput.trim() && onSendMessage) {
      onSendMessage(chatInput.trim());
      setChatInput("");
    }
  }, [chatInput, onSendMessage]);

  const d = data;
  const pr = professionalReport ?? {};

  return (
    <div className="max-w-7xl mx-auto p-8 space-y-6 bg-background text-foreground font-sans">
      {/* HEADER */}
      <div className="mb-2">
        <h1 className="text-2xl font-bold text-foreground">{d.title}</h1>
        <p className="text-muted-foreground mt-1">{d.subtitle}</p>
      </div>

      {/* BLOCO 1: DECISÃO DA IA */}
      <div className={`bg-background border border-border border-l-4 ${decisionBorderColor(d.decision.label)} rounded-xl p-6`}>
        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div className="flex-1">
            <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Decisão da IA</p>
            <div className="flex items-center gap-3">
              <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-lg font-bold ${decisionBadgeClasses(d.decision.label)}`}>
                <AlertTriangle className="w-5 h-5" />
                {d.decision.label}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-3 leading-relaxed max-w-2xl">
              {d.decision.summary}
            </p>
          </div>
          <div className="flex flex-col items-center gap-1">
            <ScoreCircle score={d.decision.confidence} />
            <span className="text-xs text-muted-foreground">Confiança</span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <div className="rounded-lg border border-emerald-500/20 p-3 bg-background/60">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-success" />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Maior Oportunidade</span>
            </div>
            <p className="text-sm text-foreground leading-relaxed">{d.topOpportunity}</p>
          </div>
          <div className="rounded-lg border border-amber-500/20 p-3 bg-background/60">
            <div className="flex items-center gap-2 mb-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-warning" />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Maior Risco</span>
            </div>
            <p className="text-sm text-foreground leading-relaxed">{d.topRisk}</p>
          </div>
          <div className="rounded-lg border border-indigo-500/20 p-3 bg-background/60">
            <div className="flex items-center gap-2 mb-1.5">
              <ArrowRight className="w-3.5 h-3.5 text-indigo-400" />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Próxima Ação</span>
            </div>
            <p className="text-sm text-foreground leading-relaxed">{d.nextAction}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground pt-3 mt-3 border-t border-border">
          <span className="font-medium text-muted-foreground">Categoria:</span>
          <span className="px-2 py-0.5 rounded-md bg-card text-muted-foreground">{d.decision.category}</span>
        </div>
      </div>

      {/* RESUMO 30 SEGUNDOS */}
      <div className="bg-background border border-border rounded-xl p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-3">Resumo de 30 Segundos</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {d.quickSummary.map((item, i) => (
            <div
              key={i}
              className={`flex items-start gap-2.5 px-3 py-2.5 rounded-lg border text-sm ${
                item.type === "positive"
                  ? "bg-emerald-500/5 border-emerald-500/15 text-foreground"
                  : item.type === "warning"
                    ? "bg-amber-500/5 border-amber-500/15 text-foreground"
                    : "bg-red-500/5 border-red-500/15 text-foreground"
              }`}
            >
              {item.type === "positive" ? (
                <CheckCircle2 className="w-4 h-4 text-success mt-0.5 flex-shrink-0" />
              ) : item.type === "warning" ? (
                <AlertTriangle className="w-4 h-4 text-warning mt-0.5 flex-shrink-0" />
              ) : (
                <X className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" />
              )}
              <span>{item.text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* PRÓXIMA AÇÃO + OPORTUNIDADE VS RISCO */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-background border border-border border-l-4 border-l-indigo-500 rounded-xl p-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full -translate-y-16 translate-x-16" />
          <div className="relative flex items-start gap-4">
            <div className="w-10 h-10 bg-indigo-500/15 border border-indigo-500/30 rounded-xl flex items-center justify-center flex-shrink-0">
              <Zap className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs uppercase tracking-[0.2em] text-indigo-400 font-semibold mb-1.5">Próxima Ação Recomendada</p>
              <p className="text-base text-foreground leading-relaxed font-medium">{d.nextAction}</p>
            </div>
          </div>
        </div>
        <div className="bg-background border border-border rounded-xl overflow-hidden">
          <div className="grid grid-cols-2 divide-x divide-border">
            <div className="p-6">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-center">
                  <TrendingUp className="w-4 h-4 text-success" />
                </div>
                <p className="text-xs uppercase tracking-[0.2em] text-success font-semibold">Maior Oportunidade</p>
              </div>
              <p className="text-base text-foreground leading-relaxed font-medium">{d.topOpportunity}</p>
            </div>
            <div className="p-6">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-red-50 border border-red-200 rounded-lg flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4 text-destructive" />
                </div>
                <p className="text-xs uppercase tracking-[0.2em] text-destructive font-semibold">Maior Risco</p>
              </div>
              <p className="text-base text-foreground leading-relaxed font-medium">{d.topRisk}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ECONOMIA DE TEMPO */}
      <div className="bg-background border border-border rounded-xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-8 h-8 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-center">
            <Clock className="w-4 h-4 text-success" />
          </div>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold">Economia de Tempo</p>
        </div>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <p className="text-xs text-muted-foreground mb-1">Leitura manual</p>
            <p className="text-lg font-bold text-muted-foreground line-through">{d.timeSavings.manual}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Com LicitaCheck</p>
            <p className="text-lg font-bold text-success">{d.timeSavings.withLicitacheck}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Economia</p>
            <div className="flex items-center justify-center gap-1">
              <svg className="w-4 h-4 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
              <p className="text-lg font-bold text-success">{d.timeSavings.savingsPercent}%</p>
            </div>
          </div>
        </div>
      </div>

      {/* SCORES EXECUTIVOS */}
      <div className="bg-background border border-border rounded-xl p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-4">Scores Executivos</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {d.executiveScores.map((score, i) => (
              <div key={i} className="flex items-center gap-3">
                {(() => {
                  const color = confidenceColor(score.score);
                  const colorClasses: Record<string, string> = {
                    emerald: "text-success bg-emerald-50",
                    amber: "text-warning bg-amber-50",
                    red: "text-destructive bg-red-50",
                  };
                  return (
                    <div className={`w-8 h-8 ${colorClasses[color] || colorClasses.emerald} rounded-lg flex items-center justify-center flex-shrink-0`}>
                      <TrendingUp className={`w-4 h-4 ${color === "emerald" ? "text-success" : color === "amber" ? "text-warning" : "text-destructive"}`} />
                    </div>
                  );
                })()}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-muted-foreground">{score.label}</span>
                    <span className={`text-xs font-bold ${confidenceColor(score.score) === "emerald" ? "text-success" : confidenceColor(score.score) === "amber" ? "text-warning" : "text-destructive"}`}>{score.score}</span>
                  </div>
                  <ScoreBar score={score.score} color={confidenceColor(score.score) as "emerald" | "amber" | "red"} />
                  <p className="text-xs text-muted-foreground mt-1">{score.description}</p>
                </div>
              </div>
          ))}
        </div>
      </div>

      {/* MOTIVOS + PARECER */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-background border border-border rounded-xl p-6">
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-4">Fundamentação da Decisão</p>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-success uppercase tracking-wider mb-2">Fatores Favoráveis</p>
              {d.favorableFactors.map((factor, i) => (
                <div key={i} className="flex items-start gap-2.5 p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/15">
                  <CheckCircle2 className="w-4 h-4 text-success mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-sm text-foreground">{factor.text}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{factor.category}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-warning uppercase tracking-wider mb-2">Fatores de Risco</p>
              {d.riskFactors.map((factor, i) => (
                <div key={i} className="flex items-start gap-2.5 p-2.5 rounded-lg bg-amber-500/5 border border-amber-500/15">
                  <AlertTriangle className="w-4 h-4 text-warning mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-sm text-foreground">{factor.text}</p>
                    <SeverityBadge severity={factor.severity} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-background border border-border border-l-4 border-l-indigo-500 rounded-xl p-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 bg-indigo-500/10 border border-indigo-500/30 rounded-xl flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-2">Parecer Consultivo da IA</h3>
              <blockquote className="text-sm text-muted-foreground leading-relaxed italic border-l-2 border-indigo-500/30 pl-3">
                {d.advisoryOpinion}
              </blockquote>
            </div>
          </div>
        </div>
      </div>

      {/* FATORES ELIMINATÓRIOS */}
      <div className="bg-background border border-border border-l-4 border-l-red-500 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
          <X className="w-4 h-4 text-destructive" />
          Fatores Eliminatórios
        </h3>
        <div className="space-y-3">
          {d.eliminationFactors.map((factor, i) => (
            <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-red-500/5 border border-red-500/15">
              <svg className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-medium text-foreground">{factor.title}</p>
                  <SeverityBadge severity={factor.severity} />
                </div>
                <p className="text-xs text-muted-foreground mt-1">{factor.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* CHECKLIST + RISCOS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-background border border-border rounded-xl p-6">
          <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <svg className="w-4 h-4 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
            Auditoria de Habilitação
          </h3>
          <div className="space-y-2">
            {d.qualificationAudit.map((item, i) => (
              <div key={i} className="flex items-center justify-between py-2 px-3 rounded-lg bg-background/60 border border-border">
                <span className="text-sm text-muted-foreground">{item.item}</span>
                <StatusBadge status={item.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-background border border-border rounded-xl p-6">
          <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <svg className="w-4 h-4 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
            Mapa de Exposição
          </h3>
          <div className="space-y-4">
            {d.riskExposure.map((risk, i) => (
              <div key={i}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-muted-foreground">{risk.label}</span>
                  <span className={`text-xs font-bold ${confidenceColor(risk.score) === "emerald" ? "text-success" : confidenceColor(risk.score) === "amber" ? "text-warning" : "text-destructive"}`}>{risk.score}</span>
                </div>
                <ScoreBar score={risk.score} color={confidenceColor(risk.score) as "emerald" | "amber" | "red"} />
                <p className="text-xs text-muted-foreground mt-1">{risk.description}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* LEITURA EXECUTIVA */}
      <div className="bg-background border border-border rounded-xl p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-3">Leitura Executiva</p>
        <p className="text-base text-foreground leading-relaxed">{d.executiveSummary}</p>
      </div>

      {/* PAINEL FINANCEIRO */}
      <div className="bg-background border border-border rounded-xl p-6">
        <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
          <FileText className="w-4 h-4 text-success" />
          Painel Financeiro
        </h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <div className="rounded-lg border border-emerald-500/20 p-3 bg-background/60">
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-3.5 h-3.5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-xs text-muted-foreground uppercase">Valor Estimado</span>
            </div>
            <p className="text-lg font-bold text-foreground">{d.financialPanel.estimatedValue}</p>
          </div>
          <div className="rounded-lg border border-indigo-500/20 p-3 bg-background/60">
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-3.5 h-3.5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-xs text-muted-foreground uppercase">Critério</span>
            </div>
            <p className="text-lg font-bold text-foreground">{d.financialPanel.criterion}</p>
          </div>
          <div className="rounded-lg border border-blue-500/20 p-3 bg-background/60">
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-3.5 h-3.5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
              <span className="text-xs text-muted-foreground uppercase">Validade Proposta</span>
            </div>
            <p className="text-lg font-bold text-foreground">{d.financialPanel.proposalValidity}</p>
          </div>
          <div className="rounded-lg border border-amber-500/20 p-3 bg-background/60">
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-3.5 h-3.5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span className="text-xs text-muted-foreground uppercase">Status</span>
            </div>
            <p className="text-lg font-bold text-foreground">{d.financialPanel.status}</p>
          </div>
        </div>
        <div className="p-3 rounded-lg bg-indigo-500/5 border border-indigo-500/15 mb-4">
          <p className="text-xs font-semibold text-indigo-400 mb-1">Recomendação Geral</p>
          <p className="text-sm text-foreground leading-relaxed">{d.financialPanel.recommendation}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {d.financialPanel.scenarios.map((scenario, i) => (
            <div
              key={i}
              className={`rounded-lg border p-3 ${
                scenario.risk === "BAIXO"
                  ? "border-emerald-500/20 bg-emerald-500/5"
                  : scenario.risk === "MÉDIO"
                    ? "border-amber-500/20 bg-amber-500/5"
                    : "border-red-500/20 bg-red-500/5"
              }`}
            >
              <p className={`text-xs font-semibold uppercase tracking-wider mb-1 ${
                scenario.risk === "BAIXO"
                  ? "text-success"
                  : scenario.risk === "MÉDIO"
                    ? "text-warning"
                    : "text-destructive"
              }`}>
                {scenario.name}
              </p>
              <p className="text-sm text-foreground">{scenario.description}</p>
              <p className="text-xs text-muted-foreground mt-1">Risco: {scenario.risk}</p>
            </div>
          ))}
        </div>
      </div>

      {/* CRONOGRAMA + ALERTAS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-background border border-border rounded-xl p-6">
          <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-400" />
            Linha do Tempo
          </h3>
          <div className="relative pl-6">
            <div className="absolute left-2 top-1 bottom-1 w-px bg-border" />
            <div className="space-y-4">
              {d.timeline.map((item, i) => (
                <div key={i} className="relative flex items-start gap-3">
                  <div
                    className={`w-3 h-3 rounded-full border-2 absolute left-[-22px] top-1 ${
                      item.active ? "bg-background border-indigo-500" : "bg-background border-border"
                    }`}
                  />
                  <div>
                    <p className="text-sm font-medium text-foreground">{item.label}</p>
                    <p className="text-xs text-muted-foreground">{item.value}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-background border border-border border-l-4 border-l-amber-500 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-warning" />
            Diagnóstico de Alertas
          </h3>
          <div className="space-y-3">
            {d.alerts.map((alert, i) => (
              <div key={i} className="p-3 rounded-lg bg-background/60 border border-border space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <SeverityBadge severity={alert.severity} />
                  <p className="text-sm font-medium text-foreground">{alert.title}</p>
                </div>
                <p className="text-xs text-muted-foreground">{alert.description}</p>
                <p className="text-xs text-indigo-300">Recomendação: {alert.recommendation}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* INTELIGÊNCIA COMPETITIVA */}
      <div className="bg-background border border-border rounded-xl p-6">
        <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-warning" />
          Inteligência Competitiva
        </h3>
        <div className="flex flex-wrap gap-2">
          {d.competitiveIntelligence.map((item, i) => (
            <span
              key={i}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                item.type === "positive"
                  ? "bg-emerald-50 border-emerald-500/20 text-emerald-700"
                  : item.type === "warning"
                    ? "bg-amber-50 border-amber-500/20 text-amber-700"
                    : "bg-card/60 border-border text-muted-foreground"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${
                item.type === "positive"
                  ? "bg-emerald-400"
                  : item.type === "warning"
                    ? "bg-amber-400"
                    : "bg-muted-foreground"
              }`} />
              {item.text}
            </span>
          ))}
        </div>
      </div>

      {/* PLANO DE AÇÃO */}
      <div className="bg-background border border-border border-l-4 border-l-emerald-500 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
          <svg className="w-4 h-4 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
          Plano de Ação Imediato
        </h3>
        <div className="space-y-2">
          {d.actionPlan.map((step, i) => (
            <div key={i} className="flex items-start gap-3 py-2 px-3 rounded-lg bg-background/60 border border-border">
              <span className="w-6 h-6 bg-emerald-50 border border-emerald-200 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold text-success">
                {i + 1}
              </span>
              <p className="text-sm text-foreground leading-relaxed pt-0.5">{step}</p>
            </div>
          ))}
        </div>
      </div>

      {/* PERGUNTE AO EDITAL */}
      {onSendMessage && (
        <div className="bg-background border border-indigo-500/30 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 flex items-center gap-2.5">
            <div className="w-8 h-8 bg-indigo-500/10 border border-indigo-500/30 rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <span className="text-sm font-semibold text-foreground">Pergunte ao Edital</span>
            <span className="text-xs text-muted-foreground">Converse com o documento analisado</span>
          </div>
          <div className="px-5 pb-5">
            {quickActions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-3">
                {quickActions.map((action, i) => (
                  <QuickActionChip
                    key={i}
                    label={action.label}
                    onClick={() => onSendMessage(action.message)}
                  />
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                className="bg-card border border-border text-foreground rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent placeholder-muted-foreground w-full"
                placeholder="Pergunte sobre habilitação, prazos, riscos, itens..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleSend}
                className="bg-indigo-600 hover:bg-indigo-700 text-foreground font-medium px-4 py-2 rounded-lg transition-colors duration-150 flex items-center gap-2"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RELATÓRIO COMPLETO (ACCORDION) */}
      <div className="bg-background border border-border rounded-xl p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-4">Relatório Completo</p>
        <div className="space-y-3">
          {d.detailedSections.map((section, i) => (
            <div key={i} className="border border-border rounded-lg overflow-hidden">
              <button
                type="button"
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-card/50 transition-colors text-left"
                onClick={() => toggleSection(i)}
              >
                <span className="text-sm font-medium text-foreground flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  {section.title}
                </span>
                <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${expandedSections.has(i) ? "rotate-180" : ""}`} />
              </button>
              {expandedSections.has(i) && (
                <div className="px-4 pb-4">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Descrição</p>
                  <p className="text-sm text-foreground">{section.content}</p>
                  {section.items && section.items.length > 0 && (
                    <>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mt-3 mb-2">Itens</p>
                      <p className="text-sm text-foreground">{section.items.join(" • ")}</p>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Extra sections from raw professionalReport */}
      {professionalReport && (
        <>
          {/* Classificação do Edital */}
          {pr.classificacao_edital && (
            <ReportObjectSection title="Classificação do Edital" value={pr.classificacao_edital} />
          )}

          {/* Perguntas Recomendadas */}
          {Array.isArray(pr.perguntas_pregoeiro) && pr.perguntas_pregoeiro.length > 0 && (
            <div className="bg-background border border-border rounded-xl p-6">
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-3">Perguntas Recomendadas ao Pregoeiro</p>
              <div className="space-y-2">
                {(pr.perguntas_pregoeiro as unknown[]).map((q, i) => (
                  <div key={i} className="p-3 rounded-lg bg-background/60 border border-border">
                    {isRecord(q) && typeof q.pergunta === "string" ? (
                      <>
                        <p className="text-sm font-medium text-foreground">{q.pergunta}</p>
                        {typeof q.justificativa === "string" && <p className="text-xs leading-5 text-muted-foreground mt-1">{q.justificativa}</p>}
                      </>
                    ) : (
                      <div className="text-sm leading-6 text-foreground">{renderReportValue(q)}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Análise Item a Item */}
          {Array.isArray(pr.analise_item_a_item) && pr.analise_item_a_item.length > 0 && (
            <div className="bg-background border border-border rounded-xl p-6">
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-3">Análise Item a Item</p>
              <div className="space-y-2">
                {(pr.analise_item_a_item as unknown[]).map((item, i) => (
                  <div key={i} className="p-3 rounded-lg bg-background/60 border border-border">
                    {isRecord(item) ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <p className="text-sm font-medium text-foreground">{String(item.item ?? item.descricao ?? `Item ${i + 1}`)}</p>
                          {typeof item.status === "string" && <SeverityBadge severity={item.status} />}
                        </div>
                        <div className="text-sm leading-6 text-muted-foreground">
                          {renderReportValue(Object.fromEntries(
                            Object.entries(item).filter(([key, entry]) =>
                              !["item", "descricao", "status"].includes(key) && entry !== undefined && entry !== null && entry !== ""
                            )
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="text-sm leading-6 text-foreground">{renderReportValue(item)}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Estratégia de Disputa */}
          {pr.estrategia_disputa && (
            <ReportObjectSection title="Estratégia de Disputa" value={pr.estrategia_disputa} />
          )}

          {/* Sanções e Riscos Contratuais */}
          {pr.sancoes_riscos_contratuais && (
            <ReportObjectSection title="Sanções e Riscos Contratuais" value={pr.sancoes_riscos_contratuais} />
          )}

          {/* Fontes Utilizadas */}
          {Array.isArray(pr.fontes_utilizadas) && pr.fontes_utilizadas.length > 0 && (
            <div className="bg-background border border-border rounded-xl p-6">
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold mb-3">Fontes Utilizadas</p>
              <div className="space-y-2">
                {(pr.fontes_utilizadas as unknown[]).map((f, i) => (
                  <div key={i} className="rounded-lg border border-border bg-background/60 p-3 text-sm leading-6 text-foreground">
                    {renderReportValue(f)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export type { AiLabReportProps };
