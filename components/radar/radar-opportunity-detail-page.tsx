"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  DollarSign,
  ExternalLink,
  FileText,
  Gavel,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles
} from "lucide-react";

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
  { stage: "importing", label: "Abrindo o edital no seu painel" },
  { stage: "preparing", label: "Organizando documentos e dados" },
  { stage: "generating", label: "Identificando pontos importantes" },
  { stage: "finalizing", label: "Preparando sua análise" }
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
          setError("Número de controle PNCP não informado para abrir o detalhe.");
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
                : `Falha ao carregar os detalhes desta licitação. (HTTP ${result.status})`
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
          setError("Falha de comunicação ao carregar o detalhe da licitação.");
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
          setImportError(payload?.error ?? "Não foi possível salvar esta licitação.");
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
              "A análise demorou mais que o esperado. A licitação foi salva e você pode tentar novamente na tela de detalhes."
            );
          } else {
            setImportError(
              "Licitação salva, mas houve falha ao preparar a análise."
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
              "Licitação salva, mas houve falha ao preparar a análise."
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
        setImportError("Falha de comunicação ao salvar e analisar a licitação.");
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" className="gap-2" onClick={handleBack}>
          <ArrowLeft className="h-4 w-4" />
          Voltar para lista
        </Button>
        {controlNumber ? (
          <p className="text-sm font-medium text-[#94A3B8]">Controle: {controlNumber}</p>
        ) : null}
      </div>

      <Card className="overflow-hidden rounded-3xl border border-[#24324F] bg-[#0F172A] shadow-[0_30px_100px_-65px_rgba(15,23,42,0.95)]">
        <CardHeader className="border-b border-[#24324F] pb-5">
          <p className="panel-label">Detalhe do edital</p>
          <CardTitle className="mt-2 text-3xl text-[#F8FAFC]">
            {item ? formatRadarEditalTitle(item) : "Detalhe da licitação"}
          </CardTitle>
          {item ? (
            <p className="mt-2 text-base text-[#94A3B8]">{item.modality ?? "Modalidade não informada"}</p>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-5 p-5">
          {isLoading ? (
            <div className="flex items-center gap-2 rounded-2xl border border-blue-400/25 bg-blue-400/10 px-4 py-3 text-sm text-blue-100">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando os dados do edital...
            </div>
          ) : null}

          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          {importError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {importError}
            </div>
          ) : null}

          {item ? (
            <>
              <section className="grid gap-4 lg:grid-cols-[1fr_360px]">
                <InfoPanel
                  icon={FileText}
                  title="Objeto"
                  description={item.objectSummary || "Objeto não informado no retorno público."}
                />
                <div className="grid gap-3">
                  <MiniMeta icon={Gavel} label="Órgão" value={item.agency} />
                  <MiniMeta icon={MapPin} label="Local" value={formatLocation(item.city, item.uf)} />
                  <MiniMeta icon={DollarSign} label="Valor estimado" value={formatCurrency(item.estimatedValue)} highlight />
                </div>
              </section>

              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MiniMeta icon={CalendarClock} label="Abertura" value={formatCompactDate(item.openingAt)} />
                <MiniMeta icon={CalendarClock} label="Encerramento" value={formatCompactDate(item.closingAt)} />
                <MiniMeta icon={CalendarClock} label="Publicação" value={formatCompactDate(item.publishedAt)} />
                <MiniMeta icon={ShieldCheck} label="Situação" value={item.status ?? "Não informado"} />
              </section>

              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MiniMeta icon={FileText} label="Itens" value={formatInteger(item.summary.itemsCount)} />
                <MiniMeta
                  icon={DollarSign}
                  label="Total dos itens"
                  value={formatCurrency(item.summary.totalEstimatedItemsValue)}
                  highlight
                />
                <MiniMeta
                  icon={ShieldCheck}
                  label="Com resultado"
                  value={formatInteger(item.summary.itemsWithPublishedResult)}
                />
                <MiniMeta
                  icon={DollarSign}
                  label="Média unitária"
                  value={formatCurrency(item.summary.averageReferenceUnitValue)}
                />
              </section>

              {item.warnings.length > 0 ? (
                <div className="space-y-2 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-100">
                    <AlertTriangle className="h-4 w-4" />
                    Riscos
                  </div>
                  {item.warnings.map((warning) => (
                    <p key={warning} className="text-sm text-amber-100/85">
                      {warning}
                    </p>
                  ))}
                </div>
              ) : null}

              <div className="rounded-2xl border border-[#24324F] bg-[#111C31] px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#94A3B8]">
                  Controle PNCP
                </p>
                <p className="mt-1 break-all text-base text-[#E2E8F0]">{item.numeroControlePncp}</p>
              </div>

              <section className="space-y-3 rounded-2xl border border-[#24324F] bg-[#111C31] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#F8FAFC]">Valores</h3>
                  <p className="text-sm text-[#94A3B8]">{item.items.length} item(ns)</p>
                </div>
                {item.items.length > 0 ? (
                  <div className="overflow-x-auto rounded-2xl border border-[#24324F]">
                    <table className="min-w-[980px] text-left text-sm">
                      <thead className="bg-[#0B1220] text-xs uppercase tracking-[0.08em] text-[#94A3B8]">
                        <tr>
                          <th className="px-2 py-2">Item</th>
                          <th className="px-2 py-2">Descrição</th>
                          <th className="px-2 py-2">Qtd</th>
                          <th className="px-2 py-2">Unidade</th>
                          <th className="px-2 py-2">Valor unit.</th>
                          <th className="px-2 py-2">Valor total</th>
                          <th className="px-2 py-2">Referência</th>
                        </tr>
                      </thead>
                      <tbody>
                        {item.items.map((entry, index) => (
                          <tr key={`${entry.itemNumber ?? "na"}-${index}`} className="border-t border-[#24324F] align-top">
                            <td className="px-2 py-2 font-medium text-[#E2E8F0]">
                              {entry.itemNumber != null ? String(entry.itemNumber) : "-"}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              <p className="line-clamp-2 max-w-[440px]">{entry.description}</p>
                              {entry.additionalInfo ? (
                                <p className="mt-1 line-clamp-2 text-xs text-[#94A3B8]">
                                  {entry.additionalInfo}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatDecimal(entry.quantity)}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">{entry.unit ?? "-"}</td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatCurrency(entry.estimatedUnitValue)}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatCurrency(entry.estimatedTotalValue)}
                            </td>
                            <td className="px-2 py-2 text-[#CBD5E1]">
                              {formatReference(entry.reference)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#24324F] bg-[#0B1220] px-3 py-2 text-sm text-[#94A3B8]">
                    Nenhum item estruturado foi retornado pelo PNCP para este processo.
                  </div>
                )}
              </section>

              <section className="space-y-3 rounded-2xl border border-[#24324F] bg-[#111C31] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#F8FAFC]">Habilitação e arquivos</h3>
                  <p className="text-sm text-[#94A3B8]">{item.documents.length} arquivo(s)</p>
                </div>
                {item.documents.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {item.documents.map((document) => (
                      <div
                        key={document.url}
                        className="rounded-xl border border-[#24324F] bg-[#0B1220] px-3 py-2 text-sm text-[#CBD5E1]"
                      >
                        <p className="font-medium line-clamp-1">{document.title}</p>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">
                          {document.type ?? "Documento"}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <a
                            href={document.url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border border-[#24324F] bg-[#111C31] px-2 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#17233A]"
                          >
                            Abrir
                          </a>
                          <a
                            href={document.url}
                            target="_blank"
                            rel="noreferrer"
                            download
                            className="rounded-md border border-[#24324F] bg-[#111C31] px-2 py-1 text-xs font-medium text-[#E2E8F0] hover:bg-[#17233A]"
                          >
                            Baixar
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#24324F] bg-[#0B1220] px-3 py-2 text-sm text-[#94A3B8]">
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
                  Ver análise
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
              ? "Falha ao analisar esta licitação"
              : importExperience.stage === "success"
                ? "Análise pronta"
                : "Analisando o edital..."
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
          errorMessage={importError ?? "Não foi possível concluir a análise agora. Tente novamente."}
          successMessage="Análise concluída. Abrindo a tela..."
          onClose={() => setImportExperience(null)}
          zIndexClassName="z-[90]"
        />
      ) : null}
    </div>
  );
}

function InfoPanel({
  icon: Icon,
  title,
  description
}: {
  icon: typeof FileText;
  title: string;
  description: string;
}) {
  return (
    <section className="rounded-2xl border border-[#24324F] bg-[#111C31] p-5">
      <div className="flex items-center gap-2 text-[#93C5FD]">
        <Icon className="h-4 w-4" />
        <h3 className="text-base font-semibold text-[#F8FAFC]">{title}</h3>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#CBD5E1]">
        {description}
      </p>
    </section>
  );
}

function MiniMeta({
  icon: Icon,
  label,
  value,
  highlight = false
}: {
  icon: typeof FileText;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[#24324F] bg-[#111C31] px-3 py-3">
      <div className="flex items-center gap-2">
        <Icon className={highlight ? "h-4 w-4 text-emerald-300" : "h-4 w-4 text-[#94A3B8]"} />
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#94A3B8]">
        {label}
        </p>
      </div>
      <p className={highlight ? "mt-2 line-clamp-1 break-all text-base font-semibold text-emerald-300" : "mt-2 line-clamp-1 break-all text-base text-[#E2E8F0]"}>
        {value}
      </p>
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
