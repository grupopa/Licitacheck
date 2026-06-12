"use client";

import { useCallback, useState } from "react";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";

type CatalogMatch = {
  itemCode: number;
  description: string;
  groupName: string | null;
  className: string | null;
  pdmName: string | null;
};

type PracticedPrice = {
  id: string;
  itemCode: number | null;
  description: string | null;
  detailedDescription: string | null;
  procurementObject: string | null;
  unitPrice: number | null;
  supplierName: string | null;
  supplierDocument: string | null;
  agency: string | null;
  state: string | null;
  city: string | null;
  purchaseDate: string | null;
  purchaseId: string | null;
};

type HomologatedAta = {
  id: string;
  ataNumber: string | null;
  ataControlNumber: string | null;
  purchaseControlNumber: string | null;
  itemCode: number | null;
  description: string | null;
  supplierName: string | null;
  supplierDocument: string | null;
  unitValue: number | null;
  totalValue: number | null;
  managerUnit: string | null;
  startDate: string | null;
  endDate: string | null;
};

type HomologatedSearchResponse = {
  ok?: boolean;
  source?: string;
  total?: number;
  catalogMatches?: CatalogMatch[];
  prices?: PracticedPrice[];
  homologatedAtas?: HomologatedAta[];
  stats?: {
    catalogItems: number;
    practicedPrices: number;
    homologatedAtas: number;
    suppliers: number;
    averageUnitPrice: number | null;
  };
  message?: string;
  error?: string;
  code?: string;
  details?: {
    redirectTo?: string;
  } | null;
};

function formatCurrencyValue(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "Não informado";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2
  }).format(value);
}

function formatDateValue(value: string | null) {
  if (!value) {
    return "Sem data";
  }

  return formatDate(value);
}

