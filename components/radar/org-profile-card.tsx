/**
 * OrgProfileCard
 *
 * Exibe o perfil de um órgão comprador via AI Lab:
 * gastos de 3 anos, principais categorias, total de contratos.
 */

"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Building,
  Loader2,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronDown,
  ChevronUp,
  BarChart3,
  Calendar,
  Banknote,
  MapPin,
} from "lucide-react";

interface OrgaoData {
  cnpj: string;
  anoAtual: number;
  gastosAnoAtual: number;
  gastosAnoAnterior: number;
  gastosDoisAnosAtras: number;
  totalContratos: number;
  valorMedioContrato: number;
  principaisCategorias: { funcao: string; valor: number }[];
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    notation: value >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: 2,
  }).format(value);

const formatCnpj = (cnpj: string) =>
  cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

function TrendIndicator({
  current,
  previous,
}: {
  current: number;
  previous: number;
}) {
  const diff = previous > 0 ? ((current - previous) / previous) * 100 : 0;
  const abs = Math.abs(diff);
  const Icon = diff > 2 ? TrendingUp : diff < -2 ? TrendingDown : Minus;
  const color =
    diff > 2 ? "text-green-400" : diff < -2 ? "text-red-400" : "text-muted-foreground";

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${color}`}>
      <Icon className="w-3 h-3" />
      {abs < 0.5 ? "estável" : `${abs.toFixed(1)}%`}
    </span>
  );
}

interface MetricCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: React.ReactNode;
}

function MetricCard({ icon, label, value, sub }: MetricCardProps) {
  return (
    <div className="rounded-lg border border-white/10 bg-card/[0.04] p-3">
      <div className="flex items-center gap-2 text-muted-foreground mb-1">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-base font-semibold">{value}</p>
      {sub && <div className="mt-0.5">{sub}</div>}
    </div>
  );
}

interface Props {
  cnpj: string;
  /** Se true, carrega automaticamente ao montar. Default: false (controle externo via reload). */
  autoLoad?: boolean;
  /** Força recarregamento quando muda. */
  reloadKey?: string | number;
}

export function OrgProfileCard({ cnpj, autoLoad = false, reloadKey }: Props) {
  const [loading, setLoading] = useState(autoLoad);
  const [data, setData] = useState<OrgaoData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    const limpo = cnpj.replace(/\D/g, "");
    if (limpo.length !== 14) {
      setError("CNPJ inválido.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(
        `/api/radar/org-intel?cnpj=${limpo}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Erro ao buscar perfil do órgão.");
      }
      const json: OrgaoData = await res.json();
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro desconhecido.");
    } finally {
      setLoading(false);
    }
  }, [cnpj]);

  useEffect(() => {
    if (autoLoad) void load();
  }, [autoLoad, load, reloadKey]);

  if (loading) {
    return (
      <div className="rounded-xl border border-white/10 bg-card/[0.04] p-4 animate-pulse space-y-3">
        <div className="h-5 w-40 bg-card/[0.06] rounded" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 bg-card/[0.06] rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4">
        <div className="flex items-center gap-2 text-red-300 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
        <button
          onClick={() => void load()}
          className="mt-2 text-xs text-red-400 hover:text-red-300 underline"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-3">
      {/* Cabeçalho */}
      <div className="rounded-lg border border-white/10 bg-card/[0.04] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-blue-500/20 flex items-center justify-center shrink-0">
              <Building className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-semibold">Perfil do Órgão</p>
              <p className="text-xs text-muted-foreground font-mono">
                CNPJ: {formatCnpj(data.cnpj)}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Contratos totais</p>
            <p className="text-lg font-bold">{data.totalContratos}</p>
          </div>
        </div>
      </div>

      {/* Métricas de gasto */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <MetricCard
          icon={<Banknote className="w-3.5 h-3.5" />}
          label={`Gasto ${data.anoAtual}`}
          value={formatCurrency(data.gastosAnoAtual)}
          sub={
            <TrendIndicator
              current={data.gastosAnoAtual}
              previous={data.gastosAnoAnterior}
            />
          }
        />
        <MetricCard
          icon={<BarChart3 className="w-3.5 h-3.5" />}
          label={`Gasto ${data.anoAtual - 1}`}
          value={formatCurrency(data.gastosAnoAnterior)}
          sub={
            <TrendIndicator
              current={data.gastosAnoAnterior}
              previous={data.gastosDoisAnosAtras}
            />
          }
        />
        <MetricCard
          icon={<Calendar className="w-3.5 h-3.5" />}
          label={`Gasto ${data.anoAtual - 2}`}
          value={formatCurrency(data.gastosDoisAnosAtras)}
        />
      </div>

      {/* Resumo de contratos */}
      <div className="rounded-lg border border-white/10 bg-card/[0.04] p-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Valor médio por contrato</p>
            <p className="text-base font-semibold">
              {formatCurrency(data.valorMedioContrato)}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <MapPin className="w-3 h-3" />
            <span>
              {formatCurrency(data.gastosAnoAtual + data.gastosAnoAnterior + data.gastosDoisAnosAtras)} total 3 anos
            </span>
          </div>
        </div>
      </div>

      {/* Principais categorias */}
      {data.principaisCategorias.length > 0 && (
        <div className="rounded-lg border border-white/10 bg-card/[0.04] p-4">
          <button
            onClick={() => setExpanded((v) => !v)}
            className="w-full flex items-center justify-between text-sm font-semibold mb-3"
          >
            <span>Principais categorias de gasto</span>
            {expanded ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            )}
          </button>

          <div className="space-y-2">
            {data.principaisCategorias
              .slice(0, expanded ? undefined : 5)
              .map((cat, i) => {
                const total = data.principaisCategorias.reduce(
                  (s, c) => s + c.valor,
                  0
                );
                const pct = total > 0 ? (cat.valor / total) * 100 : 0;
                return (
                  <div key={i}>
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="truncate flex-1 mr-2">{cat.funcao}</span>
                      <span className="text-muted-foreground shrink-0">
                        {formatCurrency(cat.valor)} ({pct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="h-1 rounded-full bg-white/5 overflow-hidden">
                      <div
                        className="h-full bg-blue-500/60 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
