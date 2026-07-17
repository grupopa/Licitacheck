"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Bot, Loader2, Send, Sparkles, X } from "lucide-react";
import { usePathname } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Simple Markdown Renderer
// ---------------------------------------------------------------------------

function MarkdownContent({ content }: { content: string }) {
  const formatted = content
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^#+\s*/g, '')
    .replace(/^[-*]\s/gm, '• ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/```[\s\S]*?```/g, (match) => match.replace(/```/g, ''))
    .trim();

  const paragraphs = formatted.split(/\n\n+/);

  return (
    <div className="space-y-1.5">
      {paragraphs.map((para, i) => (
        <p key={i} className="text-sm text-card-foreground leading-relaxed whitespace-pre-wrap">
          {para}
        </p>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type AiLabChatEnvelope = {
  answer?: string;
  confidence?: string;
  limitations?: string[];
  sources?: string[];
  error?: string;
};

const QUICK_QUESTIONS = [
  "Qual meu risco hoje?",
  "O que eu preciso fazer agora?",
  "Tenho documentos vencendo?",
  "Como estão minhas licitações?",
];

function resolvePageType(pathname: string): string {
  if (pathname.includes("/radar/detalhe")) return "opportunity_details";
  if (pathname.includes("/radar")) return "radar";
  if (pathname.includes("/dashboard")) return "dashboard";
  if (pathname.includes("/proposta")) return "proposal";
  if (pathname.includes("/monitoring")) return "monitoring";
  if (pathname.includes("/ferramentas") || pathname.includes("/tools")) return "tools";
  if (pathname.includes("/relatorios") || pathname.includes("/reports")) return "reports";
  if (pathname.includes("/notifications") || pathname.includes("/notificacoes")) return "notifications";
  if (pathname.includes("/calendar") || pathname.includes("/agenda")) return "calendar";
  return "generic";
}

export function CopilotoChat() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const sendMessage = useCallback(async (message: string) => {
    const trimmed = message.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setDraft("");
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/ai-lab/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          analysisMode: "quick",
          context: {
            sourceApp: "licitacheck",
            currentRoute: pathname,
            currentPageType: resolvePageType(pathname),
            opportunity: undefined,
          },
        }),
      });

      const data: AiLabChatEnvelope = await res.json();

      // A API retorna { answer: "...", confidence: "...", ... }
      const answer = data?.answer;

      if (!res.ok || !answer) {
        const fallback = data?.error ?? "Não consegui processar sua pergunta agora. Tente de novo em alguns instantes.";
        setError(fallback);
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: fallback },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: answer },
        ]);
      }
    } catch {
      setError("Erro de conexão");
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Erro de conexão. Tente novamente." },
      ]);
    } finally {
      setLoading(false);
    }
  }, [loading, pathname]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(draft);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-[1000] flex h-14 w-14 items-center justify-center rounded-full p-3 bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 active:scale-95"
        aria-label="Abrir AI Lab"
      >
        <Sparkles className="h-6 w-6" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 z-[1000] flex h-[32rem] max-h-[80vh] w-[24rem] max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-neutral-200 bg-primary/5 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <Bot className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-neutral-900">AI Lab</p>
            <p className="text-xs text-neutral-500">Assistente de licitações</p>
          </div>
        </div>
        <button
          onClick={() => setOpen(false)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900"
          aria-label="Fechar AI Lab"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <Sparkles className="h-8 w-8 text-primary/40" />
            <p className="text-sm text-neutral-500">
              Olá! Sou seu assistente AI Lab.
              <br />
              Pergunte qualquer coisa sobre suas oportunidades.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => void sendMessage(q)}
                  className="rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs text-neutral-500 hover:bg-neutral-100/60 hover:text-neutral-900"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg, i) => (
              <div
                key={i}
                className={cn(
                  "flex gap-2",
                  msg.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                {msg.role === "assistant" && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <Bot className="h-4 w-4 text-primary" />
                  </div>
                )}
                <div
                  className={cn(
                    "max-w-[80%] rounded-2xl px-3 py-2",
                    msg.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-neutral-100"
                  )}
                >
                  {msg.role === "assistant" ? (
                    <MarkdownContent content={msg.content} />
                  ) : (
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-neutral-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-xs">Processando...</span>
              </div>
            )}
            {error && (
              <Badge variant="destructive" className="text-xs">
                {error}
              </Badge>
            )}
          </div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-neutral-200 p-3">
        <div className="flex items-end gap-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Pergunte algo..."
            className="min-h-[40px] max-h-[120px] resize-none text-sm"
            rows={1}
            disabled={loading}
          />
          <Button
            size="icon"
            onClick={() => void sendMessage(draft)}
            disabled={loading || !draft.trim()}
            className="shrink-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}