"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Bot, FileDown, History, Loader2, Send, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import type {
  AnalysisAssistantMode,
  AnalysisAssistantHistoryItem,
  AnalysisAssistantResult
} from "@/types/assistant";

const quickPromptsByMode: Record<
  AnalysisAssistantMode,
  Record<"COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT", string[]>
> = {
  checklist: {
    COMPETITOR_REVIEW: [
      "Faca uma analise do edital e liste os documentos obrigatorios para habilitacao.",
      "Quais pendencias documentais podem reprovar o concorrente?",
      "Monte um plano de revisao com prioridades para envio da documentacao."
    ],
    OPPORTUNITY_SCOUT: [
      "Faca uma analise do edital e gere checklist de documentos necessarios para participar.",
      "Quais riscos e pendencias podem impedir a entrada no certame?",
      "Me entregue os proximos passos para entrar com seguranca nesta oportunidade."
    ]
  },
  proposal: {
    COMPETITOR_REVIEW: [
      "Gere uma minuta de proposta tecnica alinhada ao edital e liste lacunas para habilitacao.",
      "Monte um plano comercial resumido para este certame com riscos e mitigacoes.",
      "Estruture uma proposta executiva com foco em aderencia tecnica e documental."
    ],
    OPPORTUNITY_SCOUT: [
      "Monte uma minuta de proposta comercial e tecnica para participar desta oportunidade.",
      "Gere um rascunho de proposta com escopo, riscos, prazos e checklist documental.",
      "Prepare uma estrutura de proposta pronta para revisao interna antes do envio."
    ]
  }
};

function providerLabel(provider: AnalysisAssistantHistoryItem["provider"]) {
  if (provider === "ollama") {
    return "IA local (Ollama)";
  }

  if (provider === "gemini") {
    return "Gemini API";
  }

  if (provider === "groq") {
    return "Groq API";
  }

  return "Deterministica";
}

function modeLabel(mode: AnalysisAssistantMode) {
  return mode === "proposal" ? "Gerar proposta" : "Checklist";
}

