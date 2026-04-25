"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  FileSearch,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PricingReferenceOption = {
  analysisId: string;
  caseName: string;
  agency: string;
  estimatedTotalValueCents: number | null;
};

type PriceSourceGroup =
  | "MANUAL_QUOTE"
  | "RETAIL_INTERNET"
  | "COMPRASGOV"
  | "PNCP_PUBLIC"
  | "INTERNAL_HISTORY";

type PricingJobSummary = {
  id: string;
  status: "QUEUED" | "PROCESSING" | "RETRY" | "COMPLETED" | "FAILED";
  lastError: string | null;
  updatedAt: string;
};

type PriceSuggestionGroupView = {
  id: string;
  sourceGroup: PriceSourceGroup;
  lowestPriceCents: number | null;
  highestPriceCents: number | null;
  averagePriceCents: number | null;
  medianPriceCents: number | null;
  recommendedPriceCents: number | null;
  confidence: number;
  purpose: string | null;
  limitations: string | null;
  referencesCount: number;
};

type BidPricingScenarioView = {
  id: string;
  sourceGroup: PriceSourceGroup;
  decisionStatus:
    | "CAN_COMPETE"
    | "COMPETITIVE_WITH_CAUTION"
    | "NOT_RECOMMENDED"
    | "INSUFFICIENT_DATA";
  confidence: number;
  chosenPriceCents: number | null;
  estimatedMarginPercent: number | null;
  summary: string | null;
  limitations: string | null;
};

type EditalItemPricingView = {
  id: string;
  itemNumber: string | null;
  description: string;
  unit: string | null;
  quantity: number | null;
  referenceUnitPriceCents: number | null;
  referenceTotalPriceCents: number | null;
  suggestionGroups: PriceSuggestionGroupView[];
  scenarios: BidPricingScenarioView[];
};

type PricingStatusPayload = {
  ok: boolean;
  pricing: {
    job: PricingJobSummary;
    analysis: {
      id: string;
      caseName: string;
      agency: string;
      editalNumber: string;
    };
    items: EditalItemPricingView[];
  };
};

type PriceReferenceView = {
  id: string;
  sourceGroup: PriceSourceGroup;
  title: string;
  priceCents: number;
  seller: string | null;
  url: string | null;
  confidence: number;
  accepted: boolean;
  score: number | null;
  reasons: string[];
};

const SOURCE_LABELS: Record<PriceSourceGroup, string> = {
  MANUAL_QUOTE: "Base de custo",
  RETAIL_INTERNET: "Internet / fornecedores",
  COMPRASGOV: "Compras.gov",
  PNCP_PUBLIC: "PNCP",
  INTERNAL_HISTORY: "Histórico interno"
};

const SOURCE_HELPERS: Record<PriceSourceGroup, string> = {
  MANUAL_QUOTE: "Cotação real ou custo próprio informado pelo usuário.",
  RETAIL_INTERNET: "Google Shopping e Buscapé rodando somente no worker.",
  COMPRASGOV: "Pesquisa pública de preços do governo federal.",
  PNCP_PUBLIC: "Histórico de compras e valores públicos do PNCP.",
  INTERNAL_HISTORY: "Memória das suas propostas e cenários anteriores."
};

function formatCurrency(value: number | null) {
  if (value == null) {
    return "Sem dado";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2
  }).format(value / 100);
}

function formatPercent(value: number | null) {
  if (value == null || !Number.isFinite(value)) {
    return "Sem dado";
  }

  return `${Math.round(value)}%`;
}

