"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Lightbulb,
  ShieldAlert,
  Timer,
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

// ============================================================================
// Types
// ============================================================================

export type DecisionType = "PARTICIPAR" | "COM_ATENCAO" | "NAO_PARTICIPAR" | "ANALISE_INSUFICIENTE";
export type RiskLevel = "Baixo" | "Médio" | "Alto" | "Crítico";

export interface UnifiedReportData {
  id: string;
  opportunityTitle: string;
  opportunityNumber?: string;
  agency: string;
  cnpj: string;
  uf: string;
  municipio?: string;
  modality: string;
  
  // Decisão
  decision: DecisionType;
  decisionLabel: string;
  decisionSummary: string;
  confidence: number;
  score: number;
  
  // Datas
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  dataSessao?: string;
  diasRestantes?: number;
  horasRestantes?: number;
  
  // Valores
  valorEstimado?: string;
  criterio?: string;
  
  // Fatores
  topPositiveFactors?: Array<{ text: string; category: string }>;
  topRiskFactors?: Array<{ text: string; severity: RiskLevel }>;
  criticalRequirements?: Array<{ item: string; status: "OK" | "ATENCAO" | "PENDENTE" | "BLOQUEANTE" }>;
  
  // Conteúdo
  executiveSummary?: string;
  alerts?: Array<{ title: string; description: string; severity: RiskLevel }>;
  actionTimeline?: Array<{ label: string; date?: string; status: string }>;
  financialScenarios?: Array<{ name: string; description: string; risk: "BAIXO" | "MÉDIO" | "ALTO" }>;
  
  // Links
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
      emoji: "✅",
      color: "emerald",
      bgClass: "bg-emerald-50",
      borderClass: "border-emerald-200",
      badgeClass: "bg-emerald-500 text-white",
      icon: CheckCircle2,
      description: "Recomendamos participar desta licitação"
    },
    COM_ATENCAO: {
      label: "PARTICIPAR COM ATENÇÃO",
      emoji: "⚠️",
      color: "amber",
      bgClass: "bg-amber-50",
      borderClass: "border-amber-200",
      badgeClass: "bg-amber-500 text-white",
      icon: AlertTriangle,
      description: "Participe, mas com cuidado nestes pontos:"
    },
    NAO_PARTICIPAR: {
      label: "NÃO PARTICIPAR",
      emoji: "❌",
      color: "red",
      bgClass: "bg-red-50",
      borderClass: "border-red-200",
      badgeClass: "bg-red-500 text-white",
      icon: XCircle,
      description: "Não recomendamos participar"
    },
    ANALISE_INSUFICIENTE: {
      label: "ANALISAR",
      emoji: "🔍",
      color: "slate",
      bgClass: "bg-slate-50",
      borderClass: "border-slate-200",
      badgeClass: "bg-slate-500 text-white",
      icon: FileText,
      description: "Análise em andamento ou dados insuficientes"
    },
  };
  return configs[decision] || configs.ANALISE_INSUFICIENTE;
}

function getScoreColor(score: number) {
  if (score >= 7) return "emerald";
  if (score >= 4) return "amber";
  return "red";
}

// ============================================================================
// Main Component
// ============================================================================

