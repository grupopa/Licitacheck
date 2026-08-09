"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  Building2,
  Loader2,
  Activity,
  CalendarClock,
  Gauge,
  ShoppingCart,
  Gavel,
  MapPin,
  Shield,
  Briefcase,
  TrendingUp,
  AlertTriangle,
  CheckCircle2
} from "lucide-react";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface UnifiedOrgProfile {
  cnpj: string;
  nome: string;
  nomeFantasia: string | null;
  uf: string | null;
  municipio: string | null;
  situacao: string | null;
  porte: string | null;
  naturezaJuridica: string | null;
  dataAbertura: string | null;
  atividadePrincipal: string | null;
  telefone: string | null;
  email: string | null;
  pncp: {
    totalLicitacoes: number;
    licitacoesUltimos12Meses: number;
    licitacoesUltimos90Dias: number;
    taxaFrustracao: number | null;
    modalidadePreferida: string | null;
    ultimaLicitacaoEm: string | null;
    score: number;
    nivelAtividade: "alto" | "medio" | "baixo" | "inativo";
    esfera: string | null;
    poder: string | null;
    valorMedioLicitacao: number | null;
  };
  aiLab: {
    gastosAnoAtual: number;
    gastosAnoAnterior: number;
    gastosDoisAnosAtras: number;
    totalContratos: number;
    valorMedioContrato: number | null;
    principaisCategorias: Array<{ funcao: string; valor: number }>;
  };
  analise: {
    perfil: string | null;
    confianca: number;
    alertas: string[];
    oportunidades: string[];
  };
  fontes: {
    receitaws: boolean;
    pncp: boolean;
    inteligencia: boolean;
  };
}

interface AgencyProfileCardProps {
  agencyCnpj: string | null;
  agencyName: string | null;
  numeroControlePncp?: string | null;
  className?: string;
}

type Tone = "good" | "warn" | "bad" | "neutral";

function toneColor(tone: Tone): string {
  switch (tone) {
    case "good": return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "warn": return "border-amber-200 bg-amber-50 text-amber-700";
    case "bad":  return "border-rose-200 bg-rose-50 text-rose-700";
    default:     return "border-border bg-muted text-muted-foreground";
  }
}

const activityMeta: Record<UnifiedOrgProfile["pncp"]["nivelAtividade"], { label: string; tone: Tone }> = {
  alto:   { label: "Comprador ativo",      tone: "good" },
  medio:  { label: "Atividade moderada",   tone: "warn" },
  baixo:  { label: "Pouca atividade",      tone: "warn" },
  inativo:{ label: "Sem atividade recente",tone: "bad"  },
};