function normalizePdfText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function toSafePdfFileName(entry: AnalysisAssistantHistoryItem) {
  const headlineSlug = normalizePdfText(entry.response.headline)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const date = new Date(entry.generatedAt).toISOString().slice(0, 10);

  return `assistente-${headlineSlug || "resposta"}-${date}.pdf`;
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
  const [mode, setMode] = useState<AnalysisAssistantMode>("checklist");
  const [history, setHistory] = useState<AnalysisAssistantHistoryItem[]>([]);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<AnalysisAssistantHistoryItem | null>(null);
  const [exportingEntryId, setExportingEntryId] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isPending, startTransition] = useTransition();

  const quickPrompts = quickPromptsByMode[mode][analysisKind];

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

  useEffect(() => {
    if (!selectedEntry) {
      return;
    }

    setMode(selectedEntry.mode);
  }, [selectedEntry]);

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

  async function exportEntry(entry: AnalysisAssistantHistoryItem) {
    setError(null);
    setExportingEntryId(entry.id);

    try {
      const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      const titleFont = await pdf.embedFont(StandardFonts.HelveticaBold);
      const bodyFont = await pdf.embedFont(StandardFonts.Helvetica);
      const labelFont = await pdf.embedFont(StandardFonts.HelveticaBold);
      const pageSize: [number, number] = [595.28, 841.89];
      const margin = 40;
      const maxTextWidth = pageSize[0] - margin * 2;
      const lineHeight = 15;
      const sectionGap = 8;

      let page = pdf.addPage(pageSize);
      let cursorY = pageSize[1] - margin;

      const ensureSpace = (height: number) => {
        if (cursorY - height >= margin) {
          return;
        }

        page = pdf.addPage(pageSize);
        cursorY = pageSize[1] - margin;
      };

      const wrapText = (text: string, font: Awaited<typeof bodyFont>, size: number) => {
        const normalized = normalizePdfText(text);
        if (!normalized) {
          return [];
        }

        const words = normalized.split(" ");
        const lines: string[] = [];
        let currentLine = "";

        for (const word of words) {
          const candidate = currentLine ? `${currentLine} ${word}` : word;
          const candidateWidth = font.widthOfTextAtSize(candidate, size);

          if (candidateWidth <= maxTextWidth) {
            currentLine = candidate;
            continue;
          }

          if (currentLine) {
            lines.push(currentLine);
            currentLine = word;
            continue;
          }

          let partial = word;
          while (partial.length > 1 && font.widthOfTextAtSize(partial, size) > maxTextWidth) {
            partial = partial.slice(0, -1);
          }
          lines.push(partial);
          currentLine = word.slice(partial.length).trim();
        }

        if (currentLine) {
          lines.push(currentLine);
        }

        return lines;
      };

      const drawLines = (
        lines: string[],
        options: {
          font: Awaited<typeof bodyFont>;
          size: number;
          color?: { r: number; g: number; b: number };
          indent?: number;
        }
      ) => {
        const indent = options.indent ?? 0;
        const color = options.color ? rgb(options.color.r, options.color.g, options.color.b) : rgb(0, 0, 0);

        for (const line of lines) {
          ensureSpace(lineHeight);
          page.drawText(line, {
            x: margin + indent,
            y: cursorY,
            size: options.size,
            font: options.font,
            color
          });
          cursorY -= lineHeight;
        }
      };

      const drawParagraph = (
        text: string,
        options: {
          font: Awaited<typeof bodyFont>;
          size: number;
          color?: { r: number; g: number; b: number };
          indent?: number;
        }
      ) => {
        drawLines(wrapText(text, options.font, options.size), options);
      };

      const drawSection = (title: string, items: string[], emptyLabel: string) => {
        ensureSpace(lineHeight * 2);
        drawParagraph(title, {
          font: labelFont,
          size: 12,
          color: { r: 0.1, g: 0.2, b: 0.4 }
        });
        cursorY -= 3;

        if (items.length === 0) {
          drawParagraph(emptyLabel, {
            font: bodyFont,
            size: 10.5,
            color: { r: 0.4, g: 0.45, b: 0.5 }
          });
        } else {
          for (const item of items) {
            drawParagraph(`- ${item}`, {
              font: bodyFont,
              size: 10.5
            });
          }
        }

        cursorY -= sectionGap;
      };

      drawParagraph(entry.response.headline, {
        font: titleFont,
        size: 17,
        color: { r: 0.08, g: 0.14, b: 0.26 }
      });
      cursorY -= 4;
      drawParagraph(
        `Gerado em ${formatDateTime(entry.generatedAt)} | Origem: ${providerLabel(entry.provider)}${
          entry.model ? ` | Modelo: ${entry.model}` : ""
        }`,
        {
          font: bodyFont,
          size: 9.5,
          color: { r: 0.4, g: 0.45, b: 0.5 }
        }
      );
      cursorY -= sectionGap;

      drawSection("Pergunta", [entry.question], "Pergunta nao informada.");
      drawSection("Modo", [modeLabel(entry.mode)], "Modo nao informado.");
      drawSection("Resumo", [entry.response.summary], "Resumo indisponivel.");
      if (entry.response.proposalDraft) {
        drawSection("Rascunho de proposta", [entry.response.proposalDraft], "Sem rascunho.");
      }
      if (entry.response.proposalSections.length > 0) {
        drawSection(
          "Secoes sugeridas da proposta",
          entry.response.proposalSections,
          "Sem secoes sugeridas."
        );
      }
      drawSection(
        "Documentos necessarios",
        entry.response.requiredDocuments,
        "Nenhum documento foi identificado com confianca suficiente."
      );
      drawSection(
        "Pendencias ou pontos sem clareza",
        entry.response.missingOrUnclear,
        "Nenhuma pendencia relevante destacada no momento."
      );
      drawSection("Prazos e marcos", entry.response.deadlines, "Sem prazos adicionais destacados.");
      drawSection("Riscos", entry.response.risks, "Sem riscos adicionais destacados.");
      drawSection(
        "Acoes recomendadas",
        entry.response.recommendedActions,
        "Sem acoes adicionais destacadas."
      );
      drawSection("Evidencias usadas", entry.response.evidence, "Sem evidencias adicionais destacadas.");
      drawSection("Nota de confianca", [entry.response.confidenceNote], "Sem nota de confianca.");

      const pdfBytes = await pdf.save();
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" });
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = toSafePdfFileName(entry);
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch {
      setError("Falha ao exportar a resposta em PDF. Tente novamente.");
    } finally {
      setExportingEntryId(null);
    }
  }

  function submitQuestion(nextQuestion: string, nextMode: AnalysisAssistantMode = mode) {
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
            question: normalized,
            mode: nextMode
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={mode === "checklist" ? "default" : "outline"}
              size="sm"
              disabled={isPending}
              onClick={() => setMode("checklist")}
            >
              Checklist
            </Button>
            <Button
              type="button"
              variant={mode === "proposal" ? "default" : "outline"}
              size="sm"
              disabled={isPending}
              onClick={() => setMode("proposal")}
            >
              Gerar proposta
            </Button>
          </div>

          <p className="text-sm leading-7 text-muted-foreground">
            {mode === "proposal"
              ? 'Exemplo: "Monte uma proposta executiva para este edital com riscos, premissas e checklist de envio."'
              : 'Exemplo: "Faca uma analise desse edital e me retorne o relatorio de documentos necessarios para enviar e principais pendencias."'}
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
                  submitQuestion(prompt, mode);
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
                        onClick={() => void exportEntry(entry)}
                        disabled={isPending || exportingEntryId !== null}
                      >
                        {exportingEntryId === entry.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileDown className="h-3.5 w-3.5" />
                        )}
                        {exportingEntryId === entry.id ? "Exportando..." : "Exportar PDF"}
                      </Button>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(entry.generatedAt)} - {modeLabel(entry.mode)} -{" "}
                      {providerLabel(entry.provider)}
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
                <p>Modo: {modeLabel(selectedEntry.mode)}</p>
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
                onClick={() => void exportEntry(selectedEntry)}
                disabled={isPending || exportingEntryId !== null}
              >
                {exportingEntryId === selectedEntry.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                {exportingEntryId === selectedEntry.id
                  ? "Exportando PDF..."
                  : "Exportar esta resposta (PDF)"}
              </Button>
            </div>

            <ResponseBlock title="Resumo" items={[selectedEntry.response.summary]} />
            {selectedEntry.response.proposalDraft ? (
              <ResponseBlock
                title="Rascunho de proposta"
                items={[selectedEntry.response.proposalDraft]}
              />
            ) : null}
            {selectedEntry.response.proposalSections.length > 0 ? (
              <ResponseBlock
                title="Secoes sugeridas da proposta"
                items={selectedEntry.response.proposalSections}
              />
            ) : null}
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