export function ToolHomologatedProcesses() {
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [catalogMatches, setCatalogMatches] = useState<CatalogMatch[]>([]);
  const [prices, setPrices] = useState<PracticedPrice[]>([]);
  const [atas, setAtas] = useState<HomologatedAta[]>([]);
  const [stats, setStats] = useState<{
    catalogItems: number;
    practicedPrices: number;
    homologatedAtas: number;
    suppliers: number;
    averageUnitPrice: number | null;
  }>({
    catalogItems: 0,
    practicedPrices: 0,
    homologatedAtas: 0,
    suppliers: 0,
    averageUnitPrice: null
  });

  const runSearch = useCallback(async (searchQuery: string, searchUf: string) => {
    if (searchQuery.trim().length < 3) {
      setError("Digite pelo menos 3 caracteres para buscar o produto.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setMessage(null);

    try {
      const params = new URLSearchParams();
      params.set("q", searchQuery.trim());
      if (searchUf.trim()) {
        params.set("uf", searchUf.trim().toUpperCase());
      }
      params.set("limit", "30");

      const response = await fetch(`/api/tools/homologated-processes?${params.toString()}`, {
        method: "GET",
        cache: "no-store"
      });
      const rawBody = await response.text();
      let payload: HomologatedSearchResponse | null = null;

      if (rawBody) {
        try {
          payload = JSON.parse(rawBody) as HomologatedSearchResponse;
        } catch {
          payload = null;
        }
      }

      if (!response.ok || !payload || !payload.ok) {
        if (payload?.code === "TRIAL_EXPIRED") {
          const redirectTo =
            typeof payload.details?.redirectTo === "string" && payload.details.redirectTo.length > 0
              ? payload.details.redirectTo
              : "/pricing?reason=trial-expired";
          window.location.href = redirectTo;
          return;
        }

        const defaultByStatus =
          response.status === 403
            ? "Acesso bloqueado para esta busca. Verifique seu plano ou periodo de teste."
            : "Falha ao consultar base oficial de precos e atas.";
        setError(payload?.error ?? defaultByStatus);
        return;
      }

      setCatalogMatches(Array.isArray(payload.catalogMatches) ? payload.catalogMatches : []);
      const nextPrices = Array.isArray(payload.prices) ? payload.prices : [];
      const nextAtas = Array.isArray(payload.homologatedAtas) ? payload.homologatedAtas : [];
      setPrices(nextPrices);
      setAtas(nextAtas);
      setStats(
        payload.stats ?? {
          catalogItems: Array.isArray(payload.catalogMatches) ? payload.catalogMatches.length : 0,
          practicedPrices: nextPrices.length,
          homologatedAtas: nextAtas.length,
          suppliers: 0,
          averageUnitPrice: null
        }
      );
      setTotal(typeof payload.total === "number" ? payload.total : nextPrices.length + nextAtas.length);
      setMessage(payload.message ?? null);
    } catch {
      setError("Falha de comunicacao ao consultar base homologada.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 dark:border-border dark:bg-background">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Busca oficial de precos e atas
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Informe um produto para consultar precos praticados e fornecedores com atas homologadas na API oficial do Compras.gov.br.
        </p>

        <div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_110px_auto]">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ex.: cadeira escritorio, toner 285A, codigo CATMAT"
          />
          <Input
            value={uf}
            onChange={(event) => setUf(event.target.value)}
            placeholder="UF"
            maxLength={2}
          />
          <Button onClick={() => void runSearch(query, uf)} disabled={isLoading}>
            <Search className="mr-2 h-4 w-4" />
            {isLoading ? "Buscando..." : "Buscar"}
          </Button>
        </div>

        <p className="mt-3 text-xs text-[#667085] dark:text-muted-foreground">
          Resultados encontrados: {total.toLocaleString("pt-BR")}
        </p>
        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-5">
          <MiniMetric label="Itens catalogo" value={String(stats.catalogItems)} />
          <MiniMetric label="Precos praticados" value={String(stats.practicedPrices)} />
          <MiniMetric label="Atas homologadas" value={String(stats.homologatedAtas)} />
          <MiniMetric label="Fornecedores" value={String(stats.suppliers)} />
          <MiniMetric
            label="Preco medio"
            value={formatCurrencyValue(stats.averageUnitPrice)}
          />
        </div>
        {message ? (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/30 px-3 py-2 text-sm text-[#1E40AF] dark:border-primary/40 dark:bg-primary/15 dark:text-primary-foreground">
            {message}
          </div>
        ) : null}
        {error ? (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
            {error}
          </div>
        ) : null}
      </div>

      {catalogMatches.length > 0 ? (
        <div className="rounded-xl border border-border bg-card p-4 dark:border-border dark:bg-background">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Itens de catalogo identificados
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {catalogMatches.map((item) => (
              <span
                key={item.itemCode}
                className="inline-flex rounded-full border border-[#CBD5E1] bg-background px-3 py-1 text-xs text-[#334155] dark:border-border dark:bg-card dark:text-muted-foreground"
              >
                {item.itemCode} - {item.description}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card dark:border-border dark:bg-background">
        <div className="border-b border-border px-4 py-3 dark:border-border">
          <p className="text-sm font-semibold text-foreground">Precos praticados</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-background text-left text-xs uppercase tracking-[0.14em] text-muted-foreground dark:bg-card dark:text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Descricao</th>
                <th className="px-3 py-2">Preco unit.</th>
                <th className="px-3 py-2">Fornecedor</th>
                <th className="px-3 py-2">Orgao</th>
                <th className="px-3 py-2">Data compra</th>
              </tr>
            </thead>
            <tbody>
              {prices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
                    Nenhum preco praticado encontrado para o filtro atual.
                  </td>
                </tr>
              ) : (
                prices.map((item) => (
                  <tr key={item.id} className="border-t border-border align-top dark:border-border">
                    <td className="px-3 py-2 text-foreground">
                      <p className="font-semibold">{item.itemCode ?? "-"}</p>
                      <p className="mt-1 text-xs text-[#667085] dark:text-muted-foreground">
                        {item.purchaseId ?? "Sem id compra"}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      <p className="line-clamp-3">
                        {item.description || item.procurementObject || "Descrição não informada"}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {formatCurrencyValue(item.unitPrice)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {item.supplierName || "Fornecedor não informado"}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {item.agency || "Órgão não informado"}
                      <p className="mt-1 text-xs text-[#667085] dark:text-muted-foreground">
                        {item.city || "Cidade"} / {item.state || "UF"}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {formatDateValue(item.purchaseDate)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card dark:border-border dark:bg-background">
        <div className="border-b border-border px-4 py-3 dark:border-border">
          <p className="text-sm font-semibold text-foreground">Atas homologadas</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-background text-left text-xs uppercase tracking-[0.14em] text-muted-foreground dark:bg-card dark:text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Ata</th>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Descricao</th>
                <th className="px-3 py-2">Fornecedor</th>
                <th className="px-3 py-2">Valor unit.</th>
                <th className="px-3 py-2">Vigencia final</th>
              </tr>
            </thead>
            <tbody>
              {atas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
                    Nenhuma ata homologada encontrada para os itens mapeados.
                  </td>
                </tr>
              ) : (
                atas.map((item) => (
                  <tr key={item.id} className="border-t border-border align-top dark:border-border">
                    <td className="px-3 py-2 text-foreground">
                      <p className="font-semibold">{item.ataNumber ?? "Sem numero"}</p>
                      <p className="mt-1 text-xs text-[#667085] dark:text-muted-foreground">
                        {item.ataControlNumber ?? item.purchaseControlNumber ?? "Sem controle PNCP"}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-foreground">{item.itemCode ?? "-"}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      <p className="line-clamp-3">{item.description || "Descrição não informada"}</p>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {item.supplierName || "Fornecedor não informado"}
                      <p className="mt-1 text-xs text-[#667085] dark:text-muted-foreground">
                        {item.supplierDocument || "-"}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-foreground">
                      {formatCurrencyValue(item.unitValue)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {formatDateValue(item.endDate)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2 dark:border-border dark:bg-card">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}
