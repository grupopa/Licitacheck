/**
 * Componente de Inteligência de Concorrentes
 *
 * Permite buscar e analisar concorrentes por CNPJ:
 * - Histórico de contratos
 * - Dependência do governo
 * - Setores de atuação
 * - Sanções (CEIS/CNEP/TCU)
 * - Comparativo entre concorrentes
 */

"use client";

import { useState } from "react";
import { Search, Building2, AlertTriangle, TrendingUp, FileX, Loader2 } from "lucide-react";

interface CompetitorData {
  perfil: {
    cnpj: string;
    razao_social?: string;
    nome_fantasia?: string;
  };
  dependencia_score: number;
  dependencia_nivel: "BAIXA" | "MEDIA" | "ALTA" | "CRITICA";
  contratos_recentes: number;
  valor_total_contratos: number;
  setores_primarios: string[];
  ultimo_contrato?: {
    orgao: string;
    objeto: string;
    valor: number;
    data_inicio: string;
  };
  resumo_estrategico: string;
  alertas: string[];
  sancoes?: {
    ceis?: { status: "LIMPO" | "COM_SANCAO"; detalhes?: string };
    cnef?: { status: "LIMPO" | "COM_SANCAO"; detalhes?: string };
    tcu?: { status: "LIMPO" | "COM_SANCAO"; detalhes?: string };
  };
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

const formatCnpj = (cnpj: string) =>
  cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");

const nivelColors: Record<string, string> = {
  BAIXA: "bg-green-500/20 text-green-300 border-green-500/30",
  MEDIA: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
  ALTA: "bg-orange-500/20 text-orange-300 border-orange-500/30",
  CRITICA: "bg-red-500/20 text-red-300 border-red-500/30",
};

export function CompetitorIntelligence() {
  const [cnpj, setCnpj] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CompetitorData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async () => {
    const cnpjLimpo = cnpj.replace(/\D/g, "");
    if (cnpjLimpo.length !== 14) {
      setError("CNPJ inválido. Digite os 14 dígitos.");
      return;
    }

    setLoading(true);
    setError(null);
    setData(null);

    try {
      const res = await fetch(`/api/radar/competitor-intel?cnpj=${cnpjLimpo}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Erro ao buscar concorrente");
      }
      const json = await res.json();
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro desconhecido");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Busca */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Digite o CNPJ do concorrente (00.000.000/0000-00)"
            value={cnpj}
            onChange={(e) => setCnpj(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className="w-full pl-10 pr-3 py-2 rounded-lg border border-white/10 bg-card/[0.06] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <button
          onClick={handleSearch}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-sm font-medium flex items-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          {loading ? "Buscando..." : "Analisar"}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 text-sm">
          {error}
        </div>
      )}

      {data && (
        <div className="space-y-4">
          {/* Cabeçalho */}
          <div className="rounded-lg border border-white/10 bg-card/[0.04] p-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold">
                  {data.perfil.razao_social ?? data.perfil.nome_fantasia ?? "Empresa"}
                </h3>
                <p className="text-sm text-muted-foreground font-mono">
                  CNPJ: {formatCnpj(data.perfil.cnpj)}
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border ${nivelColors[data.dependencia_nivel]}`}
              >
                Dependência: {data.dependencia_nivel} ({data.dependencia_score}%)
              </span>
            </div>
          </div>

          {/* Métricas */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <MetricCard
              icon={<FileX className="w-4 h-4" />}
              label="Contratos (12m)"
              value={String(data.contratos_recentes)}
            />
            <MetricCard
              icon={<TrendingUp className="w-4 h-4" />}
              label="Valor Total"
              value={formatCurrency(data.valor_total_contratos)}
            />
            <MetricCard
              icon={<Building2 className="w-4 h-4" />}
              label="Setores"
              value={data.setores_primarios.length > 0 ? data.setores_primarios.join(", ") : "N/A"}
            />
            <MetricCard
              icon={<AlertTriangle className="w-4 h-4" />}
              label="Sanções"
              value={
                data.sancoes
                  ? Object.values(data.sancoes).some((s) => s?.status === "COM_SANCAO")
                    ? "⚠️ Com sanção"
                    : "✅ Limpo"
                  : "Verificando..."
              }
            />
          </div>

          {/* Resumo estratégico */}
          <div className="rounded-lg border border-white/10 bg-card/[0.04] p-4">
            <h4 className="text-sm font-semibold mb-2">📊 Resumo Estratégico</h4>
            <p className="text-sm text-muted-foreground">{data.resumo_estrategico}</p>
          </div>

          {/* Alertas */}
          {data.alertas.length > 0 && (
            <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-4">
              <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-yellow-400" />
                Alertas
              </h4>
              <ul className="space-y-1">
                {data.alertas.map((alerta, i) => (
                  <li key={i} className="text-sm text-yellow-100">
                    {alerta}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Último contrato */}
          {data.ultimo_contrato && (
            <div className="rounded-lg border border-white/10 bg-card/[0.04] p-4">
              <h4 className="text-sm font-semibold mb-2">📋 Último Contrato</h4>
              <div className="space-y-1 text-sm">
                <p>
                  <span className="text-muted-foreground">Órgão:</span> {data.ultimo_contrato.orgao}
                </p>
                <p>
                  <span className="text-muted-foreground">Objeto:</span> {data.ultimo_contrato.objeto}
                </p>
                <p>
                  <span className="text-muted-foreground">Valor:</span> {formatCurrency(data.ultimo_contrato.valor)}
                </p>
                <p>
                  <span className="text-muted-foreground">Data:</span>{" "}
                  {new Date(data.ultimo_contrato.data_inicio).toLocaleDateString("pt-BR")}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-card/[0.04] p-3">
      <div className="flex items-center gap-2 text-muted-foreground mb-1">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-base font-semibold truncate" title={value}>
        {value}
      </p>
    </div>
  );
}