function parseCurrencyToCents(value: string) {
  const normalized = value
    .replace(/[Rr]\$/g, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .replace(/[^0-9.]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

function jobIsRunning(job: PricingJobSummary | null) {
  return Boolean(job && ["QUEUED", "PROCESSING", "RETRY"].includes(job.status));
}

function jobIsRunningStatus(status: PricingJobSummary["status"]) {
  return ["QUEUED", "PROCESSING", "RETRY"].includes(status);
}

function readPayloadError(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string" && error.trim().length > 0) {
      return error;
    }
  }

  return fallback;
}

export function ToolPricingCalculator({
  references,
  initialAnalysisId
}: {
  references: PricingReferenceOption[];
  initialAnalysisId?: string;
}) {
  const [analysisId, setAnalysisId] = useState(
    initialAnalysisId && references.some((item) => item.analysisId === initialAnalysisId)
      ? initialAnalysisId
      : references[0]?.analysisId ?? ""
  );
  const [pricing, setPricing] = useState<PricingStatusPayload["pricing"] | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<PriceSourceGroup>("MANUAL_QUOTE");
  const [referencesOpenFor, setReferencesOpenFor] = useState<string | null>(null);
  const [priceReferences, setPriceReferences] = useState<PriceReferenceView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [quoteSupplier, setQuoteSupplier] = useState("");
  const [quotePrice, setQuotePrice] = useState("");
  const [isPending, startTransition] = useTransition();

  const selectedOption = references.find((item) => item.analysisId === analysisId) ?? null;
  const currentJob = pricing?.job ?? null;
  const currentJobId = currentJob?.id ?? null;
  const currentJobStatus = currentJob?.status ?? null;
  const selectedItem =
    pricing?.items.find((item) => item.id === selectedItemId) ?? pricing?.items[0] ?? null;

  useEffect(() => {
    setPricing(null);
    setSelectedItemId(null);
    setReferencesOpenFor(null);
    setPriceReferences([]);
    setError(null);
  }, [analysisId]);

  useEffect(() => {
    if (!pricing || selectedItemId) {
      return;
    }

    setSelectedItemId(pricing.items[0]?.id ?? null);
  }, [pricing, selectedItemId]);

  useEffect(() => {
    if (!currentJobId || !currentJobStatus || !jobIsRunningStatus(currentJobStatus)) {
      return;
    }

    const timer = window.setInterval(() => {
      void loadJob(currentJobId);
    }, 3500);

    return () => window.clearInterval(timer);
  }, [currentJobId, currentJobStatus]);

  const scenarioBySource = useMemo(() => {
    const entries =
      selectedItem?.scenarios.map((scenario) => [scenario.sourceGroup, scenario] as const) ?? [];
    return new Map<PriceSourceGroup, BidPricingScenarioView>(entries);
  }, [selectedItem]);

  async function loadJob(jobId: string) {
    const response = await fetch(`/api/pricing/jobs/${jobId}`);
    const payload = (await response.json().catch(() => null)) as
      | PricingStatusPayload
      | { error?: string }
      | null;

    if (!response.ok || !payload || !("pricing" in payload)) {
      throw new Error(payload && "error" in payload ? payload.error : "Falha ao carregar pricing.");
    }

    setPricing(payload.pricing);
    setSelectedItemId((current) =>
      current && payload.pricing.items.some((item) => item.id === current)
        ? current
        : payload.pricing.items[0]?.id ?? null
    );
  }

  function createJob(force = false) {
    if (!analysisId) {
      return;
    }

    startTransition(async () => {
      setError(null);
      try {
        const response = await fetch("/api/pricing/jobs", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            analysisId,
            force
          })
        });
        const payload = (await response.json().catch(() => null)) as
          | { ok: true; job: PricingJobSummary }
          | { error?: string }
          | null;

        if (!response.ok || !payload || !("job" in payload)) {
          throw new Error(readPayloadError(payload, "Falha ao iniciar inteligência de preços."));
        }

        await loadJob(payload.job.id);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Falha ao iniciar pricing.");
      }
    });
  }

  function openReferences(itemId: string) {
    startTransition(async () => {
      setError(null);
      try {
        const response = await fetch(`/api/pricing/items/${itemId}/references`);
        const payload = (await response.json().catch(() => null)) as
          | { ok: true; references: PriceReferenceView[] }
          | { error?: string }
          | null;

        if (!response.ok || !payload || !("references" in payload)) {
          throw new Error(readPayloadError(payload, "Falha ao carregar referências."));
        }

        setReferencesOpenFor(itemId);
        setPriceReferences(payload.references);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Falha ao carregar referências.");
      }
    });
  }

  function addSupplierQuote() {
    if (!selectedItem || !quoteSupplier.trim() || parseCurrencyToCents(quotePrice) <= 0) {
      setError("Informe fornecedor e preço unitário da cotação.");
      return;
    }

    startTransition(async () => {
      setError(null);
      try {
        const response = await fetch("/api/pricing/supplier-quotes", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            editalItemId: selectedItem.id,
            supplierName: quoteSupplier,
            quotedUnitPriceCents: parseCurrencyToCents(quotePrice),
            quantity: selectedItem.quantity
          })
        });
        const payload = (await response.json().catch(() => null)) as
          | { ok: true; result: { job: PricingJobSummary } }
          | { error?: string }
          | null;

        if (!response.ok || !payload || !("result" in payload)) {
          throw new Error(readPayloadError(payload, "Falha ao adicionar cotação."));
        }

        setQuoteSupplier("");
        setQuotePrice("");
        await loadJob(payload.result.job.id);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Falha ao adicionar cotação.");
      }
    });
  }

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-[#D8E0EE] bg-white dark:border-[#1F2F4A] dark:bg-[#0B1328]">
        <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)] lg:items-start xl:p-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#2563EB] dark:text-[#7DD3FC]">
              Inteligência de preços
            </p>
            <h2 className="mt-2 max-w-3xl text-2xl font-semibold tracking-tight text-[#0B1220] dark:text-white">
              Comparador multi-fonte para formar proposta
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-[#526173] dark:text-[#9FB0C9]">
              O web só cria e acompanha jobs. Pesquisa na internet, PNCP, Compras.gov e matching
              pesado rodam no worker.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <HeroMiniStat icon={FileSearch} label="Itens" value={pricing ? String(pricing.items.length) : "Aguardando"} />
              <HeroMiniStat icon={Database} label="Fontes" value="5 bases" />
              <HeroMiniStat icon={TrendingUp} label="Status" value={currentJob?.status ?? "Pronto"} />
            </div>
          </div>

          <div className="rounded-2xl border border-[#D8E0EE] bg-[#F8FAFC] p-3 dark:border-[#24324F] dark:bg-[#111C31]">
            <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
              Oportunidade
            </label>
            <select
              value={analysisId}
              onChange={(event) => setAnalysisId(event.target.value)}
              className="mt-2 h-11 w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none transition-colors focus:border-[#2563EB] dark:border-[#2B3A55] dark:bg-[#0B1328] dark:text-[#E2E8F0]"
            >
              {references.length === 0 ? (
                <option value="">Sem oportunidades analisadas</option>
              ) : (
                references.map((item) => (
                  <option key={item.analysisId} value={item.analysisId}>
                    {item.caseName}
                  </option>
                ))
              )}
            </select>
            {selectedOption ? (
              <div className="mt-3 grid gap-2 text-xs">
                <MiniStat label="Edital" value={selectedOption.caseName} />
                <MiniStat label="Órgão" value={selectedOption.agency} />
                <MiniStat
                  label="Valor de referência"
                  value={formatCurrency(selectedOption.estimatedTotalValueCents)}
                />
              </div>
            ) : null}
            <Button
              type="button"
              disabled={!analysisId || isPending}
              onClick={() => createJob(Boolean(pricing))}
              className="mt-3 h-11 w-full gap-2 rounded-xl bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
            >
              {isPending || jobIsRunning(currentJob) ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : pricing ? (
                <RefreshCw className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {pricing ? "Reprocessar" : "Gerar inteligência"}
            </Button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="rounded-xl border border-[#FCA5A5] bg-[#FFF1F2] px-4 py-3 text-sm text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#3A1015] dark:text-[#FECACA]">
          {error}
        </div>
      ) : null}

      {currentJob ? <JobBanner job={currentJob} /> : null}

      {!pricing ? (
        <EmptyPricingState />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="rounded-xl border border-[#D8E0EE] bg-white p-3 dark:border-[#1F2F4A] dark:bg-[#0B1328]">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#64748B] dark:text-[#94A3B8]">
              Itens do edital
            </p>
            <div className="mt-3 max-h-[520px] space-y-2 overflow-y-auto pr-1">
              {pricing.items.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] px-3 py-4 text-sm text-[#64748B] dark:border-[#2B3A55]">
                  Nenhum item estruturado foi encontrado. O worker tentou PNCP e fallback do edital.
                </p>
              ) : (
                pricing.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedItemId(item.id)}
                    className={cn(
                      "w-full rounded-lg border px-3 py-3 text-left text-sm transition-colors",
                      selectedItem?.id === item.id
                        ? "border-[#2563EB] bg-[#EFF6FF] text-[#0B1220] dark:border-[#38BDF8] dark:bg-[#0F2740] dark:text-white"
                        : "border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC] dark:border-[#22324D] dark:bg-[#111C31] dark:text-[#CBD5E1] dark:hover:bg-[#14213A]"
                    )}
                  >
                    <span className="block text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
                      Item {item.itemNumber ?? "-"} · {item.quantity ?? "qtd.?"} {item.unit ?? ""}
                    </span>
                    <span className="mt-1 line-clamp-3 block font-semibold">{item.description}</span>
                  </button>
                ))
              )}
            </div>
          </aside>

          <main className="min-w-0 space-y-5 overflow-hidden">
            {selectedItem ? (
              <>
                <section className="rounded-xl border border-[#D8E0EE] bg-white p-4 dark:border-[#1F2F4A] dark:bg-[#0B1328]">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#64748B] dark:text-[#94A3B8]">
                        Item {selectedItem.itemNumber ?? "-"}
                      </p>
                      <h3 className="mt-2 text-lg font-semibold text-[#0B1220] dark:text-white">
                        {selectedItem.description}
                      </h3>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openReferences(selectedItem.id)}
                      disabled={isPending}
                      className="gap-2"
                    >
                      <Search className="h-4 w-4" />
                      Ver referências
                    </Button>
                  </div>
                </section>

                <section className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-5">
                  {(["MANUAL_QUOTE", "RETAIL_INTERNET", "COMPRASGOV", "PNCP_PUBLIC", "INTERNAL_HISTORY"] as PriceSourceGroup[]).map(
                    (sourceGroup) => {
                      const group = selectedItem.suggestionGroups.find(
                        (item) => item.sourceGroup === sourceGroup
                      );
                      const scenario = scenarioBySource.get(sourceGroup) ?? null;

                      return (
                        <SourceGroupCard
                          key={sourceGroup}
                          sourceGroup={sourceGroup}
                          group={group}
                          scenario={scenario}
                          selected={selectedGroup === sourceGroup}
                          onSelect={() => setSelectedGroup(sourceGroup)}
                          onReferences={() => openReferences(selectedItem.id)}
                        />
                      );
                    }
                  )}
                </section>

                <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
                  <DecisionScenario
                    scenario={scenarioBySource.get(selectedGroup) ?? null}
                    group={
                      selectedItem.suggestionGroups.find((item) => item.sourceGroup === selectedGroup) ??
                      null
                    }
                    sourceGroup={selectedGroup}
                  />

                  <div className="rounded-xl border border-[#D8E0EE] bg-white p-4 dark:border-[#1F2F4A] dark:bg-[#0B1328]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#64748B] dark:text-[#94A3B8]">
                      Adicionar cotação
                    </p>
                    <div className="mt-3 space-y-3">
                      <Input
                        value={quoteSupplier}
                        onChange={(event) => setQuoteSupplier(event.target.value)}
                        placeholder="Fornecedor"
                      />
                      <Input
                        value={quotePrice}
                        onChange={(event) => setQuotePrice(event.target.value)}
                        inputMode="decimal"
                        placeholder="Preço unitário, ex: 1250,00"
                      />
                      <Button
                        type="button"
                        disabled={isPending}
                        onClick={addSupplierQuote}
                        className="w-full gap-2 bg-[#16A34A] text-white hover:bg-[#15803D]"
                      >
                        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                        Salvar e reprocessar
                      </Button>
                    </div>
                  </div>
                </section>

                {referencesOpenFor === selectedItem.id ? (
                  <ReferencesPanel references={priceReferences} />
                ) : null}
              </>
            ) : null}
          </main>
        </div>
      )}
    </div>
  );
}

