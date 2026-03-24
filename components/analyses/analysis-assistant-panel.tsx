"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Bot, FileDown, History, Loader2, Send, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import type {
  AnalysisAssistantHistoryItem,
  AnalysisAssistantResult
} from "@/types/assistant";

const competitorQuickPrompts = [
  "Faca uma analise do edital e liste os documentos obrigatorios para habilitacao.",
  "Quais pendencias documentais podem reprovar o concorrente?",
  "Monte um plano de revisao com prioridades para envio da documentacao."
];

const opportunityQuickPrompts = [
  "Faca uma analise do edital e gere checklist de documentos necessarios para participar.",
  "Quais riscos e pendencias podem impedir a entrada no certame?",
  "Me entregue os proximos passos para entrar com seguranca nesta oportunidade."
];

function providerLabel(provider: AnalysisAssistantHistoryItem["provider"]) {
  return provider === "ollama" ? "IA local (Ollama)" : "Deterministica";
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toPrintableList(items: string[], emptyLabel: string) {
  if (items.length === 0) {
    return `<p class=\"empty\">${escapeHtml(emptyLabel)}</p>`;
  }

  return `<ul>${items
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("")}</ul>`;
}

function buildPrintableHtml(entry: AnalysisAssistantHistoryItem) {
  const generatedAt = formatDateTime(entry.generatedAt);

  return `<!doctype html>
<html lang=\"pt-BR\">
<head>
  <meta charset=\"utf-8\" />
  <title>Relatorio assistente - ${escapeHtml(entry.response.headline)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111827; margin: 28px; }
    h1 { margin: 0; font-size: 24px; }
    h2 { margin: 20px 0 8px; font-size: 16px; }
    p { line-height: 1.5; margin: 0; }
    .meta { margin-top: 6px; color: #475569; font-size: 12px; }
    .question { margin-top: 12px; padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; }
    ul { margin: 0; padding-left: 18px; }
    li { margin: 6px 0; line-height: 1.45; }
    .block { margin-top: 14px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
    .empty { color: #64748b; font-size: 13px; }
    .note { margin-top: 10px; font-size: 13px; color: #334155; }
  </style>
</head>
<body>
  <h1>${escapeHtml(entry.response.headline)}</h1>
  <p class=\"meta\">Gerado em ${escapeHtml(generatedAt)} - ${escapeHtml(providerLabel(entry.provider))}${
    entry.model ? ` - Modelo ${escapeHtml(entry.model)}` : ""
  }</p>

  <div class=\"question\">
    <strong>Pergunta</strong>
    <p style=\"margin-top:6px\">${escapeHtml(entry.question)}</p>
  </div>

  <div class=\"block\">
    <h2>Resumo</h2>
    <p>${escapeHtml(entry.response.summary)}</p>
  </div>

  <div class=\"block\">
    <h2>Documentos necessarios</h2>
    ${toPrintableList(
      entry.response.requiredDocuments,
      "Nenhum documento foi identificado com confianca suficiente."
    )}
  </div>

  <div class=\"block\">
    <h2>Pendencias ou pontos sem clareza</h2>
    ${toPrintableList(
      entry.response.missingOrUnclear,
      "Nenhuma pendencia relevante destacada no momento."
    )}
  </div>

  <div class=\"block\">
    <h2>Prazos e marcos</h2>
    ${toPrintableList(entry.response.deadlines, "Sem prazos adicionais destacados.")}
  </div>

  <div class=\"block\">
    <h2>Riscos</h2>
    ${toPrintableList(entry.response.risks, "Sem riscos adicionais destacados.")}
  </div>

  <div class=\"block\">
    <h2>Acoes recomendadas</h2>
    ${toPrintableList(entry.response.recommendedActions, "Sem acoes adicionais destacadas.")}
  </div>

  <div class=\"block\">
    <h2>Evidencias usadas</h2>
    ${toPrintableList(entry.response.evidence, "Sem evidencias adicionais destacadas.")}
  </div>

  <div class=\"block\">
    <h2>Nota de confianca</h2>
    <p class=\"note\">${escapeHtml(entry.response.confidenceNote)}</p>
  </div>
</body>
</html>`;
}

function toTemporaryHistoryItem(result: AnalysisAssistantResult): AnalysisAssistantHistoryItem {
  return {
    id: `temporary-${Date.now()}`,
    ...result
  };
}

export function AnalysisAssistantPanel({
  analysisId,
  analysisKind
}: {
  analysisId: string;
  analysisKind: "COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT";
}) {
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<AnalysisAssistantHistoryItem[]>([]);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<AnalysisAssistantHistoryItem | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isPending, startTransition] = useTransition();

  const quickPrompts =
    analysisKind === "OPPORTUNITY_SCOUT" ? opportunityQuickPrompts : competitorQuickPrompts;

  const selectedEntry = useMemo(() => {
    if (selectedEntryId) {
      const fromHistory = history.find((entry) => entry.id === selectedEntryId);

      if (fromHistory) {
        return fromHistory;
      }

      if (previewEntry?.id === selectedEntryId) {
        return previewEntry;
      }
    }

    return history[0] ?? previewEntry;
  }, [history, previewEntry, selectedEntryId]);

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);

    try {
      const response = await fetch(`/api/analyses/${analysisId}/assistant?limit=20`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "Falha ao carregar historico do assistente.");
        return;
      }

      const payload = (await response.json()) as { items?: AnalysisAssistantHistoryItem[] };
      const nextHistory = Array.isArray(payload.items) ? payload.items : [];

      setHistory(nextHistory);
      setError(null);
      setSelectedEntryId((current) => {
        if (nextHistory.length === 0) {
          return current;
        }

        if (!current) {
          return nextHistory[0].id;
        }

        return nextHistory.some((entry) => entry.id === current)
          ? current
          : nextHistory[0].id;
      });

      if (nextHistory.length > 0) {
        setPreviewEntry(null);
      }
    } catch {
      setError("Falha de comunicacao ao carregar historico do assistente.");
    } finally {
      setIsLoadingHistory(false);
    }
  }, [analysisId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  function exportEntry(entry: AnalysisAssistantHistoryItem) {
    const html = buildPrintableHtml(entry);
    const popup = window.open("", "_blank", "noopener,noreferrer");

    if (!popup) {
      setError("Nao foi possivel abrir a janela de impressao. Verifique o bloqueador de pop-up.");
      return;
    }

    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    popup.print();
  }

  function submitQuestion(nextQuestion: string) {
    const normalized = nextQuestion.trim();

    if (!normalized) {
      setError("Digite uma pergunta para gerar a analise assistida.");
      return;
    }

    setError(null);

    startTransition(async () => {
      try {
        const response = await fetch(`/api/analyses/${analysisId}/assistant`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            question: normalized
          })
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          setError(payload?.error ?? "Falha ao gerar a resposta assistida.");
          return;
        }

        const payload = (await response.json()) as AnalysisAssistantResult;
        const temporaryEntry = toTemporaryHistoryItem(payload);
        setPreviewEntry(temporaryEntry);
        setSelectedEntryId(temporaryEntry.id);
        await loadHistory();
      } catch {
        setError("Falha de comunicacao ao consultar o assistente.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <Card className="surface-strong">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="panel-label">Assistente de edital</p>
              <CardTitle className="mt-2 flex items-center gap-2">
                <Bot className="h-5 w-5 text-primary" />
                Pergunte em linguagem natural
              </CardTitle>
            </div>
            <Badge variant="secondary" className="gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              MVP
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-7 text-muted-foreground">
            Exemplo: &quot;Faca uma analise desse edital e me retorne o relatorio de documentos
            necessarios para enviar e principais pendencias.&quot;
          </p>

          <div className="flex flex-wrap gap-2">
            {quickPrompts.map((prompt) => (
              <Button
                key={prompt}
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() => {
                  setQuestion(prompt);
                  submitQuestion(prompt);
                }}
              >
                {prompt}
              </Button>
            ))}
          </div>

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              submitQuestion(question);
            }}
          >
            <Textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Digite sua pergunta aqui..."
              className="min-h-[130px]"
            />
            <div className="flex justify-end">
              <Button type="submit" className="gap-2" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Gerar resposta
              </Button>
            </div>
          </form>

          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          <section className="space-y-2 border-t border-border/70 pt-3">
            <div className="flex items-center justify-between gap-3">
              <p className="panel-label flex items-center gap-2">
                <History className="h-4 w-4" />
                Historico desta analise
              </p>
              {isLoadingHistory ? (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Carregando...
                </span>
              ) : null}
            </div>
            {history.length > 0 ? (
              <div className="space-y-2">
                {history.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-[16px] border border-border/70 bg-white/85 px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        className="text-left text-sm font-medium text-slate-900 hover:text-primary"
                        onClick={() => {
                          setSelectedEntryId(entry.id);
                          setPreviewEntry(null);
                        }}
                      >
                        {entry.question}
                      </button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        onClick={() => exportEntry(entry)}
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        Exportar PDF
                      </Button>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(entry.generatedAt)} - {providerLabel(entry.provider)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="workspace-note">Nenhuma pergunta salva ainda para esta analise.</div>
            )}
          </section>
        </CardContent>
      </Card>

      {selectedEntry ? (
        <Card className="surface-strong">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="panel-label">Resposta assistida</p>
                <CardTitle className="mt-2">{selectedEntry.response.headline}</CardTitle>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>Origem: {providerLabel(selectedEntry.provider)}</p>
                <p>
                  {selectedEntry.model ? `Modelo ${selectedEntry.model}` : "Sem modelo IA"} -{" "}
                  {formatDateTime(selectedEntry.generatedAt)}
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {selectedEntry.warning ? (
              <div className="rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {selectedEntry.warning}
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={() => exportEntry(selectedEntry)}
              >
                <FileDown className="h-4 w-4" />
                Exportar esta resposta (PDF)
              </Button>
            </div>

            <ResponseBlock title="Resumo" items={[selectedEntry.response.summary]} />
            <ResponseBlock
              title="Documentos necessarios"
              items={selectedEntry.response.requiredDocuments}
              emptyLabel="Nenhum documento foi identificado com confianca suficiente."
            />
            <ResponseBlock
              title="Pendencias ou pontos sem clareza"
              items={selectedEntry.response.missingOrUnclear}
              emptyLabel="Nenhuma pendencia relevante destacada no momento."
            />
            <ResponseBlock title="Prazos e marcos" items={selectedEntry.response.deadlines} />
            <ResponseBlock title="Riscos" items={selectedEntry.response.risks} />
            <ResponseBlock
              title="Acoes recomendadas"
              items={selectedEntry.response.recommendedActions}
            />
            <ResponseBlock title="Evidencias usadas" items={selectedEntry.response.evidence} />

            <div className="workspace-note">
              <p className="panel-label">Nota de confianca</p>
              <p className="mt-2">{selectedEntry.response.confidenceNote}</p>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function ResponseBlock({
  title,
  items,
  emptyLabel
}: {
  title: string;
  items: string[];
  emptyLabel?: string;
}) {
  return (
    <section className="space-y-2">
      <p className="panel-label">{title}</p>
      {items.length > 0 ? (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={`${title}-${item}`}
              className="rounded-[18px] border border-border/70 bg-white/85 px-3 py-2 text-sm leading-6 text-slate-700"
            >
              {item}
            </div>
          ))}
        </div>
      ) : (
        <div className="workspace-note">{emptyLabel ?? "Sem itens retornados."}</div>
      )}
    </section>
  );
}
