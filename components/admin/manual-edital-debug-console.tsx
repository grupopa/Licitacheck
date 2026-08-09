"use client";

import { useMemo, useState } from "react";
import { Download, FileJson, Play, RefreshCcw, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type DebugResult = Record<string, any>;

const tabs = [
  "Fluxo técnico",
  "Page text",
  "Fields",
  "AI analysis",
  "Decision trace",
  "Persistence",
  "UI mapping",
  "Mismatches",
  "JSON"
];

function JsonBlock({ value, title }: { value: unknown; title?: string }) {
  return (
    <details className="rounded-lg border border-border bg-background" open>
      {title ? (
        <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-foreground">
          {title}
        </summary>
      ) : null}
      <pre className="max-h-[520px] overflow-auto border-t border-border bg-slate-950 p-3 text-xs leading-relaxed text-muted-foreground">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

function Badge({ tone, children }: { tone: "good" | "bad" | "warn" | "neutral"; children: React.ReactNode }) {
  const classes = {
    good: "border-emerald-200 bg-emerald-50 text-emerald-700",
    bad: "border-red-200 bg-red-50 text-red-700",
    warn: "border-amber-200 bg-amber-50 text-amber-700",
    neutral: "border-border bg-muted text-muted-foreground"
  };

  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${classes[tone]}`}>
      {children}
    </span>
  );
}

function stageTone(status?: string) {
  if (status === "success") return "good";
  if (status === "failed") return "bad";
  if (status === "skipped") return "neutral";
  return "warn";
}

function highlightText(text: string) {
  const pattern = /(OBJETO|SESS[AÃ]O|PROPOSTA|HABILITA[CÇ][AÃ]O|ENTREGA|VALOR|ITENS?)/gi;
  const parts = text.split(pattern);

  return parts.map((part, index) =>
    pattern.test(part) ? (
      <mark key={`${part}-${index}`} className="rounded bg-amber-200 px-0.5 text-foreground">
        {part}
      </mark>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    )
  );
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ManualEditalDebugConsole() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [persist, setPersist] = useState(false);
  const [douDate, setDouDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [douSections, setDouSections] = useState("DO3");
  const [douDryRun, setDouDryRun] = useState(true);
  const [activeTab, setActiveTab] = useState(tabs[0]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<unknown>(null);
  const [result, setResult] = useState<DebugResult | null>(null);
  const [douResult, setDouResult] = useState<unknown>(null);

  async function process(mode: "full" | "extraction" | "analysis" | "ui" = "full") {
    if (!file) {
      setError("Selecione um PDF.");
      return;
    }
    setLoading(mode);
    setError(null);
    setErrorDetails(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("title", title);
      formData.append("persist", String(persist));
      formData.append("mode", mode);

      const response = await fetch("/api/admin/manual-edital-debug", {
        method: "POST",
        body: formData
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        result?: DebugResult;
        error?: string;
        details?: unknown;
      } | null;

      if (!response.ok || !payload?.result) {
        setError(payload?.error ?? "Falha ao processar edital.");
        setErrorDetails(payload?.details ?? null);
        return;
      }
      setResult(payload.result);
      setActiveTab("Fluxo técnico");
    } catch {
      setError("Falha de comunicação com o servidor.");
    } finally {
      setLoading(null);
    }
  }

  async function runDouIngestion() {
    setLoading("dou");
    setError(null);
    setErrorDetails(null);
    setDouResult(null);

    try {
      const response = await fetch("/api/admin/radar/dou", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          date: douDate,
          sections: douSections,
          dryRun: douDryRun
        })
      });
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        summary?: unknown;
        error?: string;
        details?: unknown;
      } | null;

      if (!response.ok || !payload?.summary) {
        setError(payload?.error ?? "Falha ao executar ingestão DOU.");
        setErrorDetails(payload?.details ?? null);
        return;
      }

      setDouResult(payload.summary);
    } catch {
      setError("Falha de comunicação com o servidor.");
    } finally {
      setLoading(null);
    }
  }

  const filteredPages = useMemo(() => {
    const pages = result?.rawTextByPage ?? [];
    const normalized = query.trim().toLowerCase();
    if (!normalized) return pages;
    return pages.filter((page: any) =>
      `${page.nativeText ?? ""} ${page.ocrText ?? ""} ${page.finalText ?? ""}`.toLowerCase().includes(normalized)
    );
  }, [query, result]);

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-background p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <label className="grid flex-1 gap-1 text-sm font-medium">
            PDF
            <Input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <label className="grid flex-1 gap-1 text-sm font-medium">
            Referência
            <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Pregão 90007/2026" />
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={persist}
              onChange={(event) => setPersist(event.target.checked)}
            />
            Persistir no banco
          </label>
          <Button onClick={() => process("full")} disabled={Boolean(loading)} className="gap-2">
            <Play className="h-4 w-4" />
            {loading ? "Processando..." : "Processar"}
          </Button>
        </div>
        {error ? (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-medium text-red-600">{error}</p>
            {errorDetails ? <JsonBlock title="Detalhes técnicos" value={errorDetails} /> : null}
          </div>
        ) : null}
      </section>

      <section className="rounded-lg border border-border bg-background p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <label className="grid w-full gap-1 text-sm font-medium lg:w-44">
            Data DOU
            <Input type="date" value={douDate} onChange={(event) => setDouDate(event.target.value)} />
          </label>
          <label className="grid flex-1 gap-1 text-sm font-medium">
            Seções
            <Input value={douSections} onChange={(event) => setDouSections(event.target.value)} placeholder="DO3,DO1E" />
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={douDryRun}
              onChange={(event) => setDouDryRun(event.target.checked)}
            />
            Dry run
          </label>
          <Button onClick={runDouIngestion} disabled={Boolean(loading)} className="gap-2" variant="outline">
            <Play className="h-4 w-4" />
            {loading === "dou" ? "Executando..." : "Ingerir DOU/INLABS"}
          </Button>
        </div>
        {douResult ? (
          <div className="mt-3">
            <JsonBlock title="Resumo DOU/INLABS" value={douResult} />
          </div>
        ) : null}
      </section>

      {result ? (
        <>
          <section className="grid gap-3 md:grid-cols-4">
            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Documento</p>
              <p className="mt-1 truncate text-sm font-semibold">{result.document?.filename}</p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Páginas</p>
              <p className="mt-1 text-lg font-semibold">{result.document?.pageCount ?? 0}</p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Decisão</p>
              <p className="mt-1 text-lg font-semibold">{result.decisionTrace?.decision}</p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Mismatches</p>
              <p className="mt-1 text-lg font-semibold">{result.mismatches?.length ?? 0}</p>
            </div>
          </section>

          <section className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => process("extraction")} disabled={Boolean(loading)} className="gap-2">
              <RefreshCcw className="h-4 w-4" />
              Re-run extraction
            </Button>
            <Button size="sm" variant="outline" onClick={() => process("analysis")} disabled={Boolean(loading)} className="gap-2">
              <RefreshCcw className="h-4 w-4" />
              Re-run AI analysis
            </Button>
            <Button size="sm" variant="outline" onClick={() => process("full")} disabled={Boolean(loading)} className="gap-2">
              <RefreshCcw className="h-4 w-4" />
              Re-run full pipeline
            </Button>
            <Button size="sm" variant="outline" onClick={() => process("ui")} disabled={Boolean(loading)} className="gap-2">
              <RefreshCcw className="h-4 w-4" />
              Rebuild UI payload
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadJson("manual-edital-debug.json", result)} className="gap-2">
              <Download className="h-4 w-4" />
              Full debug JSON
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadJson("structured-extraction.json", result.pipelineStages?.structuredOutput?.payload)} className="gap-2">
              <FileJson className="h-4 w-4" />
              Structured JSON
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadJson("ai-analysis.json", {
              input: result.pipelineStages?.analysisInput?.payload,
              output: result.pipelineStages?.analysisOutput?.payload
            })}>
              AI JSON
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadJson("ui-payload.json", result.pipelineStages?.uiPayload?.payload)}>
              UI payload JSON
            </Button>
          </section>

          <nav className="flex flex-wrap gap-2 border-b border-border">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={
                  activeTab === tab
                    ? "border-b-2 border-primary px-3 py-2 text-sm font-semibold text-primary"
                    : "px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
                }
              >
                {tab}
              </button>
            ))}
          </nav>

          {activeTab === "Fluxo técnico" ? (
            <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {Object.entries(result.pipelineStages ?? {}).map(([name, stage]: [string, any]) => (
                <div key={name} className="rounded-lg border border-border bg-background p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">{name}</h2>
                    <Badge tone={stageTone(stage.status) as any}>{stage.status}</Badge>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{stage.durationMs ?? 0} ms</p>
                  <JsonBlock value={stage.payload ?? stage.error ?? stage.summary ?? {}} />
                </div>
              ))}
            </section>
          ) : null}

          {activeTab === "Page text" ? (
            <section className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar em texto bruto, OCR ou normalizado" className="pl-9" />
              </div>
              {filteredPages.map((page: any) => (
                <details key={page.pageNumber} className="rounded-lg border border-border bg-background" open={page.pageNumber === 1}>
                  <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">
                    Página {page.pageNumber} · {page.charCount} chars
                  </summary>
                  <div className="grid gap-3 border-t border-border p-3 lg:grid-cols-3">
                    <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded bg-slate-950 p-3 text-xs text-muted-foreground">{highlightText(page.nativeText ?? "")}</pre>
                    <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded bg-slate-950 p-3 text-xs text-muted-foreground">{page.ocrText ? highlightText(page.ocrText) : "OCR não usado nesta página."}</pre>
                    <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded bg-slate-950 p-3 text-xs text-muted-foreground">{highlightText(page.finalText ?? "")}</pre>
                  </div>
                </details>
              ))}
              <JsonBlock title="Page diagnostics" value={result.pageDiagnostics} />
            </section>
          ) : null}

          {activeTab === "Fields" ? (
            <section className="overflow-auto rounded-lg border border-border bg-background">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="bg-neutral-100/70 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Field</th>
                    <th className="px-3 py-2">Value</th>
                    <th className="px-3 py-2">Page</th>
                    <th className="px-3 py-2">Confidence</th>
                    <th className="px-3 py-2">Persisted</th>
                    <th className="px-3 py-2">Rendered</th>
                    <th className="px-3 py-2">Snippet</th>
                  </tr>
                </thead>
                <tbody>
                  {(result.fieldEvidence ?? []).map((field: any) => (
                    <tr key={field.field} className="border-t border-border align-top">
                      <td className="px-3 py-2 font-semibold">{field.field}</td>
                      <td className="px-3 py-2">{String(field.value ?? "")}</td>
                      <td className="px-3 py-2">{field.sourcePage ?? "-"}</td>
                      <td className="px-3 py-2">
                        <Badge tone={field.confidence >= 0.75 ? "good" : field.confidence >= 0.55 ? "warn" : "bad"}>
                          {Math.round((field.confidence ?? 0) * 100)}%
                        </Badge>
                      </td>
                      <td className="px-3 py-2"><Badge tone={field.persisted ? "good" : "bad"}>{field.persisted ? "yes" : "no"}</Badge></td>
                      <td className="px-3 py-2"><Badge tone={field.rendered ? "good" : "bad"}>{field.rendered ? "yes" : "no"}</Badge></td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{field.snippet}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}

          {activeTab === "AI analysis" ? (
            <section className="grid gap-3 lg:grid-cols-2">
              <JsonBlock title="Exact input" value={result.pipelineStages?.analysisInput?.payload} />
              <JsonBlock title="Exact output" value={result.pipelineStages?.analysisOutput?.payload} />
            </section>
          ) : null}

          {activeTab === "Decision trace" ? <JsonBlock value={result.decisionTrace} /> : null}
          {activeTab === "Persistence" ? <JsonBlock value={result.pipelineStages?.persistence?.payload} /> : null}
          {activeTab === "UI mapping" ? <JsonBlock value={result.pipelineStages?.uiPayload?.payload} /> : null}
          {activeTab === "Mismatches" ? <JsonBlock value={result.mismatches} /> : null}
          {activeTab === "JSON" ? <JsonBlock value={result} /> : null}
        </>
      ) : null}
    </div>
  );
}