function EmptyPricingState() {
  return (
    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-5 py-8 text-center dark:border-[#2B3A55] dark:bg-[#0B1328]">
      <Sparkles className="mx-auto h-6 w-6 text-[#2563EB] dark:text-[#7DD3FC]" />
      <p className="mt-3 text-sm font-semibold text-[#0F172A] dark:text-white">
        Escolha uma oportunidade e gere a inteligência de preços.
      </p>
      <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
        A busca pesada roda no worker e esta tela apenas acompanha o resultado.
      </p>
    </div>
  );
}

function HeroMiniStat({
  icon: Icon,
  label,
  value
}: {
  icon: typeof FileSearch;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-[#D8E0EE] bg-[#F8FAFC] px-3 py-3 dark:border-[#24324F] dark:bg-[#111C31]">
      <div className="flex items-center gap-2 text-[#64748B] dark:text-[#94A3B8]">
        <Icon className="h-4 w-4" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em]">
          {label}
        </span>
      </div>
      <p className="mt-2 truncate text-sm font-semibold text-[#0B1220] dark:text-white">
        {value}
      </p>
    </div>
  );
}

function JobBanner({ job }: { job: PricingJobSummary }) {
  const running = jobIsRunning(job);
  const failed = job.status === "FAILED";

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
        failed
          ? "border-[#FCA5A5] bg-[#FFF1F2] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#3A1015] dark:text-[#FECACA]"
          : running
            ? "border-[#93C5FD] bg-[#EFF6FF] text-[#1E3A8A] dark:border-[#1E40AF] dark:bg-[#0F2740] dark:text-[#BFDBFE]"
            : "border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#14532D] dark:bg-[#0F2A1A] dark:text-[#BBF7D0]"
      )}
    >
      <div className="flex items-center gap-2">
        {running ? <Loader2 className="h-4 w-4 animate-spin" /> : failed ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
        <span>
          {running
            ? "Worker processando as fontes de preço."
            : failed
              ? job.lastError ?? "Job de pricing falhou."
              : "Inteligência de preços concluída."}
        </span>
      </div>
      <span className="text-xs opacity-75">{job.status}</span>
    </div>
  );
}

