"use client";

import { useEffect, useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import {
  Loader2,
  AlertCircle,
  ShieldCheck,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Info,
  CheckCircle2,
  XCircle,
  Minus,
  Zap,
} from "lucide-react";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";

// ─── Cache localStorage ─────────────────────────────────────────────────────────

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const CACHE_KEY_PREFIX = "licitacheck_organ_score_";

interface CachedEntry {
  data: OrganConsolidatedScore;
  fetchedAt: number;
}

function getCacheKey(uf: string, cnpj?: string | null, municipio?: string | null): string {
  const parts = [uf.toUpperCase()];
  if (cnpj) parts.push(`cnpj_${cnpj.replace(/\D/g, "").slice(0, 8)}`);
  if (municipio) parts.push(`city_${municipio.replace(/\s+/g, "_").toLowerCase()}`);
  return CACHE_KEY_PREFIX + parts.join("_");
}

function getFromCache(key: string): OrganConsolidatedScore | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const entry: CachedEntry = JSON.parse(raw);
    if (Date.now() - entry.fetchedAt > CACHE_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

function saveToCache(key: string, data: OrganConsolidatedScore): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CachedEntry = { data, fetchedAt: Date.now() };
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // localStorage cheio ou indisponível
  }
}

// ─── Tipos ─────────────────────────────────────────────────────────────────────

export type OrganScoreTone = "green" | "yellow" | "red" | "gray";
export type BadgeTone = "green" | "red" | "yellow";
export type OverallTone = "green" | "yellow" | "red";

export interface ScoreSignal {
  key: string;
  scope: "fiscal" | "operacional";
  label: string;
  value: string;
  detail: string;
  explanation?: string; // explicação completa do indicador
  tone: OrganScoreTone;
  history?: Array<{ period: string; value: number; label: string }>;
  barPct?: number;
  positive?: boolean;
}

export interface ScoreBadge {
  id: string;
  label: string;
  tone: BadgeTone;
}

export interface ScoreTrendItem {
  period: string;
  value: number;
}

export interface OrganConsolidatedScore {
  fiscalScore: number;
  operationalScore: number;
  overall: number;
  tone: OverallTone;
  badges: ScoreBadge[];
  rationale: string;
  signals: ScoreSignal[];
  signalsUsed: number;
  signalsTotal: number;
  trend: ScoreTrendItem[];
}

interface OrganConsolidatedScoreCardProps {
  cnpj?: string | null;
  cityCode?: number | null;
  uf: string;
  municipio?: string | null; // nome do município para resolver cityCode
  className?: string;
  onCnpjResolved?: (cnpj: string, cityCode: number) => void;
}

// ─── Helpers de estilo ─────────────────────────────────────────────────────────

function toneBorder(tone: OrganScoreTone): string {
  switch (tone) {
    case "green": return "border-emerald-200";
    case "yellow": return "border-amber-200";
    case "red": return "border-rose-500/30";
    case "gray": return "border-border";
  }
}

function toneBg(tone: OrganScoreTone): string {
  switch (tone) {
    case "green": return "bg-emerald-50 text-emerald-700";
    case "yellow": return "bg-amber-50 text-amber-700";
    case "red": return "bg-rose-500/10 text-rose-700";
    case "gray": return "bg-muted/50 text-muted-foreground";
  }
}

function toneDot(tone: OrganScoreTone): string {
  switch (tone) {
    case "green": return "bg-emerald-400";
    case "yellow": return "bg-amber-400";
    case "red": return "bg-rose-400";
    case "gray": return "bg-white/20";
  }
}

function badgeBg(tone: BadgeTone): string {
  switch (tone) {
    case "green": return "bg-emerald-50 border border-emerald-200 text-emerald-700";
    case "red": return "bg-rose-500/15 border border-rose-500/30 text-rose-700";
    case "yellow": return "bg-amber-50 border border-amber-200 text-amber-700";
  }
}

