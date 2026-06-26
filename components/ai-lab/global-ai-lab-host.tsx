"use client";

import { useMemo, useState } from "react";
import { Bot, Loader2, MessageSquareText, Send, Sparkles } from "lucide-react";
import { usePathname } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  AI_LAB_ASSISTANT_PROMPT_VERSION,
  buildAiLabAssistantSystemPrompt
} from "@/lib/ai-lab/assistant-prompt";
import { resolveAiLabWorkspacePageContext } from "@/lib/ai-lab/page-context";
import { useAiLabChat } from "@/hooks/use-ai-lab";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type GlobalAiLabHostProps = {
  assistantProfile: {
    companyName: string | null;
    tradeName: string | null;
    cnpj: string | null;
    primaryCnaeCode: string | null;
    primaryCnaeDescription: string | null;
    secondaryCnaeDescriptions: string[];
    planName: string | null;
    planKey: string | null;
  } | null;
};

export function GlobalAiLabHost({ assistantProfile }: GlobalAiLabHostProps) {
  const pathname = usePathname() ?? "/";
  const pageContext = useMemo(() => resolveAiLabWorkspacePageContext(pathname), [pathname]);
  const { sendMessage, isLoading } = useAiLabChat();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const quickQuestions = useMemo(
    () => [
      `O que eu faço nesta tela de ${pageContext.title.toLowerCase()}?`,
      "Como personalizo minha empresa no sistema?",
      "Onde eu vejo os editais mais relevantes?",
      "Como interpretar os números e alertas desta tela?",
    ],
    [pageContext.title]
  );

  async function submitMessage(message: string) {
    const trimmed = message.trim();
    if (!trimmed || isLoading) {
      return;
    }

    setMessages((current) => [...current, { role: "user", content: trimmed }]);
    setDraft("");
    setError(null);

    const result = await sendMessage({
      message: trimmed,
      pageType: "workspace",
      analysisMode: "quick",
      context: {
        assistant: {
          assistantName: "AI LAB",
          systemPrompt: buildAiLabAssistantSystemPrompt(assistantProfile),
          promptVersion: AI_LAB_ASSISTANT_PROMPT_VERSION,
          currentPath: pageContext.path,
          currentPageTitle: pageContext.title,
          currentPageDescription: pageContext.description ?? null,
          currentModule: pageContext.module ?? null,
          currentHelpHint: pageContext.helpHint ?? null,
          companyName: assistantProfile?.companyName ?? null,
          tradeName: assistantProfile?.tradeName ?? null,
          cnpj: assistantProfile?.cnpj ?? null,
          primaryCnaeCode: assistantProfile?.primaryCnaeCode ?? null,
          primaryCnaeDescription: assistantProfile?.primaryCnaeDescription ?? null,
          secondaryCnaeDescriptions: assistantProfile?.secondaryCnaeDescriptions ?? [],
          planName: assistantProfile?.planName ?? null,
          planKey: assistantProfile?.planKey ?? null,
          source: "global-widget",
        },
        workspace: {
          currentPath: pageContext.path,
          currentTitle: pageContext.title,
          currentDescription: pageContext.description ?? null,
        }
      }
    });

    if (!result) {
      setError("Não consegui obter resposta do AI LAB agora.");
      return;
    }

    setMessages((current) => [...current, { role: "assistant", content: result.answer }]);
  }

  return (
    <>
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3">
        {open ? null : (
          <div className="max-w-[18rem] rounded-2xl border border-cyan-400/20 bg-slate-950/95 px-4 py-3 text-left shadow-2xl shadow-cyan-950/30 backdrop-blur">
            <div className="flex items-center gap-2 text-cyan-200">
              <Sparkles className="h-4 w-4" />
              <span className="text-sm font-semibold">AI LAB</span>
            </div>
            <p className="mt-1 text-xs leading-5 text-slate-300">
              Pergunte sobre a tela atual, sobre o fluxo do produto ou sobre como usar o LicitaCheck.
            </p>
          </div>
        )}

        <Button
          type="button"
          onClick={() => setOpen(true)}
          className="pointer-events-auto h-14 rounded-full bg-cyan-500 px-5 text-sm font-semibold text-slate-950 shadow-xl shadow-cyan-900/30 hover:bg-cyan-400"
        >
          <MessageSquareText className="mr-2 h-4 w-4" />
          AI LAB
        </Button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-[92vw] max-w-md flex-col gap-0 p-0">
          <SheetHeader className="border-b border-border px-5 py-4 text-left">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-cyan-500" />
              <SheetTitle>AI LAB</SheetTitle>
            </div>
            <SheetDescription>
              Assistente oficial do LicitaCheck para dúvidas da tela atual e do produto inteiro.
            </SheetDescription>
            <div className="flex flex-wrap gap-2 pt-1">
              <Badge variant="secondary">Prompt v{AI_LAB_ASSISTANT_PROMPT_VERSION}</Badge>
              <Badge variant="outline">{pageContext.title}</Badge>
            </div>
          </SheetHeader>

          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Me diga o que você quer entender nesta tela. Eu te respondo com passos curtos e objetivo prático.
                </p>
                <div className="flex flex-wrap gap-2">
                  {quickQuestions.map((question) => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => void submitMessage(question)}
                      className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                      disabled={isLoading}
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((message, index) => (
              <article
                key={`${message.role}-${index}`}
                className={`rounded-2xl border p-3 text-sm leading-6 ${
                  message.role === "user"
                    ? "border-cyan-400/20 bg-cyan-500/10"
                    : "border-border bg-card"
                }`}
              >
                <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  {message.role === "user" ? <span>Você</span> : <span>AI LAB</span>}
                </div>
                <div className="whitespace-pre-wrap">{message.content}</div>
              </article>
            ))}

            {isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>AI LAB está pensando...</span>
              </div>
            ) : null}

            {error ? (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            ) : null}
          </div>

          <div className="border-t border-border p-4">
            <div className="space-y-3">
              <Textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Digite sua dúvida sobre a tela atual..."
                rows={3}
                className="resize-none"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void submitMessage(draft);
                  }
                }}
              />
              <Button
                type="button"
                onClick={() => void submitMessage(draft)}
                disabled={!draft.trim() || isLoading}
                className="w-full"
              >
                {isLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-2 h-4 w-4" />
                )}
                Enviar
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