function SourceGroupCard({
  sourceGroup,
  group,
  scenario,
  selected,
  onSelect,
  onReferences
}: {
  sourceGroup: PriceSourceGroup;
  group: PriceSuggestionGroupView | undefined;
  scenario: BidPricingScenarioView | null;
  selected: boolean;
  onSelect: () => void;
  onReferences: () => void;
}) {
  return (
    <article
      className={cn(
        "rounded-xl border bg-white p-3 dark:bg-[#0B1328]",
        selected
          ? "border-[#2563EB] ring-2 ring-[#2563EB]/15 dark:border-[#38BDF8]"
          : "border-[#D8E0EE] dark:border-[#1F2F4A]"
      )}
    >
      <p className="text-xs font-semibold text-[#0B1220] dark:text-white">{SOURCE_LABELS[sourceGroup]}</p>
      <p className="mt-1 min-h-10 text-xs leading-5 text-[#64748B] dark:text-[#94A3B8]">
        {SOURCE_HELPERS[sourceGroup]}
      </p>
      <div className="mt-3 space-y-2 text-sm">
        <MetricLine label="Média" value={formatCurrency(group?.averagePriceCents ?? null)} />
        <MetricLine label="Mediana" value={formatCurrency(group?.medianPriceCents ?? null)} />
        <MetricLine label="Menor" value={formatCurrency(group?.lowestPriceCents ?? null)} />
        <MetricLine label="Maior" value={formatCurrency(group?.highestPriceCents ?? null)} />
        <MetricLine label="Sugestão" value={formatCurrency(group?.recommendedPriceCents ?? null)} strong />
        <MetricLine label="Confiança" value={`${Math.round((group?.confidence ?? scenario?.confidence ?? 0) * 100)}%`} />
      </div>
      <div className="mt-3 grid gap-2">
        <Button type="button" size="sm" onClick={onSelect} className="h-8 bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
          Usar esta base
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onReferences} className="h-8">
          Ver referências
        </Button>
      </div>
    </article>
  );
}

