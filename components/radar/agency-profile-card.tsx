"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  Building2,
  Loader2,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Eye,
  CalendarClock
} from "lucide-react";

interface AgencyBehaviorProfile {
  cnpj: string | null;
  agencyName: string | null;
  totalLicitacoes: number;
  licitacoesUltimos12Meses: number;
  licitacoesUltimos90Dias: number;
  taxaEfetivacao: number | null;
  taxaFrustracao: number | null;
  taxaTransparencia: number | null;
  valorEstimadoMedio: number | null;
  ultimaLicitacaoEm: string | null;
  nivelAtividade: "alto" | "medio" | "baixo" | "inativo";
  amostraTerminal: number;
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
    case "good":
      return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
    case "warn":
      return "border-amber-400/30 bg-amber-400/10 text-amber-200";
    case "bad":
      return "border-rose-400/30 bg-rose-400/10 text-rose-200";
    default:
      return "border-white/10 bg-card/[0.04] text-muted-foreground";
  }
}

const activityMeta: Record<
  AgencyBehaviorProfile["nivelAtividade"],
  { label: string; tone: Tone }
> = {
  alto: { label: "Comprador ativo", tone: "good" },
  medio: { label: "Atividade moderada", tone: "warn" },
  baixo: { label: "Pouca atividade", tone: "warn" },
  inativo: { label: "Sem atividade recente", tone: "bad" }
};

function formatCurrencyShort(value: number | null): string {
  if (value == null) return "—";
  if (value >= 1_000_000) return `R$ ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `R$ ${(value / 1_000).toFixed(0)}k`;
  return `R$ ${value.toFixed(0)}`;
}

function formatDateShort(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function MetricRow({
  icon,
  label,
  description,
  value,
  tone
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  value: string;
  tone: Tone;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="flex min-w-0 flex-1 items-start gap-1.5">
        <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
        <div className="min-w-0">
          <p className="truncate text-xs text-foreground">{label}</p>
          <p className="truncate text-[10px] text-muted-foreground/60">{description}</p>
        </div>
      </div>
      <span
        className={cn(
          "inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
          toneColor(tone)
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function AgencyProfileCard({
  agencyCnpj,
  agencyName,
  numeroControlePncp,
  className
}: AgencyProfileCardProps) {
  const [profile, setProfile] = useState<AgencyBehaviorProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!agencyCnpj && !agencyName && !numeroControlePncp) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    async function fetchProfile() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (agencyCnpj) params.set("cnpj", agencyCnpj);
        if (agencyName) params.set("agency", agencyName);
        if (numeroControlePncp) params.set("numeroControlePncp", numeroControlePncp);

        const res = await fetch(`/api/radar/agency-behavior?${params.toString()}`, {
          signal: controller.signal,
          credentials: "include"
        });

        if (!res.ok) throw new Error("Falha ao buscar perfil do órgão");

        const json = await res.json();
        if (!cancelled) setProfile(json.profile ?? null);
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === "AbortError")) {
          setProfile(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchProfile();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [agencyCnpj, agencyName, numeroControlePncp]);

  const activity = profile ? activityMeta[profile.nivelAtividade] : null;
  const hasData = profile != null && profile.totalLicitacoes > 0;

  // Efetivação: alto é bom (compra de fato). Baixo / sem amostra é alerta.
  const efetivacaoTone: Tone =
    profile?.taxaEfetivacao == null
      ? "neutral"
      : profile.taxaEfetivacao >= 60
        ? "good"
        : profile.taxaEfetivacao >= 30
          ? "warn"
          : "bad";

  // Frustração: alto é ruim ("publica mas não pede").
  const frustracaoTone: Tone =
    profile?.taxaFrustracao == null
      ? "neutral"
      : profile.taxaFrustracao >= 40
        ? "bad"
        : profile.taxaFrustracao >= 20
          ? "warn"
          : "good";

  const transparenciaTone: Tone =
    profile?.taxaTransparencia == null
      ? "neutral"
      : profile.taxaTransparencia >= 60
        ? "good"
        : profile.taxaTransparencia >= 30
          ? "warn"
          : "bad";

  return (
    <section
      className={cn(
        "rounded-xl border border-white/10 bg-card/[0.04] p-4 shadow-sm",
        className
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Perfil do Órgão
        </p>
        {activity && hasData && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
              toneColor(activity.tone)
            )}
          >
            <Activity className="h-3 w-3" />
            {activity.label}
          </span>
        )}
      </div>

      {/* Nome do órgão */}
      <div className="mb-2 flex items-start gap-1.5 border-b border-white/5 pb-2">
        <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-foreground">
            {profile?.agencyName || agencyName || "Órgão não identificado"}
          </p>
          {agencyCnpj && (
            <p className="text-[10px] text-muted-foreground">{agencyCnpj}</p>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-3">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      ) : !hasData ? (
        <div className="flex items-center gap-2 py-1">
          <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            Sem histórico deste órgão na base.
          </p>
        </div>
      ) : (
        <>
          {/* Volume */}
          <div className="mb-1 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg border border-white/5 bg-card/[0.03] px-2 py-1.5">
              <p className="text-sm font-bold text-foreground">
                {profile!.licitacoesUltimos12Meses}
              </p>
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground/60">
                licitações / 12 meses
              </p>
            </div>
            <div className="rounded-lg border border-white/5 bg-card/[0.03] px-2 py-1.5">
              <p className="text-sm font-bold text-foreground">
                {formatCurrencyShort(profile!.valorEstimadoMedio)}
              </p>
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground/60">
                valor médio estimado
              </p>
            </div>
          </div>

          {/* Métricas comportamentais */}
          <div className="space-y-0">
            <MetricRow
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
              label="Efetiva as compras"
              description={
                profile!.amostraTerminal > 0
                  ? `${profile!.amostraTerminal} licitações encerradas avaliadas`
                  : "Sem licitações encerradas na base"
              }
              value={
                profile!.taxaEfetivacao != null
                  ? `${profile!.taxaEfetivacao}%`
                  : "—"
              }
              tone={efetivacaoTone}
            />
            <MetricRow
              icon={<AlertTriangle className="h-3.5 w-3.5" />}
              label="Cancela / deserta"
              description="Publica mas não conclui a compra"
              value={
                profile!.taxaFrustracao != null
                  ? `${profile!.taxaFrustracao}%`
                  : "—"
              }
              tone={frustracaoTone}
            />
            <MetricRow
              icon={<Eye className="h-3.5 w-3.5" />}
              label="Transparência dos itens"
              description="Licitações com itens detalhados"
              value={
                profile!.taxaTransparencia != null
                  ? `${profile!.taxaTransparencia}%`
                  : "—"
              }
              tone={transparenciaTone}
            />
            <MetricRow
              icon={<CalendarClock className="h-3.5 w-3.5" />}
              label="Última licitação"
              description={`${profile!.totalLicitacoes} licitações conhecidas`}
              value={formatDateShort(profile!.ultimaLicitacaoEm)}
              tone="neutral"
            />
          </div>
        </>
      )}
    </section>
  );
}
