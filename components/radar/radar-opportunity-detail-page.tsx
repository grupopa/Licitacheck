"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ExternalLink, Loader2, Sparkles } from "lucide-react";

import { AnalysisProgressModal } from "@/components/shared/analysis-progress-modal";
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
  items: RadarOpportunityItem[];
  summary: {
    itemsCount: number;
    totalEstimatedItemsValue: number | null;
    itemsWithPublishedResult: number;
    averageReferenceUnitValue: number | null;
  };
  documents: RadarOpportunityDocument[];
  warnings: string[];
};

type RadarOpportunityItem = {
  itemNumber: number | null;
  description: string;
  additionalInfo: string | null;
  quantity: number | null;
  unit: string | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  judgmentCriteria: string | null;
  status: string | null;
  hasPublishedResult: boolean;
  reference: {
    resultCount: number;
    suppliersCount: number;
    averageUnitValue: number | null;
    minimumUnitValue: number | null;
    maximumUnitValue: number | null;
    latestResultAt: string | null;
  } | null;
};

type RadarOpportunityDocument = {
  title: string;
  type: string | null;
  url: string;
};

type DetailImportStage =
  | "importing"
  | "preparing"
  | "generating"
  | "finalizing"
  | "success"
  | "error";

const detailImportSteps: Array<{
  stage: Exclude<DetailImportStage, "error" | "success">;
  label: string;
}> = [
  { stage: "importing", label: "Importando licitacao para o pipeline" },
  { stage: "preparing", label: "Consolidando metadados e documentos" },
  { stage: "generating", label: "Gerando analise com IA" },
  { stage: "finalizing", label: "Finalizando e abrindo relatorio" }
];
const detailImportAiTimeoutMs = 45_000;