function DecisionScenario({
  scenario,
  group,
  sourceGroup
}: {
  scenario: BidPricingScenarioView | null;
  group: PriceSuggestionGroupView | null;
  sourceGroup: PriceSourceGroup;
}) {
  const decisionClass =
    scenario?.decisionStatus === "CAN_COMPETE"
      ? "text-[#15803D] dark:text-[#86EFAC]"
      : scenario?.decisionStatus === "NOT_RECOMMENDED"
        ? "text-[#BE123C] dark:text-[#FDA4AF]"
        : "text-[#B45309] dark:text-[#FCD34D]";

  return (
    <section className="rounded-xl border border-[#D8E0EE] bg-white p-4 dark:border-[#1F2F4A] dark:bg-[#0B1328]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#64748B] dark:text-[#94A3B8]">
        Cenário selecionado
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <MiniStat label="Base" value={SOURCE_LABELS[sourceGroup]} />
        <MiniStat label="Preço escolhido" value={formatCurrency(scenario?.chosenPriceCents ?? null)} />
        <MiniStat label="Margem estimada" value={formatPercent(scenario?.estimatedMarginPercent ?? null)} />
        <MiniStat label="Referências" value={String(group?.referencesCount ?? 0)} />
      </div>
      <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 dark:border-[#22324D] dark:bg-[#111C31]">
        <p className={cn("text-sm font-semibold", decisionClass)}>
          {scenario?.decisionStatus ?? "INSUFFICIENT_DATA"}
        </p>
        <p className="mt-2 text-sm leading-6 text-[#334155] dark:text-[#CBD5E1]">
          {scenario?.summary ??
            "Ainda não há dados suficientes para uma recomendação forte. Adicione cotação ou aguarde o worker finalizar."}
        </p>
        <p className="mt-2 text-xs leading-5 text-[#64748B] dark:text-[#94A3B8]">
          {scenario?.limitations ?? group?.limitations ?? "Sempre confira escopo, frete, impostos e prazo antes de enviar proposta."}
        </p>
      </div>
    </section>
  );
}

function ReferencesPanel({ references }: { references: PriceReferenceView[] }) {
  return (
    <section className="rounded-xl border border-[#D8E0EE] bg-white p-4 dark:border-[#1F2F4A] dark:bg-[#0B1328]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#64748B] dark:text-[#94A3B8]">
        Referências capturadas
      </p>
      <div className="mt-3 space-y-2">
        {references.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#CBD5E1] px-3 py-4 text-sm text-[#64748B] dark:border-[#2B3A55]">
            Nenhuma referência persistida para este item ainda.
          </p>
        ) : (
          references.map((reference) => (
            <article
              key={reference.id}
              className="rounded-lg border border-[#E2E8F0] px-3 py-3 text-sm dark:border-[#22324D]"
            >
              <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                <div>
                  <p className="font-semibold text-[#0B1220] dark:text-white">{reference.title}</p>
                  <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {SOURCE_LABELS[reference.sourceGroup]} · {reference.seller ?? "Fornecedor não informado"} · Score {reference.score ?? "-"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#0B1220] dark:text-white">
                    {formatCurrency(reference.priceCents)}
                  </span>
                  {reference.url ? (
                    <a
                      href={reference.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-md border border-[#CBD5E1] p-1.5 text-[#2563EB] hover:bg-[#EFF6FF] dark:border-[#2B3A55] dark:text-[#7DD3FC]"
                      aria-label="Abrir referência"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : null}
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}

function MetricLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">{label}</span>
      <span className={cn("text-xs text-[#0B1220] dark:text-white", strong && "font-semibold")}>{value}</span>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 dark:border-[#22324D] dark:bg-[#111C31]">
      <p className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
        {label}
      </p>
      <p className="mt-1 truncate text-sm font-semibold text-[#0B1220] dark:text-white">{value}</p>
    </div>
  );
}
