"use client";

/**
 * Painel de Auditoria e Due Diligence
 *
 * Exibe na tela de detalhe do radar:
 * - Auditoria do edital (30 regras da Lei 14.133/2021)
 * - Due Diligence de Integridade (CEIS/CNEP)
 * - Índice de Risco de Nulidade
 */

import { useState, useEffect } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Scale,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  FileSearch,
  Building2,
  ExternalLink,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";

// ─── Tipos ────────────────────────────────────────────────────────────────────

type AuditoriaResult = {
  indice_risco_nulidade: number;
  total_inconformidades: number;
  total_alertas: number;
  total_revisar: number;
  total_conforme: number;
  achados: Array<{
    id_regra: string;
    status: "inconformidade" | "alerta" | "revisar" | "ok";
    severidade: "alta" | "media" | "baixa";
    descricao: string;
    fundamento_legal: string;
    trecho_encontrado: string;
    acao_recomendada: string;
  }>;
  resumo_executivo: string;
};

type DueDiligenceResult = {
  risco_geral: string;
  score_integridade: number;
  ceis: { presente: boolean; sancao?: string };
  cnep: { presente: boolean; sancao?: string };
  recomendacoes: string[];
  alertas: string[];
};

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  objectText?: string | null;
  agency?: string | null;
  cnpj?: string | null;
};

// ─── Componente Principal ─────────────────────────────────────────────────────

