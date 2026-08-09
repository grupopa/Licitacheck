"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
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

  const fetchPriceIntelligence = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/radar/opportunity/price-intelligence?numeroControlePncp=${encodeURIComponent(numeroControlePncp)}`,
        { credentials: "include", signal }
      );

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? "Falha ao consultar precos historicos.");
      }

      const data: PriceIntelligenceResult = await response.json();
      setResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Erro ao estimar orcamento.");
    } finally {
      setLoading(false);
    }
  }, [numeroControlePncp]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPriceIntelligence(controller.signal);
    return () => controller.abort();
  }, [fetchPriceIntelligence]);

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-muted p-5">
        <div className="flex items-center gap-3 animate-pulse">
          <div className="w-10 h-10 rounded-full bg-muted" />
          <div className="space-y-2 flex-1">
            <div className="h-4 w-44 bg-muted rounded" />
            <div className="h-3 w-28 bg-muted rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !result) {
    return (
      <div className="rounded-xl border border-border bg-muted p-5">
        <div className="flex items-center gap-3 text-muted-foreground">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <p className="text-sm">Nao foi possivel estimar o orcamento provavel neste momento.</p>
        </div>
      </div>
    );
  }

  if (!result) return null;

  const scopedRows = [
    result.scopeBenchmarks.sameUnit,
    result.scopeBenchmarks.sameAgency,
    result.scopeBenchmarks.sameCity,
    result.scopeBenchmarks.sameUf
  ].filter((row): row is NonNullable<PriceIntelligenceResult["scopeBenchmarks"]["sameUnit"]> => Boolean(row));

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
    ALTA: "text-emerald-700 bg-emerald-50",
    MEDIA: "text-amber-700 bg-amber-50",
    BAIXA: "text-orange-700 bg-orange-400/10",
    INSUFICIENTE: "text-muted-foreground bg-muted"
  }[result.confidence];

  const statusLabel =
    result.status === "confidential"
      ? "Orcamento sigiloso"
      : result.status === "has_estimate"
        ? "Valor estimado informado"
        : "Valor estimado não informado";

  if (result.recordCount < 3 && result.confidence === "INSUFICIENTE") {
    return (
      <div className="rounded-xl border border-border bg-muted p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-300/10 flex items-center justify-center shrink-0">
            <Banknote className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <h3 className="font-semibold text-sm text-foreground">Orcamento Provavel</h3>
            <p className="text-sm text-muted-foreground mt-0.5">{statusLabel}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground mt-3 leading-relaxed">
          Nao ha base historica suficiente para estimar o orcamento provavel com seguranca.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-muted overflow-hidden">
      <div className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-400/10 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-foreground">Orcamento Provavel</h3>
              <p className="text-sm text-muted-foreground mt-0.5">{statusLabel}</p>
            </div>
          </div>
          <span className={cn("text-sm font-medium px-2.5 py-1 rounded-full", confidenceColor)}>
            {confidenceLabel}
          </span>
        </div>

        {result.probableUnitPrice && (
          <div className="mt-4">
            <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" />
              Preco medio por item (referencia)
            </p>
            <div className="bg-muted rounded-lg p-3 border border-border/50">
              <p className="text-2xl font-bold text-foreground">
                {formatBRL(result.probableUnitPrice)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Media de {result.totalRecordsUsed} compras similares
              </p>
            </div>
          </div>
        )}

        {!result.probableUnitPrice && result.probableTotalValue && (
          <div className="mt-4 bg-muted rounded-lg p-3">
            <p className="text-xs text-muted-foreground mb-1">Valor total estimado</p>
            <p className="text-2xl font-bold text-foreground mt-1">
              {formatBRL(result.probableTotalValue)}
            </p>
          </div>
        )}

        {result.probableUnitPrice && (
          <div className="mt-3 bg-amber-50 border border-amber-200/50 rounded-lg p-3">
            <p className="text-xs text-amber-700 leading-relaxed">
              Este valor e uma referencia media por item. Edital com multiplos itens pode ter valores diferentes para cada um. Consulte o detalle para precificar corretamente.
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
            <span className="text-muted-foreground">Base:</span>
            <span className="font-medium">
              {result.totalRecordsFound} registros
              {result.hasMixedSources && (
                <span className="text-sm text-muted-foreground ml-1">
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
            <span className="font-medium">{formatBRL(result.minPrice)}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Max:</span>
            <span className="font-medium">{formatBRL(result.maxPrice)}</span>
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

        {result.calculationScopeLabel && (
          <p className="mt-2 text-sm text-muted-foreground">
            Escopo: <span className="font-medium text-foreground">{result.calculationScopeLabel}</span>
          </p>
        )}

        {scopedRows.length > 0 && (
          <div className="mt-3 border-t border-border pt-3">
            <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Base historica por escopo
            </p>
            <div className="mt-2 space-y-2">
              {scopedRows.map((scope) => (
                <div key={scope.label} className="rounded-lg border border-border bg-muted px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{scope.label}</span>
                    <span className="text-sm text-muted-foreground">{scope.recordCount} reg.</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <span>Mediana: {formatBRL(scope.medianUnitPrice)}</span>
                    <span>Media: {formatBRL(scope.averageUnitPrice)}</span>
                    <span>Faixa: {formatBRL(scope.minUnitPrice)} a {formatBRL(scope.maxUnitPrice)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {(result.records.length > 0 || result.recordCount > 0) && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="mt-3 w-full flex items-center justify-center gap-1.5 text-sm text-primary hover:text-primary py-2 rounded-lg hover:bg-neutral-100 transition-colors"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-4 h-4" />
                Ocultar base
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
  // Keep table controls client-side for audit workflows.
  const [columnSize, setColumnSize] = useState<"compacto" | "normal" | "amplo" | "inspecao">("normal");
  const [wrapText, setWrapText] = useState(false);
  const displayRecords = records.filter(hasDisplayableValue);

  const presetColumnWidths = useMemo(() => ({
    compacto: {
      agency: 150,
      item: 190,
      supplier: 150,
      reason: 160
    },
    normal: {
      agency: 230,
      item: 320,
      supplier: 220,
      reason: 250
    },
    amplo: {
      agency: 320,
      item: 520,
      supplier: 320,
      reason: 340
    },
    inspecao: {
      agency: 420,
      item: 760,
      supplier: 420,
      reason: 420
    }
  }), []);

  type ResizableColumnKey = keyof typeof presetColumnWidths.normal;

  const [manualWidths, setManualWidths] = useState<Record<ResizableColumnKey, number>>(presetColumnWidths.normal);

  useEffect(() => {
    setManualWidths(presetColumnWidths[columnSize]);
  }, [columnSize, presetColumnWidths]);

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

  const startResize = (column: ResizableColumnKey, event: React.PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();

    const initialX = event.clientX;
    const initialWidth = manualWidths[column];

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onPointerMove = (moveEvent: PointerEvent) => {
      const deltaX = moveEvent.clientX - initialX;
      const nextWidth = Math.max(120, Math.round(initialWidth + deltaX));
      setManualWidths((previous) => ({ ...previous, [column]: nextWidth }));
    };

    const stopResize = () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stopResize);
      window.removeEventListener("pointercancel", stopResize);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", stopResize);
    window.addEventListener("pointercancel", stopResize);
  };

  const getResizableColumnStyle = (column: ResizableColumnKey) => {
    const width = manualWidths[column];
    return {
      width: `${width}px`,
      minWidth: `${width}px`,
      maxWidth: `${width}px`
    };
  };

  const tableMinWidth = Math.max(
    1420,
    manualWidths.agency +
      manualWidths.item +
      manualWidths.supplier +
      manualWidths.reason +
      860
  );

  const textBehavior = wrapText ? "whitespace-normal break-words" : "truncate";

  const states = records
    .map((record) => String(record.state ?? "").trim().toUpperCase())
    .filter((value) => value.length === 2);
  const stateCounts = states.reduce<Record<string, number>>((acc, state) => {
    acc[state] = (acc[state] ?? 0) + 1;
    return acc;
  }, {});
  const predominantState = Object.entries(stateCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return (
    <div className="border-t border-border overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-3 py-2">
        <div className="inline-flex items-center gap-0.5 rounded-md border border-border bg-muted p-0.5 text-sm">
          <button
            type="button"
            onClick={() => setColumnSize("compacto")}
            className={cn(
              "rounded px-2 py-1 transition-colors",
              columnSize === "compacto" ? "bg-blue-600 text-white" : "text-muted-foreground hover:bg-muted"
            )}
          >
            Compacto
          </button>
          <button
            type="button"
            onClick={() => setColumnSize("normal")}
            className={cn(
              "rounded px-2 py-1 transition-colors",
              columnSize === "normal" ? "bg-blue-600 text-white" : "text-muted-foreground hover:bg-muted"
            )}
          >
            Normal
          </button>
          <button
            type="button"
            onClick={() => setColumnSize("amplo")}
            className={cn(
              "rounded px-2 py-1 transition-colors",
              columnSize === "amplo" ? "bg-blue-600 text-white" : "text-muted-foreground hover:bg-muted"
            )}
          >
            Amplo
          </button>
          <button
            type="button"
            onClick={() => setColumnSize("inspecao")}
            className={cn(
              "rounded px-2 py-1 transition-colors",
              columnSize === "inspecao" ? "bg-blue-600 text-white" : "text-muted-foreground hover:bg-muted"
            )}
          >
            Inspecao
          </button>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={wrapText}
            onChange={(event) => setWrapText(event.target.checked)}
            className="h-4 w-4 rounded border-border"
          />
          Texto completo
        </label>

        <p className="w-full text-sm text-muted-foreground sm:w-auto">
          Inspecao + texto completo para conferir sem truncamento.
        </p>

        {predominantState ? (
          <p className="w-full text-sm text-muted-foreground sm:w-auto">
            UF predominante: <span className="font-semibold text-foreground">{predominantState}</span>
          </p>
        ) : null}

        <p className="w-full text-sm text-muted-foreground sm:w-auto">
          {displayRecords.length} de {records.length} registros com valor.
        </p>
      </div>

      {displayRecords.length === 0 ? (
        <div className="px-4 py-6 text-sm text-muted-foreground text-center">
          Nenhum registro da base historica possui valor informado.
        </div>
      ) : (
      <table className="w-full text-sm" style={{ minWidth: `${tableMinWidth}px` }}>
        <thead>
          <tr className="bg-muted text-left">
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap">Data</th>
            <th className="p-2.5 font-medium text-muted-foreground">Fonte</th>
            <th className="relative p-2.5 pr-3 font-medium text-muted-foreground whitespace-nowrap" style={getResizableColumnStyle("agency")}>
              Orgao
              <span
                role="separator"
                aria-label="Redimensionar coluna Orgao"
                onPointerDown={(event) => startResize("agency", event)}
                className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize touch-none select-none"
              />
            </th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap">UF</th>
            <th className="relative p-2.5 pr-3 font-medium text-muted-foreground" style={getResizableColumnStyle("item")}>
              Item
              <span
                role="separator"
                aria-label="Redimensionar coluna Item"
                onPointerDown={(event) => startResize("item", event)}
                className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize touch-none select-none"
              />
            </th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap text-right">Valor unit.</th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap text-right">Valor total</th>
            <th className="relative p-2.5 pr-3 font-medium text-muted-foreground" style={getResizableColumnStyle("supplier")}>
              Fornecedor
              <span
                role="separator"
                aria-label="Redimensionar coluna Fornecedor"
                onPointerDown={(event) => startResize("supplier", event)}
                className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize touch-none select-none"
              />
            </th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap text-center">Usado</th>
            <th className="relative p-2.5 pr-3 font-medium text-muted-foreground" style={getResizableColumnStyle("reason")}>
              Motivo
              <span
                role="separator"
                aria-label="Redimensionar coluna Motivo"
                onPointerDown={(event) => startResize("reason", event)}
                className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize touch-none select-none"
              />
            </th>
            <th className="p-2.5 font-medium text-muted-foreground whitespace-nowrap">Link</th>
          </tr>
        </thead>
        <tbody>
          {displayRecords.map((record, index) => (
            <tr
              key={record.id ?? record.pncpControlNumber ?? index}
              className={cn(
                "border-b border-border transition-colors",
                record.usedInCalculation === false ? "bg-amber-300/5" : "hover:bg-muted"
              )}
            >
              <td className="p-2.5 whitespace-nowrap text-muted-foreground">
                {formatDate(record.homologationDate ?? record.publicationDate)}
              </td>
              <td className="p-2.5 whitespace-nowrap">
                <span className={cn(
                  "text-sm font-medium px-1.5 py-0.5 rounded",
                  record.source === "PNCP" ? "text-primary bg-blue-400/10" :
                  record.source === "COMPRAS_GOV" ? "text-emerald-700 bg-emerald-50" :
                  "text-muted-foreground bg-muted"
                )}>
                  {record.source === "COMPRAS_GOV" ? "ComprasGov" : record.source}
                </span>
              </td>
              <td className={cn("p-2.5", textBehavior)} style={getResizableColumnStyle("agency")} title={record.agencyName ?? undefined}>
                {record.agencyName ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap">
                {record.state ? (
                  <span
                    className={cn(
                      "inline-flex items-center rounded px-1.5 py-0.5 text-sm font-medium",
                      predominantState && record.state.toUpperCase() !== predominantState
                        ? "bg-amber-300/10 text-amber-700"
                        : "bg-muted text-muted-foreground"
                    )}
                    title={
                      predominantState && record.state.toUpperCase() !== predominantState
                        ? `UF divergente da base predominante (${predominantState})`
                        : undefined
                    }
                  >
                    {record.state.toUpperCase()}
                  </span>
                ) : (
                  "-"
                )}
              </td>
              <td className={cn("p-2.5", textBehavior)} style={getResizableColumnStyle("item")} title={record.itemDescription ?? undefined}>
                {record.itemDescription ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap text-right font-medium">
                {formatBRL(record.homologatedUnitValue)}
              </td>
              <td className="p-2.5 whitespace-nowrap text-right">
                {formatBRL(record.totalValue)}
              </td>
              <td className={cn("p-2.5", textBehavior)} style={getResizableColumnStyle("supplier")} title={record.supplierName ?? undefined}>
                {record.supplierName ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap text-center">
                {record.usedInCalculation === true ? (
                  <span className="text-emerald-600 text-sm font-medium">Sim</span>
                ) : record.usedInCalculation === false ? (
                  <span className="text-amber-600 text-sm font-medium">Nao</span>
                ) : (
                  <span className="text-muted-foreground text-sm">-</span>
                )}
              </td>
              <td className={cn("p-2.5 text-sm text-muted-foreground", textBehavior)} style={getResizableColumnStyle("reason")}>
                {record.rejectionReason ?? "-"}
              </td>
              <td className="p-2.5 whitespace-nowrap">
                {normalizeHistoricalSourceUrl(record.sourceUrl, record.pncpControlNumber) ? (
                  <a
                    href={normalizeHistoricalSourceUrl(record.sourceUrl, record.pncpControlNumber) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:text-primary"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
    </div>
  );
}

function hasDisplayableValue(record: HistoricalPriceResult) {
  return [record.homologatedUnitValue, record.estimatedUnitValue, record.totalValue].some(
    (value) => typeof value === "number" && Number.isFinite(value) && value > 0
  );
}

function normalizeHistoricalSourceUrl(sourceUrl: string | null, pncpControlNumber: string | null) {
  const parsed = parsePncpControlNumber(pncpControlNumber);
  const canonicalPncpUrl = parsed
    ? `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.ano}/${parsed.sequencial}`
    : null;

  const raw = (sourceUrl ?? "").trim();
  if (!raw) {
    return canonicalPncpUrl;
  }

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : (/^pncp\.gov\.br\//i.test(raw) ? `https://${raw}` : raw);

  const appComprasPattern = withProtocol.match(/pncp\.gov\.br\/app\/compras\/(\d{14})\/(\d{4})\/(\d+)/i);
  if (appComprasPattern) {
    return `https://pncp.gov.br/app/editais/${appComprasPattern[1]}/${appComprasPattern[2]}/${appComprasPattern[3]}`;
  }

  const comprasPattern = withProtocol.match(/pncp\.gov\.br\/compras\/(\d{14})\/(\d{4})\/(\d+)/i);
  if (comprasPattern) {
    return `https://pncp.gov.br/app/editais/${comprasPattern[1]}/${comprasPattern[2]}/${comprasPattern[3]}`;
  }

  const comprasPathPattern = withProtocol.match(/(?:\/app)?\/compras\/(\d{14})\/(\d{4})\/(\d+)/i);
  if (comprasPathPattern) {
    return `https://pncp.gov.br/app/editais/${comprasPathPattern[1]}/${comprasPathPattern[2]}/${comprasPathPattern[3]}`;
  }

  if (/pncp\.gov\.br\/app\/editais/i.test(withProtocol)) {
    return withProtocol;
  }

  if (/pncp\.gov\.br\/compras/i.test(withProtocol) || /\/compras\//i.test(withProtocol)) {
    return canonicalPncpUrl ?? withProtocol;
  }

  if (withProtocol.startsWith("/") && /\/compras\//i.test(withProtocol)) {
    return canonicalPncpUrl ?? `https://pncp.gov.br${withProtocol}`;
  }

  if (withProtocol.startsWith("/")) {
    return `https://pncp.gov.br${withProtocol}`;
  }

  return withProtocol;
}

function parsePncpControlNumber(value: string | null) {
  const clean = String(value ?? "").trim();
  if (!clean) return null;

  let match = clean.match(/^(\d+)-(\d+)-(\d+)$/);
  if (match) {
    return { cnpj: match[1], ano: match[2], sequencial: match[3] };
  }

  match = clean.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (match) {
    return { cnpj: match[1], ano: match[3], sequencial: match[2] };
  }

  return null;
}