export function RadarOpportunityDetailPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [isImporting, startImportTransition] = useTransition();
  const [item, setItem] = useState<RadarOpportunity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importExperience, setImportExperience] = useState<{
    title: string;
    stage: DetailImportStage;
  } | null>(null);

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
          credentials: "include"
        });
        const payload = (await result.json().catch(() => null)) as
          | (RadarOpportunity & { error?: string })
          | null;

        if (!result.ok) {
          if (active) {
            if (result.status === 401) {
              router.push("/login");
              return;
            }

            setItem(null);
            setError(
              payload?.error
                ? `${payload.error} (HTTP ${result.status})`
                : `Falha ao carregar detalhes desta licitacao. (HTTP ${result.status})`
            );
          }
          return;
        }

        if (active) {
          setItem(payload as RadarOpportunity);
        }
      } catch {
        if (active) {
          setItem(null);
          setError("Falha de comunicacao ao carregar o detalhe da licitacao.");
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
  }, [controlNumber, router]);

  function handleImport() {
    if (!item) {
      return;
    }

    setImportError(null);
    setImportExperience({
      title: formatRadarEditalTitle(item),
      stage: "importing"
    });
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
          setImportError(payload?.error ?? "Falha ao importar licitacao.");
          setImportExperience((current) =>
            current
              ? {
                  ...current,
                  stage: "error"
                }
              : null
          );
          return;
        }

        const payload = (await result.json()) as { analysisId: string; asyncProcessing?: boolean };
        setImportExperience((current) =>
          current
            ? {
                ...current,
                stage: "preparing"
              }
            : null
        );
        if (payload.asyncProcessing) {
          setImportExperience((current) =>
            current
              ? {
                  ...current,
                  stage: "success"
                }
              : null
          );
          router.push(`/opportunities/${payload.analysisId}`);
          router.refresh();
          return;
        }
        await pause(280);
        setImportExperience((current) =>
          current
            ? {
                ...current,
                stage: "generating"
              }
            : null
        );
        const aiController = new AbortController();
        const aiTimeout = window.setTimeout(() => {
          aiController.abort();
        }, detailImportAiTimeoutMs);

        let aiResult: Response;
        try {
          aiResult = await fetch(`/api/analyses/${payload.analysisId}/generate-ai-report`, {
            method: "POST",
            signal: aiController.signal
          });
        } catch (fetchError) {
          if (fetchError instanceof DOMException && fetchError.name === "AbortError") {
            setImportError(
              "A IA demorou mais que o esperado. A licitacao foi importada e voce pode gerar o relatorio novamente na tela de detalhes."
            );
          } else {
            setImportError(
              "Licitacao importada, mas houve falha de comunicacao ao gerar o relatorio IA."
            );
          }
          setImportExperience((current) =>
            current
              ? {
                  ...current,
                  stage: "error"
                }
              : null
          );
          router.push(`/opportunities/${payload.analysisId}`);
          router.refresh();
          return;
        } finally {
          window.clearTimeout(aiTimeout);
        }

        if (!aiResult.ok) {
          const aiPayload = (await aiResult.json().catch(() => null)) as { error?: string } | null;
          setImportError(
            aiPayload?.error ??
              "Licitacao importada, mas houve falha ao gerar o relatorio IA."
          );
          setImportExperience((current) =>
            current
              ? {
                  ...current,
                  stage: "error"
                }
              : null
          );
          router.push(`/opportunities/${payload.analysisId}`);
          router.refresh();
          return;
        }

        setImportExperience((current) =>
          current
            ? {
                ...current,
                stage: "finalizing"
              }
            : null
        );
        await pause(260);
        setImportExperience((current) =>
          current
            ? {
                ...current,
                stage: "success"
              }
            : null
        );
        router.push(`/opportunities/${payload.analysisId}/report`);
        router.refresh();
      } catch {
        setImportError("Falha de comunicacao ao importar e gerar relatorio IA.");
        setImportExperience((current) =>
          current
            ? {
                ...current,
                stage: "error"
              }
            : null
        );
      }
    });
  }

  const safePncpUrl = normalizeSafeExternalUrl(item?.pncpUrl ?? null);
  const safeProcessUrl = normalizeSafeExternalUrl(item?.processUrl ?? null);

  function handleBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }

    router.push("/radar");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" className="gap-2" onClick={handleBack}>
          <ArrowLeft className="h-4 w-4" />
          Voltar para lista
        </Button>
        {controlNumber ? (
          <p className="text-sm font-medium text-muted-foreground">Controle: {controlNumber}</p>
        ) : null}
      </div>

      <Card className="surface-strong">
        <CardHeader className="pb-3">
          <p className="panel-label">Detalhe do edital</p>
          <CardTitle className="mt-1 text-2xl">
            {item ? formatRadarEditalTitle(item) : "Detalhe da licitacao"}
          </CardTitle>
          {item ? (
            <p className="mt-1 text-base text-muted-foreground">{item.modality ?? "Modalidade nao informada"}</p>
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

              <p className="whitespace-pre-wrap text-base leading-7 text-slate-700">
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

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <MiniMeta label="Itens" value={formatInteger(item.summary.itemsCount)} />
                <MiniMeta
                  label="Valor total dos itens"
                  value={formatCurrency(item.summary.totalEstimatedItemsValue)}
                />
                <MiniMeta
                  label="Itens com resultado"
                  value={formatInteger(item.summary.itemsWithPublishedResult)}
                />
                <MiniMeta
                  label="Referencia unitaria media"
                  value={formatCurrency(item.summary.averageReferenceUnitValue)}
                />
              </div>

              {item.warnings.length > 0 ? (
                <div className="space-y-1 rounded-[12px] border border-amber-300/70 bg-amber-50 px-3 py-2">
                  {item.warnings.map((warning) => (
                    <p key={warning} className="text-sm text-amber-800">
                      {warning}
                    </p>
                  ))}
                </div>
              ) : null}

              <div className="rounded-[14px] border border-border/70 bg-secondary/15 px-3 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Controle PNCP
                </p>
                <p className="mt-1 break-all text-base text-slate-800">{item.numeroControlePncp}</p>
              </div>

              <section className="space-y-2 rounded-[14px] border border-border/70 bg-white/80 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">Itens e valores de referencia</h3>
                  <p className="text-sm text-muted-foreground">{item.items.length} item(ns)</p>
                </div>
                {item.items.length > 0 ? (
                  <div className="overflow-x-auto rounded-[12px] border border-border/70">
                    <table className="min-w-[980px] text-left text-sm">
                      <thead className="bg-secondary/20 text-xs uppercase tracking-[0.08em] text-muted-foreground">
                        <tr>
                          <th className="px-2 py-2">Item</th>
                          <th className="px-2 py-2">Descricao</th>
                          <th className="px-2 py-2">Qtd</th>
                          <th className="px-2 py-2">Unidade</th>
                          <th className="px-2 py-2">Valor unit.</th>
                          <th className="px-2 py-2">Valor total</th>
                          <th className="px-2 py-2">Referencia</th>
                        </tr>
                      </thead>
                      <tbody>
                        {item.items.map((entry, index) => (
                          <tr key={`${entry.itemNumber ?? "na"}-${index}`} className="border-t border-border/70 align-top">
                            <td className="px-2 py-2 font-medium text-slate-800">
                              {entry.itemNumber != null ? String(entry.itemNumber) : "-"}
                            </td>
                            <td className="px-2 py-2 text-slate-700">
                              <p className="line-clamp-2 max-w-[440px]">{entry.description}</p>
                              {entry.additionalInfo ? (
                                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                                  {entry.additionalInfo}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-2 py-2 text-slate-700">
                              {formatDecimal(entry.quantity)}
                            </td>
                            <td className="px-2 py-2 text-slate-700">{entry.unit ?? "-"}</td>
                            <td className="px-2 py-2 text-slate-700">
                              {formatCurrency(entry.estimatedUnitValue)}
                            </td>
                            <td className="px-2 py-2 text-slate-700">
                              {formatCurrency(entry.estimatedTotalValue)}
                            </td>
                            <td className="px-2 py-2 text-slate-700">
                              {formatReference(entry.reference)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-[10px] border border-border/70 bg-secondary/15 px-3 py-2 text-sm text-muted-foreground">
                    Nenhum item estruturado foi retornado pelo PNCP para este processo.
                  </div>
                )}
              </section>

              <section className="space-y-2 rounded-[14px] border border-border/70 bg-white/80 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">Downloads oficiais do edital</h3>
                  <p className="text-sm text-muted-foreground">{item.documents.length} arquivo(s)</p>
                </div>
                {item.documents.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {item.documents.map((document) => (
                      <div
                        key={document.url}
                        className="rounded-[10px] border border-border/70 bg-secondary/10 px-3 py-2 text-sm text-slate-800"
                      >
                        <p className="font-medium line-clamp-1">{document.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {document.type ?? "Documento"}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <a
                            href={document.url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border border-border/70 bg-white px-2 py-1 text-xs font-medium hover:bg-secondary/20"
                          >
                            Abrir
                          </a>
                          <a
                            href={document.url}
                            target="_blank"
                            rel="noreferrer"
                            download
                            className="rounded-md border border-border/70 bg-white px-2 py-1 text-xs font-medium hover:bg-secondary/20"
                          >
                            Baixar
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-[10px] border border-border/70 bg-secondary/15 px-3 py-2 text-sm text-muted-foreground">
                    Nenhum link publico de arquivo foi retornado pelo PNCP para este edital.
                  </div>
                )}
              </section>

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
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Gerar IA
                </Button>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
      {importExperience ? (
        <AnalysisProgressModal
          open
          title={
            importExperience.stage === "error"
              ? "Falha ao processar esta licitacao"
              : importExperience.stage === "success"
                ? "Relatorio pronto"
                : "Processando licitacao com IA"
          }
          subtitle={importExperience.title}
          steps={detailImportSteps.map((step) => step.label)}
          activeStep={resolveDetailImportStepIndex(importExperience.stage)}
          status={
            importExperience.stage === "error"
              ? "error"
              : importExperience.stage === "success"
                ? "success"
                : "running"
          }
          progressPercent={resolveDetailImportProgress(importExperience.stage)}
          errorMessage={importError ?? "Nao foi possivel concluir a analise agora. Tente novamente."}
          successMessage="Analise concluida com sucesso. Abrindo relatorio..."
          onClose={() => setImportExperience(null)}
          zIndexClassName="z-[90]"
        />
      ) : null}
    </div>
  );
}

function MiniMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] border border-border/70 bg-secondary/25 px-2.5 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 line-clamp-1 break-all text-base text-slate-800">{value}</p>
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
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatDecimal(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "-";
  }

  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatInteger(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "0";
  }

  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 0
  }).format(value);
}

function formatReference(
  reference: RadarOpportunityItem["reference"]
) {
  if (!reference) {
    return "Sem resultado publicado";
  }

  const average = formatCurrency(reference.averageUnitValue);
  const interval =
    reference.minimumUnitValue != null && reference.maximumUnitValue != null
      ? ` (faixa ${formatCurrency(reference.minimumUnitValue)} a ${formatCurrency(reference.maximumUnitValue)})`
      : "";

  if (reference.averageUnitValue != null) {
    return `${average}${interval} - ${reference.resultCount} resultado(s)`;
  }

  return `${reference.resultCount} resultado(s) sem valor unitario divulgado`;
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

function resolveDetailImportStepIndex(stage: DetailImportStage) {
  if (stage === "error") {
    return detailImportSteps.length - 1;
  }

  if (stage === "success") {
    return detailImportSteps.length;
  }

  const index = detailImportSteps.findIndex((step) => step.stage === stage);
  return index < 0 ? 0 : index;
}

function resolveDetailImportProgress(stage: DetailImportStage) {
  if (stage === "error" || stage === "success") {
    return 100;
  }

  const index = resolveDetailImportStepIndex(stage);
  const progressByIndex = [18, 42, 76, 100];
  return progressByIndex[index] ?? 18;
}

function pause(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