export function AuditAndDueDiligencePanel({ objectText, agency, cnpj }: Props) {
  const [auditResult, setAuditResult] = useState<AuditoriaResult | null>(null);
  const [ddiResult, setDdiResult] = useState<DueDiligenceResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasText = objectText && objectText.trim().length > 100;

  const runAudit = async () => {
    if (!hasText) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai-lab/audit-edital", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: objectText }),
      });

      if (!res.ok) throw new Error("Erro ao auditar edital");
      const data = await res.json();
      setAuditResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido");
    } finally {
      setLoading(false);
    }
  };

  const runDDI = async () => {
    if (!cnpj) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai-lab/ddi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cnpj: cnpj.replace(/\D/g, ""), dados_receita: null, ceis: null, cnep: null }),
      });

      if (!res.ok) throw new Error("Erro na Due Diligence");
      const data = await res.json();
      setDdiResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido");
    } finally {
      setLoading(false);
    }
  };

  const runAll = async () => {
    setLoading(true);
    setError(null);
    await Promise.all([
      hasText ? runAuditSingle() : Promise.resolve(),
      cnpj ? runDDISingle() : Promise.resolve(),
    ]);
    setLoading(false);
  };

  const runAuditSingle = async () => {
    if (!hasText) return;
    try {
      const res = await fetch("/api/ai-lab/audit-edital", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: objectText }),
      });
      if (res.ok) setAuditResult(await res.json());
    } catch {}
  };

  const runDDISingle = async () => {
    if (!cnpj) return;
    try {
      const res = await fetch("/api/ai-lab/ddi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cnpj: cnpj.replace(/\D/g, ""), dados_receita: null, ceis: null, cnep: null }),
      });
      if (res.ok) setDdiResult(await res.json());
    } catch {}
  };

  useEffect(() => {
    if (hasText || cnpj) {
      runAll();
    }
  }, [hasText, cnpj]);

  // ─── Renderização ──────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {!hasText && !cnpj && (
        <Card className="border-dashed border-white/10 bg-card/[0.02]">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <FileSearch className="h-10 w-10 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              Faça a análise do edital para ativar a auditoria automática e Due Diligence.
            </p>
          </CardContent>
        </Card>
      )}

      {loading && !auditResult && !ddiResult && (
        <Card className="border-white/10 bg-card/[0.02]">
          <CardContent className="flex items-center gap-3 py-8">
            <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-muted-foreground">Analisando edital e verificando integridade...</p>
          </CardContent>
        </Card>
      )}

      {error && (
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="py-4">
            <p className="text-sm text-red-400 flex items-center gap-2">
              <XCircle className="h-4 w-4" /> {error}
            </p>
          </CardContent>
        </Card>
      )}

      {/* ── Auditoria do Edital ─────────────────────────────────────────── */}
      {auditResult && (
        <Card className="border-white/10 bg-card/[0.03]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="h-5 w-5 text-amber-400" />
              Auditoria do Edital — Lei 14.133/2021
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Índice de Risco */}
            <div className="rounded-lg border border-white/10 bg-card/[0.04] p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium">Índice de Risco de Nulidade</span>
                <Badge variant={auditResult.indice_risco_nulidade > 50 ? "destructive" : auditResult.indice_risco_nulidade > 25 ? "secondary" : "default"}>
                  {auditResult.indice_risco_nulidade}/100
                </Badge>
              </div>
              <Progress
                value={auditResult.indice_risco_nulidade}
                className="h-2"
                indicatorClassName={
                  auditResult.indice_risco_nulidade > 50 ? "bg-red-500" :
                  auditResult.indice_risco_nulidade > 25 ? "bg-amber-500" :
                  "bg-green-500"
                }
              />
              <p className="mt-2 text-xs text-muted-foreground">{auditResult.resumo_executivo}</p>
            </div>

            {/* Resumo */}
            <div className="grid grid-cols-4 gap-2">
              <StatBadge label="Inconformidades" value={auditResult.total_inconformidades} color="red" icon={XCircle} />
              <StatBadge label="Alertas" value={auditResult.total_alertas} color="amber" icon={AlertTriangle} />
              <StatBadge label="Revisar" value={auditResult.total_revisar} color="blue" icon={FileSearch} />
              <StatBadge label="Conformes" value={auditResult.total_conforme} color="green" icon={CheckCircle2} />
            </div>

            {/* Achados críticos */}
            {auditResult.achados.filter(a => a.status === "inconformidade" && a.severidade === "alta").length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-red-400">Inconformidades Críticas</p>
                {auditResult.achados
                  .filter(a => a.status === "inconformidade" && a.severidade === "alta")
                  .slice(0, 5)
                  .map(a => (
                    <div key={a.id_regra} className="rounded-md border border-red-500/20 bg-red-500/5 p-3">
                      <div className="flex items-start gap-2">
                        <ShieldX className="h-4 w-4 text-red-400 mt-0.5 shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-red-300">{a.descricao}</p>
                          <p className="text-xs text-red-400/70 mt-1">{a.fundamento_legal}</p>
                          {a.acao_recomendada && (
                            <p className="text-xs text-red-400/50 mt-1">💡 {a.acao_recomendada}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Due Diligence ───────────────────────────────────────────────── */}
      {ddiResult && (
        <Card className="border-white/10 bg-card/[0.03]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-5 w-5 text-blue-400" />
              Due Diligence de Integridade
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Score */}
            <div className="flex items-center gap-3">
              <div className={`p-3 rounded-full ${
                ddiResult.score_integridade >= 80 ? "bg-green-500/10" :
                ddiResult.score_integridade >= 50 ? "bg-amber-500/10" :
                "bg-red-500/10"
              }`}>
                {ddiResult.score_integridade >= 80 ? (
                  <ShieldCheck className="h-6 w-6 text-green-400" />
                ) : ddiResult.score_integridade >= 50 ? (
                  <ShieldAlert className="h-6 w-6 text-amber-400" />
                ) : (
                  <ShieldX className="h-6 w-6 text-red-400" />
                )}
              </div>
              <div>
                <p className="text-lg font-bold">{ddiResult.risco_geral}</p>
                <p className="text-xs text-muted-foreground">Score de Integridade: {ddiResult.score_integridade}/100</p>
              </div>
            </div>

            {/* CEIS / CNEP */}
            <div className="grid grid-cols-2 gap-2">
              <div className={`rounded-md border p-3 ${ddiResult.ceis.presente ? "border-red-500/30 bg-red-500/5" : "border-green-500/20 bg-green-500/5"}`}>
                <p className="text-xs font-semibold">CEIS</p>
                <p className="text-sm mt-1">{ddiResult.ceis.presente ? `🚨 ${ddiResult.ceis.sancao || "Sanção ativa"}` : "✅ Sem registros"}</p>
              </div>
              <div className={`rounded-md border p-3 ${ddiResult.cnep.presente ? "border-red-500/30 bg-red-500/5" : "border-green-500/20 bg-green-500/5"}`}>
                <p className="text-xs font-semibold">CNEP</p>
                <p className="text-sm mt-1">{ddiResult.cnep.presente ? `🚨 ${ddiResult.cnep.sancao || "Punição ativa"}` : "✅ Sem registros"}</p>
              </div>
            </div>

            {/* Alertas */}
            {ddiResult.alertas.length > 0 && (
              <div className="space-y-1">
                {ddiResult.alertas.map((a, i) => (
                  <p key={i} className="text-xs text-amber-400 flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" /> {a}
                  </p>
                ))}
              </div>
            )}

            {/* Recomendações */}
            {ddiResult.recomendacoes.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">Recomendações</p>
                {ddiResult.recomendacoes.map((r, i) => (
                  <p key={i} className="text-xs text-muted-foreground">• {r}</p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Botão de reanálise */}
      {(auditResult || ddiResult) && (
        <Button
          variant="outline"
          size="sm"
          onClick={runAll}
          disabled={loading}
          className="w-full"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : (
            <FileSearch className="h-4 w-4 mr-2" />
          )}
          Reanalisar
        </Button>
      )}
    </div>
  );
}

// ─── Sub-componentes ──────────────────────────────────────────────────────────

function StatBadge({ label, value, color, icon: Icon }: {
  label: string;
  value: number;
  color: "red" | "amber" | "blue" | "green";
  icon: React.ComponentType<{ className?: string }>;
}) {
  const colors = {
    red: "border-red-500/20 bg-red-500/5 text-red-400",
    amber: "border-amber-500/20 bg-amber-500/5 text-amber-400",
    blue: "border-blue-500/20 bg-blue-500/5 text-blue-400",
    green: "border-green-500/20 bg-green-500/5 text-green-400",
  };

  return (
    <div className={`rounded-md border ${colors[color]} p-3 text-center`}>
      <Icon className="h-4 w-4 mx-auto mb-1" />
      <p className="text-lg font-bold">{value}</p>
      <p className="text-[10px] uppercase tracking-wider opacity-70">{label}</p>
    </div>
  );
}