function scoreColor(score: number): string {
  if (score >= 70) return "text-emerald-600";
  if (score >= 50) return "text-amber-600";
  return "text-rose-600";
}

function overallLabel(score: number): string {
  if (score >= 70) return "Bom";
  if (score >= 50) return "Regular";
  return "Crítico";
}

function signalIcon(tone: OrganScoreTone) {
  switch (tone) {
    case "green": return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    case "yellow": return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
    case "red": return <XCircle className="w-3.5 h-3.5 shrink-0" />;
    case "gray": return <Minus className="w-3.5 h-3.5 shrink-0" />;
  }
}

function toneBarColor(tone: OrganScoreTone): string {
  switch (tone) {
    case "green": return "bg-emerald-400";
    case "yellow": return "bg-amber-400";
    case "red": return "bg-rose-400";
    case "gray": return "bg-white/20";
  }
}

// ─── Componente ────────────────────────────────────────────────────────────────

export function OrganConsolidatedScoreCard({
  cnpj,
  cityCode,
  uf,
  municipio,
  className,
  onCnpjResolved,
}: OrganConsolidatedScoreCardProps) {
  const [data, setData] = useState<OrganConsolidatedScore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [fromCache, setFromCache] = useState(false);

  const cacheKey = getCacheKey(uf, cnpj, municipio);

  useEffect(() => {
    if (!uf) return;

    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      // 1. Primeiro verifica cache localStorage (stale-while-revalidate)
      const cached = getFromCache(cacheKey);
      if (cached) {
        setData(cached);
        setFromCache(true);
        setLoading(false);
        if (!cancelled && onCnpjResolved && cnpj && cityCode) {
          onCnpjResolved(cnpj, cityCode);
        }
        // Refresca em background silenciosamente
        fetchInBackground();
        return;
      }

      // 2. Cache não encontrado, buscar da API
      setLoading(true);
      setError(null);
      setFromCache(false);
      try {
        const params = new URLSearchParams({ uf });
        if (cnpj) params.set("cnpj", cnpj.replace(/\D/g, ""));
        if (cityCode) params.set("cityCode", String(cityCode));
        if (municipio) params.set("municipio", municipio);

        const res = await fetch(`/api/radar/organ-consolidated-score?${params}`, {
          signal: controller.signal,
          credentials: "include",
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();

        if (!cancelled) {
          setData(json);
          setFromCache(false);
          // 3. Salvar no cache
          saveToCache(cacheKey, json);
          if (onCnpjResolved && cnpj && cityCode) {
            onCnpjResolved(cnpj, cityCode);
          }
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Erro desconhecido");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    async function fetchInBackground() {
      if (cancelled) return;
      try {
        const params = new URLSearchParams({ uf });
        if (cnpj) params.set("cnpj", cnpj.replace(/\D/g, ""));
        if (cityCode) params.set("cityCode", String(cityCode));
        if (municipio) params.set("municipio", municipio);

        const res = await fetch(`/api/radar/organ-consolidated-score?${params}`, {
          credentials: "include",
        });
        if (res.ok) {
          const json = await res.json();
          if (!cancelled) {
            setData(json);
            setFromCache(false);
            saveToCache(cacheKey, json);
          }
        }
      } catch {
        // Silencioso - já temos cache
      }
    }

    load();
    return () => { cancelled = true; controller.abort(); };
  }, [cnpj, cityCode, uf, municipio, cacheKey, onCnpjResolved]);

  if (loading) {
    return (
      <TooltipProvider>
        <div className={cn("rounded-xl border border-border bg-muted/40 p-4", className)}>
          <div className="animate-pulse space-y-3">
            <div className="h-4 w-32 bg-muted/50 rounded" />
            <div className="h-20 bg-muted/50 rounded-lg" />
          </div>
        </div>
      </TooltipProvider>
    );
  }

  if (error || !data) {
    return (
      <TooltipProvider>
        <div className={cn("rounded-xl border border-border bg-muted/40 p-4", className)}>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
            <span>Dados de saúde financeira indisponíveis</span>
          </div>
        </div>
      </TooltipProvider>
    );
  }

  const { overall, fiscalScore, operationalScore, tone, badges, rationale, signals, signalsUsed, signalsTotal } = data;

  const fiscalSignals = signals.filter((s) => s.scope === "fiscal");
  const operationalSignals = signals.filter((s) => s.scope === "operacional");

  return (
    <TooltipProvider delayDuration={200}>
      <div className={cn("rounded-xl border border-border bg-muted/40 overflow-hidden", className)}>
        {/* ── Header: Score principal ── */}
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Score consolidado do órgão
            </p>
            <div className="flex items-center gap-2">
              {fromCache && (
                <span className="flex items-center gap-1 text-xs text-emerald-600/60">
                  <Zap className="w-3.5 h-3.5" />
                  cache
                </span>
              )}
              <span className="text-xs text-muted-foreground/40">
                {signalsUsed}/{signalsTotal} fontes
              </span>
            </div>
          </div>

          <div className="flex items-end justify-between">
            {/* Score grande */}
            <div className="flex items-baseline gap-2">
              <span className={cn("text-5xl font-bold tabular-nums", scoreColor(overall))}>
                {overall}
              </span>
              <span className="text-xl font-medium text-muted-foreground/50">/100</span>
              <span className={cn("ml-1.5 text-base font-semibold", scoreColor(overall))}>
                {overallLabel(overall)}
              </span>
            </div>

            {/* Sub-scores */}
            <div className="flex gap-4 text-right">
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="cursor-help">
                    <p className="text-xs text-muted-foreground">Cidade</p>
                    {signals.some((s) => s.scope === "fiscal") ? (
                      <p className={cn("text-base font-bold tabular-nums", scoreColor(fiscalScore))}>
                        {fiscalScore}
                      </p>
                    ) : (
                      <p className="text-base font-bold tabular-nums text-muted-foreground/50">
                        —
                      </p>
                    )}
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  {signals.some((s) => s.scope === "fiscal")
                    ? <p>Score de saúde fiscal do município (IFGF, pessoal, dependência, transparência)</p>
                    : <p>Órgão federal/estadual — dados fiscais municipais não aplicáveis</p>
                  }
                </TooltipContent>
              </Tooltip>
              <div className="w-px bg-white/10" />
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="cursor-help">
                    <p className="text-xs text-muted-foreground">Órgão</p>
                    <p className={cn("text-base font-bold tabular-nums", scoreColor(operationalScore))}>
                      {operationalScore}
                    </p>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  <p>Score operacional do órgão (sanções, restos a pagar, litígios, estabilidade política)</p>
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* Badges */}
          {badges.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {badges.map((b) => (
                <span
                  key={b.id}
                  className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", badgeBg(b.tone))}
                >
                  {b.tone === "green" && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {b.tone === "red" && <AlertTriangle className="h-3.5 w-3.5" />}
                  {b.tone === "yellow" && <AlertTriangle className="h-3.5 w-3.5" />}
                  {b.label}
                </span>
              ))}
            </div>
          )}

          {/* Rationale */}
          <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
            {rationale}
          </p>
        </div>

        {/* ── Signals (expandível) ── */}
        <button
          onClick={() => setExpanded((e) => !e)}
          className="w-full border-t border-border/30 px-5 py-3 flex items-center justify-between text-xs text-muted-foreground hover:bg-muted/30 transition-colors cursor-pointer"
        >
          <span>Pistas de fontes públicas oficiais (Tesouro, governo federal e tribunais).</span>
          <span>{expanded ? "▲ Ocultar" : "▼ Detalhes"}</span>
        </button>

        {expanded && (
          <div className="border-t border-border/30 divide-y divide-white/5">
            {/* Fiscal signals */}
            {fiscalSignals.length > 0 ? (
              <div className="p-5 space-y-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Saúde financeira da cidade ou estado
                </p>
                {fiscalSignals.map((sig) => (
                  <SignalRow key={sig.key} signal={sig} />
                ))}
              </div>
            ) : (
              <div className="p-5">
                <p className="text-xs text-muted-foreground/60 italic">
                  Dados fiscais municipais não aplicáveis para este órgão (federal/estadual).
                </p>
              </div>
            )}

            {/* Operational signals */}
            {operationalSignals.length > 0 && (
              <div className="p-5 space-y-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Conduta do órgão em compras
                </p>
                {operationalSignals.map((sig) => (
                  <SignalRow key={sig.key} signal={sig} />
                ))}
              </div>
            )}

            {/* Missing sources notice */}
            {signalsUsed < signalsTotal && (
              <div className="px-5 py-3">
                <p className="text-xs text-muted-foreground/60 italic">
                  Sem dados públicos de:{" "}
                  {signals
                    .map((s) => s.label)
                    .join(", ")}
                  .
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}

// ─── Signal Row com Explicação Visível ────────────────────────────────────────

function SignalRow({ signal }: { signal: ScoreSignal }) {
  const [showExplanation, setShowExplanation] = useState(false);
  const explanation = signal.explanation;

  return (
    <div className="space-y-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-start gap-2 cursor-help group">
            <span className={cn("mt-0.5 shrink-0", toneDot(signal.tone))}>
              {signalIcon(signal.tone)}
            </span>
            <div className="flex-1 text-left min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground truncate flex items-center gap-1">
                  {signal.label}
                  {explanation && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowExplanation(!showExplanation);
                      }}
                      className={cn(
                        "text-xs px-1.5 py-0.5 rounded-full border transition-colors shrink-0",
                        showExplanation
                          ? "bg-primary/10 border-blue-500/40 text-primary"
                          : "bg-muted/50 border-border text-muted-foreground hover:bg-white/10"
                      )}
                    >
                      ? info
                    </button>
                  )}
                </span>
                <span className={cn("text-xs font-semibold shrink-0", toneBg(signal.tone).split(" ")[1])}>
                  {signal.value}
                </span>
              </div>
              {signal.detail && (
                <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                  {signal.detail}
                </p>
              )}
            </div>
          </div>
        </TooltipTrigger>
        {explanation && (
          <TooltipContent side="right" className="max-w-xs bg-card border-border">
            <p className="text-xs text-muted-foreground leading-relaxed">{explanation}</p>
          </TooltipContent>
        )}
      </Tooltip>

      {/* Explicação expandida visível */}
      {showExplanation && explanation && (
        <div className="ml-5 mt-2 p-2 rounded-lg bg-muted/50 border border-border/30">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {explanation}
          </p>
        </div>
      )}

      {/* Bar chart para signals com barPct */}
      {signal.barPct != null && (
        <div className="ml-5 mt-1 h-1.5 w-40 rounded-full bg-muted/50 overflow-hidden">
          <div
            className={cn("h-full rounded-full transition-all", toneBarColor(signal.tone))}
            style={{ width: `${Math.min(signal.barPct, 100)}%` }}
          />
        </div>
      )}

      {/* History chart */}
      {signal.history && signal.history.length > 0 && (
        <div className="ml-5 flex items-end gap-1 mt-1 h-6">
          {signal.history.map((h, i) => (
            <div key={h.period} className="flex flex-col items-center gap-0.5">
              <div
                className={cn("w-4 rounded-sm bg-white/10 relative group/history", toneBg(signal.tone).split(" ")[0])}
                style={{ height: `${Math.max((h.value / 100) * 24, 3)}px` }}
              >
                <div className="absolute -top-5 left-1/2 -translate-x-1/2 bg-black/90 text-foreground text-xs px-1 py-0.5 rounded whitespace-nowrap opacity-0 group-hover/history:opacity-100 transition-opacity pointer-events-none z-10">
                  {h.period}: {h.label}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