function formatCurrencyShort(value: number | null): string {
  if (value == null) return "—";
  if (value >= 1_000_000) return `R$ ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000)     return `R$ ${(value / 1_000).toFixed(0)}k`;
  return `R$ ${value.toFixed(0)}`;
}

function formatDateShort(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

// ─── Componente ───────────────────────────────────────────────────────────────

export function AgencyProfileCard({
  agencyCnpj,
  agencyName,
  numeroControlePncp,
  className,
}: AgencyProfileCardProps) {
  const [profile, setProfile] = useState<UnifiedOrgProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Evita hydration mismatch — só renderiza no client
  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!mounted) return;

    // Resolve CNPJ: usa agencyCnpj ou extrai do numeroControlePncp
    const cnpj = agencyCnpj
      ?? (numeroControlePncp ? numeroControlePncp.split("-")[0] : null);

    if (!cnpj || cnpj.replace(/\D/g, "").length < 8) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({ cnpj: cnpj! });
        if (agencyName) params.set("agencyName", agencyName);

        const res = await fetch(`/api/radar/org-profile-unified?${params}`, {
          signal: controller.signal,
          credentials: "include",
        });

        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json?.profile) {
          setProfile(json.profile);
        }
      } catch {
        // silencioso
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; controller.abort(); };
  }, [mounted, agencyCnpj, agencyName, numeroControlePncp]);

  // Resolve CNPJ para exibição — feito no render mas só exibido após mounted
  const displayCnpj = agencyCnpj ?? (numeroControlePncp ? numeroControlePncp.split("-")[0] : null);
  const displayName = profile?.nome || agencyName || "Órgão não identificado";
  const activity = profile ? activityMeta[profile.pncp.nivelAtividade] : null;

  const scoreTone: Tone = !profile ? "neutral"
    : profile.pncp.score >= 7 ? "good"
    : profile.pncp.score >= 4 ? "warn"
    : "bad";

  const frustracaoTone: Tone = profile?.pncp.taxaFrustracao == null ? "neutral"
    : profile.pncp.taxaFrustracao >= 40 ? "bad"
    : profile.pncp.taxaFrustracao >= 20 ? "warn"
    : "good";

  const totalGastos =
    (profile?.aiLab.gastosAnoAtual ?? 0) +
    (profile?.aiLab.gastosAnoAnterior ?? 0) +
    (profile?.aiLab.gastosDoisAnosAtras ?? 0);

  return (
    <section className={cn("rounded-xl border border-border bg-muted p-4 shadow-sm", className)}>
      {/* Header */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Perfil do Órgão
        </p>
        {activity && profile && (
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold", toneColor(activity.tone))}>
            <Activity className="h-3 w-3" />
            {activity.label}
          </span>
        )}
      </div>

      {/* Nome */}
      <div className="mb-3 flex items-start gap-1.5 border-b border-border/30 pb-2">
        <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-foreground">{displayName}</p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {mounted && displayCnpj && (
              <p className="text-xs text-muted-foreground">{displayCnpj}</p>
            )}
            {profile?.uf && (
              <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
                <MapPin className="h-2.5 w-2.5" />
                {profile.uf}{profile.municipio && ` — ${profile.municipio}`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Loading */}
      {(!mounted || loading) ? (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>

      ) : !profile ? (
        <p className="py-2 text-xs text-muted-foreground">
          Dados do órgão não disponíveis para esta oportunidade.
        </p>

      ) : (
        <div className="space-y-3">

          {/* Score + Volume */}
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className={cn("rounded-lg border px-1.5 py-1.5", toneColor(scoreTone))}>
              <p className="flex items-center justify-center gap-1 text-sm font-bold">
                <Gauge className="h-3 w-3" />
                {profile.pncp.score.toFixed(1)}
              </p>
              <p className="text-xs uppercase tracking-wide opacity-70">score</p>
            </div>
            <div className="rounded-lg border border-border/30 bg-muted px-1.5 py-1.5">
              <p className="text-sm font-bold text-foreground">
                {profile.pncp.totalLicitacoes.toLocaleString("pt-BR")}
              </p>
              <p className="text-xs uppercase tracking-wide text-muted-foreground/60">editais</p>
            </div>
            <div className="rounded-lg border border-border/30 bg-muted px-1.5 py-1.5">
              <p className="text-sm font-bold text-foreground">
                {profile.pncp.licitacoesUltimos12Meses.toLocaleString("pt-BR")}
              </p>
              <p className="text-xs uppercase tracking-wide text-muted-foreground/60">12 meses</p>
            </div>
            <div className="rounded-lg border border-border/30 bg-muted px-1.5 py-1.5">
              <p className="text-sm font-bold text-foreground">
                {totalGastos > 0 ? formatCurrencyShort(totalGastos) : "—"}
              </p>
              <p className="text-xs uppercase tracking-wide text-muted-foreground/60">gastos</p>
            </div>
          </div>

          {/* Dados do Órgão */}
          <div className="space-y-0.5 rounded-lg border border-border/30 bg-neutral-100/20 p-2">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Dados do Órgão
            </p>
            {profile.situacao && (
              <div className="flex items-center gap-1.5 text-xs">
                <Shield className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="text-muted-foreground">Status:</span>
                <span className={cn("font-medium", profile.situacao === "ATIVA" ? "text-emerald-600" : "text-amber-600")}>
                  {profile.situacao}
                </span>
              </div>
            )}
            {(profile.pncp.esfera || profile.pncp.poder) && (
              <div className="flex items-center gap-1.5 text-xs">
                <Gavel className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="font-medium text-foreground">
                  {[profile.pncp.esfera, profile.pncp.poder].filter(Boolean).join(" · ")}
                </span>
              </div>
            )}
            {profile.porte && (
              <div className="flex items-center gap-1.5 text-xs">
                <Briefcase className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="text-muted-foreground">Porte:</span>
                <span className="font-medium text-foreground">{profile.porte}</span>
              </div>
            )}
            {profile.atividadePrincipal && (
              <div className="flex items-center gap-1.5 text-xs">
                <TrendingUp className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="truncate text-muted-foreground">Área:</span>
                <span className="truncate font-medium text-foreground">{profile.atividadePrincipal}</span>
              </div>
            )}
            {profile.naturezaJuridica && (
              <div className="flex items-center gap-1.5 text-xs">
                <Building2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="truncate text-muted-foreground">Natureza:</span>
                <span className="truncate font-medium text-foreground">
                  {profile.naturezaJuridica.replace(/^\d+[\s-]*/, "")}
                </span>
              </div>
            )}
          </div>

          {/* Métricas PNCP */}
          <div className="space-y-1">
            {profile.pncp.taxaFrustracao != null && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <ShoppingCart className="h-3 w-3" />
                  Taxa de frustração
                </div>
                <span className={cn("rounded-full border px-1.5 py-0.5 text-xs font-semibold", toneColor(frustracaoTone))}>
                  {profile.pncp.taxaFrustracao.toFixed(1)}%
                </span>
              </div>
            )}
            {profile.pncp.modalidadePreferida && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Gavel className="h-3 w-3" />
                  Modalidade preferida
                </span>
                <span className="truncate font-medium text-foreground text-right max-w-[120px]">
                  {profile.pncp.modalidadePreferida}
                </span>
              </div>
            )}
            {profile.pncp.valorMedioLicitacao != null && profile.pncp.valorMedioLicitacao > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <TrendingUp className="h-3 w-3" />
                  Valor médio
                </span>
                <span className="font-medium text-foreground">
                  {formatCurrencyShort(profile.pncp.valorMedioLicitacao)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <CalendarClock className="h-3 w-3" />
                Última publicação
              </span>
              <span className="font-medium text-foreground">
                {formatDateShort(profile.pncp.ultimaLicitacaoEm)}
              </span>
            </div>
          </div>

          {/* Gastos AI Lab */}
          {totalGastos > 0 && (
            <div className="space-y-1 rounded-lg border border-border/30 bg-neutral-100/20 p-2">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Gastos por Ano
              </p>
              <div className="grid grid-cols-3 gap-1 text-center">
                {[
                  { label: String(new Date().getFullYear() - 2), value: profile.aiLab.gastosDoisAnosAtras },
                  { label: String(new Date().getFullYear() - 1), value: profile.aiLab.gastosAnoAnterior },
                  { label: String(new Date().getFullYear()), value: profile.aiLab.gastosAnoAtual },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <p className="text-xs font-medium text-foreground">{formatCurrencyShort(value)}</p>
                    <p className="text-xs text-muted-foreground/60">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Alertas e Oportunidades */}
          {(profile.analise.alertas.length > 0 || profile.analise.oportunidades.length > 0) && (
            <div className="space-y-1">
              {profile.analise.alertas.map((a, i) => (
                <div key={i} className="flex items-start gap-1.5 text-xs text-amber-700/80">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{a}</span>
                </div>
              ))}
              {profile.analise.oportunidades.map((o, i) => (
                <div key={i} className="flex items-start gap-1.5 text-xs text-emerald-700/80">
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{o}</span>
                </div>
              ))}
            </div>
          )}

          {/* Perfil Analítico */}
          {profile.analise.perfil && (
            <p className="rounded-lg border border-border/30 bg-neutral-100/20 p-2 text-xs text-muted-foreground italic">
              {profile.analise.perfil}
            </p>
          )}

          {/* Fontes */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-border/30 pt-2">
            <span className="text-xs text-muted-foreground/40">Fontes:</span>
            {profile.fontes.receitaws && (
              <span className="rounded bg-emerald-50 px-1 py-0.5 text-xs text-emerald-600/60">Receita WS</span>
            )}
            {profile.fontes.pncp && (
              <span className="rounded bg-blue-400/10 px-1 py-0.5 text-xs text-primary/60">PNCP</span>
            )}
            {profile.fontes.inteligencia && (
              <span className="rounded bg-purple-400/10 px-1 py-0.5 text-xs text-purple-400/60">Inteligência</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
