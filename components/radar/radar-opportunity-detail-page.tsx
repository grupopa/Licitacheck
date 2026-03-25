"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { normalizeSafeExternalUrl } from "@/lib/security/url";

type RadarOpportunity = {
  numeroControlePncp: string;
  procurementNumber: string | null;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectSummary: string;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  pncpUrl: string;
  processUrl: string | null;
};

export function RadarOpportunityDetailPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [isImporting, startImportTransition] = useTransition();
  const [item, setItem] = useState<RadarOpportunity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const controlNumber = useMemo(
    () => (searchParams.get("controle") ?? "").trim(),
    [searchParams]
  );

  useEffect(() => {
    let active = true;

    async function loadDetail() {
      if (!controlNumber) {
        if (active) {
          setItem(null);
          setError("Numero de controle PNCP nao informado para abrir o detalhe.");
        }
        return;
      }

      setIsLoading(true);
      setError(null);
      setImportError(null);

      try {
        const params = new URLSearchParams({
          numeroControlePncp: controlNumber
        });
        const result = await fetch(`/api/radar/opportunity?${params.toString()}`, {
          method: "GET",
          cache: "no-store"
        });
        const payload = (await result.json().catch(() => null)) as
          | (RadarOpportunity & { error?: string })
          | null;

        if (!result.ok) {
          if (active) {
            setItem(null);
            setError(payload?.error ?? "Falha ao carregar detalhes desta oportunidade.");
          }
          return;
        }

        if (active) {
          setItem(payload as RadarOpportunity);
        }
      } catch {
        if (active) {
          setItem(null);
          setError("Falha de comunicacao ao carregar o detalhe da oportunidade.");
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadDetail();

    return () => {
      active = false;
    };
  }, [controlNumber]);

  function handleImport() {
    if (!item) {
      return;
    }

    setImportError(null);
    startImportTransition(async () => {
      try {
        const result = await fetch("/api/radar/import", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            numeroControlePncp: item.numeroControlePncp
          })
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as { error?: string } | null;
          setImportError(payload?.error ?? "Falha ao importar oportunidade.");
          return;
        }

        const payload = (await result.json()) as { analysisId: string };
        router.push(`/analyses/${payload.analysisId}`);
        router.refresh();
      } catch {
        setImportError("Falha de comunicacao ao importar oportunidade.");
      }
    });
  }

  const safePncpUrl = normalizeSafeExternalUrl(item?.pncpUrl ?? null);
  const safeProcessUrl = normalizeSafeExternalUrl(item?.processUrl ?? null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" className="gap-2" onClick={() => router.push("/radar")}>
          <ArrowLeft className="h-4 w-4" />
          Voltar para lista
        </Button>
        {controlNumber ? (
          <p className="text-xs font-medium text-muted-foreground">Controle: {controlNumber}</p>
        ) : null}
      </div>

      <Card className="surface-strong">
        <CardHeader className="pb-3">
          <p className="panel-label">Detalhe do edital</p>
          <CardTitle className="mt-1 text-2xl">
            {item ? formatRadarEditalTitle(item) : "Detalhe da oportunidade"}
          </CardTitle>
          {item ? (
            <p className="mt-1 text-sm text-muted-foreground">{item.modality ?? "Modalidade nao informada"}</p>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-4">
          {isLoading ? (
            <div className="workspace-note flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando dados detalhados do edital...
            </div>
          ) : null}

          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          {importError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {importError}
            </div>
          ) : null}

          {item ? (
            <>
              <p className="text-base font-semibold text-slate-900">{item.agency}</p>

              <p className="whitespace-pre-wrap text-sm leading-7 text-slate-700">
                {item.objectSummary || "Objeto nao informado no retorno publico."}
              </p>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <MiniMeta label="Local" value={formatLocation(item.city, item.uf)} />
                <MiniMeta label="Abertura" value={formatCompactDate(item.openingAt)} />
                <MiniMeta label="Encerramento" value={formatCompactDate(item.closingAt)} />
                <MiniMeta label="Publicacao" value={formatCompactDate(item.publishedAt)} />
                <MiniMeta label="Valor" value={formatCurrency(item.estimatedValue)} />
                <MiniMeta label="Status" value={item.status ?? "Nao informado"} />
              </div>

              <div className="rounded-[14px] border border-border/70 bg-secondary/15 px-3 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Controle PNCP
                </p>
                <p className="mt-1 break-all text-sm text-slate-800">{item.numeroControlePncp}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                {safePncpUrl ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={safePncpUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                      Portal oficial
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                ) : null}

                {safeProcessUrl ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={safeProcessUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                      Processo
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                ) : null}

                <Button type="button" size="sm" className="ml-auto gap-1.5" disabled={isImporting} onClick={handleImport}>
                  {isImporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                  Analisar
                </Button>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function MiniMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] border border-border/70 bg-secondary/25 px-2.5 py-2">
      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 line-clamp-1 break-all text-[13px] text-slate-800">{value}</p>
    </div>
  );
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0
  }).format(value);
}

function formatCompactDate(value: string | null) {
  if (!value) {
    return "Sem data";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Sem data";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function formatLocation(city: string | null, uf: string | null) {
  if (city && uf) {
    return `${city}/${uf}`;
  }

  if (city) {
    return city;
  }

  if (uf) {
    return uf;
  }

  return "Sem local";
}

function formatRadarEditalTitle(item: {
  procurementNumber: string | null;
  numeroControlePncp: string;
}) {
  const normalizedNumber = normalizeProcurementNumber(item.procurementNumber);
  const yearFromControl = extractYearFromControl(item.numeroControlePncp);

  if (normalizedNumber?.includes("/")) {
    return `Edital nº ${normalizedNumber}`;
  }

  if (normalizedNumber && yearFromControl) {
    return `Edital nº ${normalizedNumber}/${yearFromControl}`;
  }

  if (normalizedNumber) {
    return `Edital nº ${normalizedNumber}`;
  }

  const sequencialFromControl = extractSequencialFromControl(item.numeroControlePncp);
  if (sequencialFromControl && yearFromControl) {
    return `Edital nº ${sequencialFromControl}/${yearFromControl}`;
  }

  return `Controle ${item.numeroControlePncp}`;
}

function normalizeProcurementNumber(value: string | null) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  const withYear = trimmed.match(/(\d{1,8})\s*\/\s*(\d{4})/);

  if (withYear?.[1] && withYear[2]) {
    return `${Number(withYear[1])}/${withYear[2]}`;
  }

  const digits = trimmed.match(/\d+/g)?.join("");
  if (!digits) {
    return null;
  }

  return String(Number(digits));
}

function extractYearFromControl(controlNumber: string) {
  const match = controlNumber.match(/\/(\d{4})$/);
  return match?.[1] ?? null;
}

function extractSequencialFromControl(controlNumber: string) {
  const match = controlNumber.match(/-\d+-(\d+)\/\d{4}$/);

  if (!match?.[1]) {
    return null;
  }

  return String(Number(match[1]));
}

