"use client";

import { useState, useEffect, useCallback } from "react";
import {
  TrendingUp,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  ExternalLink,
  Banknote,
  BarChart3,
  Building2,
  MapPin,
  Calendar,
  Hash
} from "lucide-react";

import { cn } from "@/lib/utils";
import type {
  PriceIntelligenceResult,
  HistoricalPriceResult,
  PriceIntelligenceSearchTerms
} from "@/server/services/radar/price-intelligence-service";

type Props = {
  numeroControlePncp: string;
};

export function PriceIntelligenceCard({ numeroControlePncp }: Props) {
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [result, setResult] = useState<PriceIntelligenceResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchPriceIntelligence = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/radar/opportunity/price-intelligence?numeroControlePncp=${encodeURIComponent(numeroControlePncp)}`,
        { credentials: "include" }
      );

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? "Falha ao consultar precos historicos.");
      }

      const data: PriceIntelligenceResult = await response.json();
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao estimar orcamento.");
    } finally {
      setLoading(false);
    }
  }, [numeroControlePncp]);

  useEffect(() => {
    fetchPriceIntelligence();
  }, [fetchPriceIntelligence]);

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-3 animate-pulse">
          <div className="w-10 h-10 rounded-full bg-muted" />
          <div className="space-y-2 flex-1">
            <div className="h-4 w-48 bg-muted rounded" />
            <div className="h-3 w-32 bg-muted rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !result) {
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-3 text-muted-foreground">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <p className="text-sm">Nao foi possivel estimar o orcamento provavel neste momento.</p>
        </div>
      </div>
    );
  }

  if (!result) return null;

  const formatBRL = (value: number | null) => {
    if (value == null) return "-";
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 2
    }).format(value);
  };

  const confidenceLabel = {
    ALTA: "Estimativa solida",
    MEDIA: "Estimativa razoavel",
    BAIXA: "Estimativa limitada",
    INSUFICIENTE: "Dados insuficientes"
  }[result.confidence];

  const confidenceColor = {
    ALTA: "text-emerald-600 bg-emerald-50",
    MEDIA: "text-amber-600 bg-amber-50",
    BAIXA: "text-orange-600 bg-orange-50",
    INSUFICIENTE: "text-muted-foreground bg-muted"
  }[result.confidence];

  const statusLabel =
    result.status === "confidential"
      ? "Orcamento sigiloso"
      : result.status === "has_estimate"
        ? "Valor estimado informado"
        : "Valor estimado nao informado";

  if (result.recordCount < 3 && result.confidence === "INSUFICIENTE") {
    return (
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
            <Banknote className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">Orcamento Provavel</h3>
            <p className="text-xs text-muted-foreground mt-0.5">{statusLabel}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
          Nao ha base historica suficiente para estimar o orcamento provavel com seguranca.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h3 className="font-semibold text-sm">Orcamento Provavel</h3>
              <p className="text-xs text-muted-foreground mt-0.5">{statusLabel}</p>
            </div>
          </div>
          <span className={cn("text-xs font-medium px-2.5 py-1 rounded-full", confidenceColor)}>
            {confidenceLabel}
          </span>
        </div>

        {result.probableUnitPrice && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="bg-muted/50 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">Preco unitario provavel</p>
              <p className="text-lg font-bold text-foreground mt-0.5">
                {formatBRL(result.probableUnitPrice)}
              </p>
            </div>
            <div className="bg-muted/50 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">Valor total provavel</p>
              <p className="text-lg font-bold text-foreground mt-0.5">
                {formatBRL(result.probableTotalValue)}
              </p>
            </div>
          </div>
        )}

        {!result.probableUnitPrice && result.probableTotalValue && (
          <div className="mt-4 bg-muted/50 rounded-lg p-3">
            <p className="text-xs text-muted-foreground">Valor total provavel</p>
            <p className="text-lg font-bold text-foreground mt-0.5">
              {formatBRL(result.probableTotalValue)}
            </p>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Mediana:</span>
            <span className="font-medium">{formatBRL(result.medianPrice)}</span>
          </div>
          <div className="flex items-center gap-2">
            <Hash className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Base historica:</span>
            <span className="font-medium">
              {result.totalRecordsFound} registros
              {result.hasMixedSources && (
                <span className="text-xs text-muted-foreground ml-1">
                  ({Object.entries(result.sourceBreakdown).map(([source, stats]) =>
                    `${source}: ${stats.total}`
                  ).join(", ")})
                </span>
              )}
            </span>
          </div>
          {result.totalRecordsUsed > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Usados:</span>
              <span className="font-medium text-emerald-600">{result.totalRecordsUsed}</span>
            </div>
          )}
          {result.totalRecordsRejected > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Descartados:</span>
              <span className="font-medium text-amber-600">{result.totalRecordsRejected}</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Min:</span>
            <span className="font-medium text-sm">{formatBRL(result.minPrice)}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Max:</span>
            <span className="font-medium text-sm">{formatBRL(result.maxPrice)}</span>
          </div>
        </div>

        {result.lastSimilarPurchase && (
          <div className="mt-3 pt-3 border-t border-border">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Melhor orgao: {result.bestMatchingAgency ?? "-"}</span>
            </div>
            {result.bestSupplier && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                <span className="ml-6">Fornecedor: {result.bestSupplier}</span>
              </div>
            )}
          </div>
        )}

        {result.summary && (
          <p className="mt-3 text-sm text-muted-foreground leading-relaxed border-t border-border pt-3">
            {result.summary}
          </p>
        )}

        {(result.records.length > 0 || result.recordCount > 0) && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="mt-3 w-full flex items-center justify-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 py-2 rounded-lg hover:bg-blue-50 transition-colors"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-4 h-4" />
                Ocultar base da estimativa
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" />
                Ver base da estimativa
              </>
            )}
          </button>
        )}
      </div>

      {expanded && result.records.length > 0 && (
        <PriceIntelligenceTable records={result.records} />
      )}
    </div>
  );
}

function PriceIntelligenceTable({ records }: { records: HistoricalPriceResult[] }) {
  const formatBRL = (value: number | null) => {
    if (value == null) return "-";
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 2
    }).format(value);
  };

  const formatDate = (date: string | null) => {
    if (!date) return "-";
    return new Date(date).toLocaleDateString("pt-BR");
  };

  return (
    <div className="border-t border-border overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-muted/50 text-left">
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap">Data</th>
            <th className="p-2.5 font-medium text-muted-foreground">Fonte</th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap">Orgao</th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap">UF</th>
            <th className="p-2.5 font-medium text-muted-foreground">Item</th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap text-right">Valor unit.</th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap text-right">Valor total</th>
            <th className="p-2.5 font-medium text-muted-foreground">Fornecedor</th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap text-center">Usado</th>
            <th className="p-2.5 font-medium text-muted-foreground">Motivo</th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap">Link</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record, index) => (
            <tr
              key={record.id ?? record.pncpControlNumber ?? index}
              className={cn(
                "border-b border-border transition-colors",
                record.usedInCalculation === false ? "bg-amber-50/30" : "hover:bg-muted/30"
              )}
            >
              <td className="p-2.5 whitespace-nowrap text-muted-foreground">
                {formatDate(record.homologationDate ?? record.publicationDate)}
              </td>
              <td className="p-2.5 whitespace-nowrap">
                <span className={cn(
                  "text-xs font-medium px-1.5 py-0.5 rounded",
                  record.source === "PNCP" ? "text-blue-600 bg-blue-50" :
                  record.source === "COMPRAS_GOV" ? "text-emerald-600 bg-emerald-50" :
                  "text-muted-foreground bg-muted"
                )}>
                  {record.source === "COMPRAS_GOV" ? "ComprasGov" : record.source}
                </span>
              </td>
              <td className="p-2.5 max-w-[140px] truncate" title={record.agencyName ?? undefined}>
                {record.agencyName ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap">{record.state ?? "-"}</td>
              <td className="p-2.5 max-w-[180px] truncate" title={record.itemDescription ?? undefined}>
                {record.itemDescription ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap text-right font-medium">
                {formatBRL(record.homologatedUnitValue)}
              </td>
              <td className="p-2.5 whitespace-nowrap text-right">
                {formatBRL(record.totalValue)}
              </td>
              <td className="p-2.5 max-w-[120px] truncate" title={record.supplierName ?? undefined}>
                {record.supplierName ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap text-center">
                {record.usedInCalculation === true ? (
                  <span className="text-emerald-600 text-xs font-medium">Sim</span>
                ) : record.usedInCalculation === false ? (
                  <span className="text-amber-600 text-xs font-medium">Nao</span>
                ) : (
                  <span className="text-muted-foreground text-xs">-</span>
                )}
              </td>
              <td className="p-2.5 max-w-[160px] text-xs text-muted-foreground">
                {record.rejectionReason ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap">
                {record.sourceUrl ? (
                  <a
                    href={record.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