export function UnifiedAnalysisReport({ data, className }: Props) {
  const config = getDecisionConfig(data.decision);
  const scoreColor = getScoreColor(data.score);
  const diasRestantes = data.diasRestantes ?? 0;

  return (
    <div className={cn("space-y-4", className)}>
      
      {/* ─────────────────────────────────────────────────────────────────────
          BLOCO 1: DECISÃO RÁPIDA (5 segundos)
      ───────────────────────────────────────────────────────────────────── */}
      
      {/* Badge de Decisão */}
      <div className={cn(
        "flex items-center gap-3 px-6 py-4 rounded-xl border-2",
        config.bgClass,
        config.borderClass
      )}>
        <div className={cn("p-3 rounded-full", config.badgeClass)}>
          <config.icon className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-2xl font-bold">{config.label}</h2>
          <p className="text-sm text-muted-foreground">{config.description}</p>
        </div>
      </div>

      {/* Score + Timer + Valor */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Score */}
        <div className="flex flex-col items-center p-4 bg-slate-50 rounded-xl border">
          <div className={cn("text-4xl font-bold", `text-${scoreColor}-600`)}>
            {data.score.toFixed(1)}/10
          </div>
          <span className="text-sm text-muted-foreground">Score</span>
        </div>

        {/* Timer + Valor */}
        <div className="flex flex-col gap-2">
          {data.diasRestantes !== undefined && (
            <div className={cn(
              "flex items-center gap-3 p-3 rounded-lg border",
              diasRestantes <= 3 ? "bg-red-50 border-red-200" : "bg-slate-50"
            )}>
              <Timer className={cn("w-5 h-5", diasRestantes <= 3 ? "text-red-500" : "text-slate-500")} />
              <div>
                <p className={cn("font-semibold", diasRestantes <= 3 && "text-red-600")}>
                  {diasRestantes > 0 ? `${diasRestantes} dia${diasRestantes > 1 ? "s" : ""}` : `${data.horasRestantes ?? 0}h`}
                </p>
                <p className="text-xs text-muted-foreground">para encerrar proposta</p>
              </div>
            </div>
          )}
          
          {data.valorEstimado && (
            <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-lg border">
              <DollarSign className="w-5 h-5 text-slate-500" />
              <div>
                <p className="text-xs text-muted-foreground">Valor estimado</p>
                <p className="font-semibold">{data.valorEstimado}</p>
              </div>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg">
            <FileText className="w-4 h-4 text-slate-500" />
            <span className="text-sm">{data.modality}</span>
          </div>
          <div className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg">
            <span className="text-sm font-medium">{data.uf}</span>
            {data.municipio && <span className="text-sm text-muted-foreground">- {data.municipio}</span>}
          </div>
          <div className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg">
            <span className="text-sm truncate">{data.agency}</span>
          </div>
        </div>
      </div>

      {/* Resumo Executivo */}
      {data.executiveSummary && (
        <Card className="bg-slate-50">
          <CardContent className="pt-4">
            <div className="flex items-start gap-2">
              <Lightbulb className="w-5 h-5 text-amber-500 mt-0.5" />
              <p className="text-sm">{data.executiveSummary}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ─────────────────────────────────────────────────────────────────────
          BLOCO 2: FATORES DE DECISÃO (15 segundos)
      ───────────────────────────────────────────────────────────────────── */}
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Pontos Positivos */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              Pontos Positivos
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.topPositiveFactors?.length ? (
              data.topPositiveFactors.map((f, i) => (
                <div key={i} className="flex items-start gap-2 p-2 rounded-lg border bg-emerald-50 border-emerald-200 text-sm">
                  <Check className="w-4 h-4 text-emerald-500 mt-0.5" />
                  <span>{f.text}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum fator positivo identificado</p>
            )}
          </CardContent>
        </Card>

        {/* Pontos de Atenção */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Pontos de Atenção
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.topRiskFactors?.length ? (
              data.topRiskFactors.map((f, i) => (
                <div key={i} className={cn(
                  "flex items-start gap-2 p-2 rounded-lg border text-sm",
                  f.severity === "Alto" || f.severity === "Crítico"
                    ? "bg-red-50 border-red-200"
                    : "bg-amber-50 border-amber-200"
                )}>
                  <AlertTriangle className={cn(
                    "w-4 h-4 mt-0.5",
                    f.severity === "Alto" || f.severity === "Crítico" ? "text-red-500" : "text-amber-500"
                  )} />
                  <span>{f.text}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum fator de risco identificado</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Requisitos Críticos */}
      {data.criticalRequirements?.length ? (
        <Card className="border-red-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-500" />
              Requisitos Críticos
            </CardTitle>
            <CardDescription>Verifique antes de participar</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {data.criticalRequirements.map((req, i) => (
                <div key={i} className={cn(
                  "flex items-center gap-2 p-2 rounded-lg border text-sm",
                  req.status === "OK" ? "bg-emerald-50" :
                  req.status === "BLOQUEANTE" ? "bg-red-50" : "bg-amber-50"
                )}>
                  {req.status === "OK" ? <Check className="w-4 h-4 text-emerald-500" /> :
                   req.status === "BLOQUEANTE" ? <XCircle className="w-4 h-4 text-red-500" /> :
                   <AlertTriangle className="w-4 h-4 text-amber-500" />}
                  <span>{req.item}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Alertas */}
      {data.alerts?.length ? (
        <Card className="border-amber-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              Alertas
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.alerts.map((alert, i) => (
              <div key={i} className={cn(
                "p-3 rounded-lg border",
                alert.severity === "Crítico" || alert.severity === "Alto" ? "bg-red-50 border-red-200" : "bg-amber-50 border-amber-200"
              )}>
                <p className="font-medium text-sm">{alert.title}</p>
                <p className="text-xs text-muted-foreground">{alert.description}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* ─────────────────────────────────────────────────────────────────────
          BLOCO 3: DETALHES (Tabs)
      ───────────────────────────────────────────────────────────────────── */}
      
      <Tabs defaultValue="datas" className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="datas">Datas</TabsTrigger>
          <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
          <TabsTrigger value="docs">Docs</TabsTrigger>
          <TabsTrigger value="acao">Ação</TabsTrigger>
        </TabsList>

        <TabsContent value="datas" className="mt-4">
          <Card>
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {data.dataAberturaProposta && (
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                    <Calendar className="w-5 h-5 text-slate-500" />
                    <div>
                      <p className="text-xs text-muted-foreground">Abertura</p>
                      <p className="font-medium">{formatDate(data.dataAberturaProposta)}</p>
                    </div>
                  </div>
                )}
                {data.dataEncerramentoProposta && (
                  <div className={cn(
                    "flex items-center gap-3 p-3 rounded-lg",
                    diasRestantes <= 3 ? "bg-red-50 border border-red-200" : "bg-slate-50"
                  )}>
                    <CalendarClock className={cn("w-5 h-5", diasRestantes <= 3 ? "text-red-500" : "text-slate-500")} />
                    <div>
                      <p className="text-xs text-muted-foreground">Encerramento</p>
                      <p className={cn("font-medium", diasRestantes <= 3 && "text-red-600")}>
                        {formatDate(data.dataEncerramentoProposta)}
                      </p>
                    </div>
                  </div>
                )}
                {data.dataSessao && (
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                    <Clock className="w-5 h-5 text-slate-500" />
                    <div>
                      <p className="text-xs text-muted-foreground">Sessão</p>
                      <p className="font-medium">{formatDate(data.dataSessao)}</p>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="financeiro" className="mt-4">
          <Card>
            <CardContent className="pt-4">
              {data.financialScenarios?.length ? (
                <div className="space-y-2">
                  {data.financialScenarios.map((s, i) => (
                    <div key={i} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                      <div>
                        <p className="font-medium">{s.name}</p>
                        <p className="text-xs text-muted-foreground">{s.description}</p>
                      </div>
                      <Badge variant={s.risk === "ALTO" ? "destructive" : s.risk === "MÉDIO" ? "outline" : "default"}>
                        {s.risk}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhum cenário disponível</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="docs" className="mt-4">
          <Card>
            <CardContent className="pt-4">
              {data.criticalRequirements?.length ? (
                <div className="space-y-2">
                  {data.criticalRequirements.map((r, i) => (
                    <div key={i} className="flex items-center justify-between p-2 border rounded-lg">
                      <span className="text-sm">{r.item}</span>
                      <Badge variant={r.status === "OK" ? "default" : r.status === "BLOQUEANTE" ? "destructive" : "outline"}>
                        {r.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhum requisito disponível</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="acao" className="mt-4">
          <Card>
            <CardContent className="pt-4">
              {data.actionTimeline?.length ? (
                <div className="space-y-2">
                  {data.actionTimeline.map((a, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className={cn(
                        "w-6 h-6 rounded-full flex items-center justify-center text-xs",
                        a.status === "CONCLUIDO" ? "bg-emerald-500 text-white" :
                        a.status === "EM_ANDAMENTO" ? "bg-amber-500 text-white" :
                        a.status === "ATRASADO" ? "bg-red-500 text-white" : "bg-slate-200"
                      )}>
                        {a.status === "CONCLUIDO" ? "✓" : i + 1}
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-medium">{a.label}</p>
                        {a.date && <p className="text-xs text-muted-foreground">{a.date}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Timer className="w-12 h-12 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">Timeline em breve</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ─────────────────────────────────────────────────────────────────────
          RODAPÉ: Links
      ───────────────────────────────────────────────────────────────────── */}
      
      <div className="flex flex-wrap gap-2 pt-4 border-t">
        {data.linkEdital && (
          <Button variant="outline" size="sm" asChild>
            <a href={data.linkEdital} target="_blank" rel="noopener noreferrer">
              <FileText className="w-4 h-4 mr-2" />
              Baixar Edital
            </a>
          </Button>
        )}
        {data.linkPortal && (
          <Button variant="outline" size="sm" asChild>
            <a href={data.linkPortal} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="w-4 h-4 mr-2" />
              Ver no Portal
            </a>
          </Button>
        )}
        <Button variant="default" size="sm">
          <MessageCircle className="w-4 h-4 mr-2" />
          Falar com Especialista
        </Button>
      </div>
    </div>
  );
}

export default UnifiedAnalysisReport;
