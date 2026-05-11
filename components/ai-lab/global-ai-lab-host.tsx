"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  Bot,
  ChevronRight,
  Loader2,
  Send,
  Sparkles,
  X,
  Zap,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { useAiLabPageContext } from "@/hooks/use-ai-lab-page-context";
import type {
  AiLabChatResponse,
  AiLabPageType,
  AiLabQuickAction,
} from "@/types/ai-lab-context";

// ---------------------------------------------------------------------------
// Quick actions per page type
// ---------------------------------------------------------------------------

function getQuickActions(pageType: AiLabPageType): AiLabQuickAction[] {
  switch (pageType) {
    case "opportunity_details":
      return [
        {
          id: "summarize_object",
          label: "Resumir objeto",
          analysisMode: "quick",
          defaultMessage: "Resuma o objeto desta licitação em linguagem simples.",
        },
        {
          id: "analyze_participation",
          label: "Posso participar?",
          analysisMode: "deep",
          defaultMessage: "Analise se posso participar desta licitação e quais são os principais riscos.",
        },
        {
          id: "document_checklist",
          label: "Checklist de documentos",
          analysisMode: "deep",
          defaultMessage: "Gere um checklist completo dos documentos necessários para habilitação.",
        },
        {
          id: "critical_deadlines",
          label: "Prazos críticos",
          analysisMode: "quick",
          defaultMessage: "Liste os prazos críticos desta licitação.",
        },
        {
          id: "identify_risks",
          label: "Riscos e cláusulas",
          analysisMode: "deep",
          defaultMessage: "Identifique os riscos e cláusulas restritivas do edital.",
        },
        {
          id: "generate_clarification",
          label: "Pedido de esclarecimento",
          analysisMode: "deep",
          defaultMessage: "Gere um pedido de esclarecimento para os pontos ambíguos do edital.",
        },
      ];
    case "radar":
      return [
        {
          id: "explain_opportunity",
          label: "Explicar esta oportunidade",
          analysisMode: "quick",
          defaultMessage: "Explique por que esta oportunidade apareceu no meu radar.",
        },
        {
          id: "best_opportunities",
          label: "Melhores oportunidades",
          analysisMode: "quick",
          defaultMessage: "Quais são as melhores oportunidades disponíveis agora no radar?",
        },
      ];
    case "organization":
      return [
        {
          id: "action_today",
          label: "O que fazer hoje?",
          analysisMode: "quick",
          defaultMessage: "O que precisa de ação urgente hoje no meu pipeline de licitações?",
        },
        {
          id: "delayed_bids",
          label: "Licitações atrasadas",
          analysisMode: "quick",
          defaultMessage: "Quais licitações no meu pipeline estão com risco de atraso?",
        },
        {
          id: "weekly_plan",
          label: "Plano da semana",
          analysisMode: "quick",
          defaultMessage: "Monte um plano de trabalho para esta semana com base nas minhas licitações.",
        },
      ];
    case "calendar":
      return [
        {
          id: "urgent_deadlines",
          label: "Prazos urgentes",
          analysisMode: "quick",
          defaultMessage: "Quais prazos vencem primeiro na minha agenda?",
        },
        {
          id: "today_summary",
          label: "Resumo de hoje",
          analysisMode: "quick",
          defaultMessage: "Resuma os compromissos de hoje relacionados às minhas licitações.",
        },
      ];
    case "proposal":
      return [
        {
          id: "review_proposal",
          label: "Revisar proposta",
          analysisMode: "deep",
          defaultMessage: "Revise a proposta e indique pontos que precisam de atenção antes do envio.",
        },
        {
          id: "check_missing_data",
          label: "Dados faltantes",
          analysisMode: "quick",
          defaultMessage: "Verifique se há dados faltantes na proposta.",
        },
      ];
    case "monitoring":
      return [
        {
          id: "summarize_movements",
          label: "Resumir movimentações",
          analysisMode: "quick",
          defaultMessage: "Resuma as movimentações recentes desta licitação monitorada.",
        },
        {
          id: "deadline_risk",
          label: "Risco de prazo",
          analysisMode: "quick",
          defaultMessage: "Há risco de prazo nas movimentações mais recentes?",
        },
      ];
    case "dashboard":
      return [
        {
          id: "daily_briefing",
          label: "Briefing do dia",
          analysisMode: "quick",
          defaultMessage: "Me dê um briefing rápido sobre minhas licitações para hoje.",
        },
      ];
    default:
      return [
        {
          id: "what_can_i_do",
          label: "O que posso fazer aqui?",
          analysisMode: "quick",
          defaultMessage: "O que posso fazer nesta tela do LicitaCheck?",
        },
        {
          id: "next_step",
          label: "Próximo passo",
          analysisMode: "quick",
          defaultMessage: "Me ajude a decidir o próximo passo nas minhas licitações.",
        },
      ];
  }
}

function getContextLabel(pageType: AiLabPageType): string {
  const labels: Record<AiLabPageType, string> = {
    dashboard: "Início",
    radar: "Radar de Oportunidades",
    opportunity_details: "Detalhe da Licitação",
    organization: "Minhas Licitações",
    calendar: "Agenda",
    proposal: "Proposta",
    monitoring: "Monitoramento",
    ai_lab_workspace: "AI LAB Workspace",
    generic: "Workspace",
  };
  return labels[pageType] ?? "Workspace";
}

// ---------------------------------------------------------------------------
// Simple markdown-like renderer
// ---------------------------------------------------------------------------

function renderAnswer(text: string) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let key = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line === undefined) continue;

    if (line.startsWith("### ")) {
      elements.push(
        <p key={key++} className="mt-3 mb-1 text-xs font-semibold uppercase tracking-wider text-white/50 first:mt-0">
          {line.slice(4)}
        </p>
      );
    } else if (line.startsWith("- ")) {
      elements.push(
        <p key={key++} className="flex gap-2 text-sm text-white/80">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
          <span>{line.slice(2)}</span>
        </p>
      );
    } else if (line.startsWith("_") && line.endsWith("_")) {
      elements.push(
        <p key={key++} className="mt-2 text-xs text-white/40 italic">
          {line.slice(1, -1)}
        </p>
      );
    } else if (line.trim()) {
      elements.push(
        <p key={key++} className="text-sm text-white/80">
          {line}
        </p>
      );
    }
  }

  return <div className="space-y-1">{elements}</div>;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  confidence?: "low" | "medium" | "high";
  limitations?: string[];
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function GlobalAiLabHost() {
  const pathname = usePathname();
  const context = useAiLabPageContext();
  const quickActions = getQuickActions(context.currentPageType);
  const contextLabel = getContextLabel(context.currentPageType);

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setError(null);
  }, [pathname]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  useEffect(() => {
    if (isOpen) {
      window.setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  const sendMessage = useCallback(
    async (
      message: string,
      quickActionId?: string,
      analysisMode: "quick" | "deep" = "quick"
    ) => {
      const trimmed = message.trim();
      if (!trimmed || isLoading) return;

      const userMsg: ConversationMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: trimmed,
      };

      setMessages((prev) => [...prev, userMsg]);
      setInputValue("");
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/ai-lab/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            quickActionId: quickActionId ?? null,
            analysisMode,
            context: {
              sourceApp: context.sourceApp,
              currentRoute: context.currentRoute,
              currentPageType: context.currentPageType,
              opportunity: context.opportunity ?? null,
            },
          }),
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as {
            message?: string;
          };
          throw new Error(
            body.message ?? "AI LAB está temporariamente indisponível."
          );
        }

        const data = (await response.json()) as AiLabChatResponse;

        const assistantMsg: ConversationMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.answer,
          confidence: data.confidence,
          limitations: data.limitations,
        };

        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "AI LAB está temporariamente indisponível. Tente novamente em instantes.";
        setError(msg);
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
      } finally {
        setIsLoading(false);
      }
    },
    [context, isLoading]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(inputValue);
    }
  };

  const hasContext =
    context.currentPageType === "opportunity_details" ||
    context.currentPageType === "proposal";

  return (
    <>
      {/* Floating button */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title="Abrir AI LAB"
        className={cn(
          "fixed bottom-6 right-6 z-[90] flex h-13 w-13 items-center justify-center rounded-2xl shadow-lg transition-all duration-200 print:hidden",
          "bg-[#1D4ED8] text-white hover:bg-[#1E40AF] hover:shadow-[0_0_20px_rgba(29,78,216,0.5)]",
          "ring-1 ring-white/10",
          isOpen && "opacity-0 pointer-events-none"
        )}
        style={{ height: 52, width: 52 }}
      >
        <Sparkles className="h-5 w-5" />
      </button>

      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-[96] bg-black/40 backdrop-blur-[1px] transition-opacity print:hidden",
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={() => setIsOpen(false)}
      />

      {/* Drawer */}
      <aside
        className={cn(
          "fixed inset-y-0 right-0 z-[97] flex w-full flex-col bg-[#0F172A] shadow-2xl transition-transform duration-250 ease-out print:hidden",
          "sm:w-[400px]",
          isOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1D4ED8]">
            <Bot className="h-4 w-4 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white">AI LAB</p>
            <p className="truncate text-xs text-white/40">{contextLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/40 transition-colors hover:bg-white/10 hover:text-white"
            title="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <EmptyState
              contextLabel={contextLabel}
              hasContext={hasContext}
              quickActions={quickActions}
              onQuickAction={(action) =>
                void sendMessage(action.defaultMessage, action.id, action.analysisMode)
              }
            />
          ) : (
            <div className="space-y-4">
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              {isLoading && <TypingIndicator />}
              {error && <ErrorBanner message={error} onRetry={() => setError(null)} />}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Quick actions — shown below messages when conversation started */}
        {messages.length > 0 && !isLoading && (
          <div className="shrink-0 border-t border-white/10 px-4 py-3">
            <div className="flex flex-wrap gap-2">
              {quickActions.slice(0, 3).map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() =>
                    void sendMessage(action.defaultMessage, action.id, action.analysisMode)
                  }
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/60 transition-colors hover:border-white/20 hover:bg-white/10 hover:text-white/90"
                >
                  {action.analysisMode === "deep" && (
                    <Zap className="h-3 w-3 text-blue-400" />
                  )}
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <div className="shrink-0 border-t border-white/10 p-4">
          <div className="flex items-end gap-2 rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10 focus-within:ring-[#1D4ED8]/60">
            <textarea
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Pergunte sobre esta licitação..."
              rows={1}
              className="flex-1 resize-none bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
              style={{ maxHeight: 120 }}
              disabled={isLoading}
            />
            <button
              type="button"
              onClick={() => void sendMessage(inputValue)}
              disabled={isLoading || !inputValue.trim()}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40"
              title="Enviar"
            >
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          <p className="mt-2 text-center text-[10px] text-white/20">
            AI LAB analisa com base nos documentos do edital.
          </p>
        </div>

        {/* Footer link to full workspace */}
        <div className="shrink-0 border-t border-white/10 px-4 py-3">
          <Link
            href={"/analyses" as Route}
            onClick={() => setIsOpen(false)}
            className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs text-white/30 transition-colors hover:text-white/60"
          >
            Abrir workspace completo
            <ChevronRight className="h-3 w-3" />
          </Link>
        </div>
      </aside>
    </>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function EmptyState({
  contextLabel,
  hasContext,
  quickActions,
  onQuickAction,
}: {
  contextLabel: string;
  hasContext: boolean;
  quickActions: AiLabQuickAction[];
  onQuickAction: (action: AiLabQuickAction) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-white/5 bg-white/[0.03] px-4 py-4">
        <p className="text-xs font-medium text-white/40 uppercase tracking-wider mb-1">
          Contexto atual
        </p>
        <p className="text-sm text-white/70">{contextLabel}</p>
        {!hasContext && (
          <p className="mt-2 text-xs text-white/30">
            Abra uma licitação para análise detalhada.
          </p>
        )}
      </div>

      <div>
        <p className="mb-3 text-xs font-medium uppercase tracking-wider text-white/30">
          Ações rápidas
        </p>
        <div className="space-y-2">
          {quickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={() => onQuickAction(action)}
              className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3 text-left text-sm text-white/70 transition-all hover:border-white/10 hover:bg-white/[0.07] hover:text-white/90"
            >
              {action.analysisMode === "deep" ? (
                <Zap className="h-3.5 w-3.5 shrink-0 text-blue-400" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-white/30" />
              )}
              <span>{action.label}</span>
              <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-white/20" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: ConversationMessage }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#1D4ED8] px-4 py-3">
          <p className="text-sm text-white">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-2xl rounded-bl-md border border-white/5 bg-white/[0.04] px-4 py-4">
        {renderAnswer(message.content)}
        {message.limitations && message.limitations.length > 0 && (
          <p className="mt-3 text-xs text-white/30 italic border-t border-white/5 pt-2">
            {message.limitations[0]}
          </p>
        )}
      </div>
      {message.confidence === "low" && (
        <p className="text-[10px] text-white/25 px-1">
          Resposta baseada em contexto limitado. Para análise completa, processe o edital.
        </p>
      )}
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-3 rounded-2xl rounded-bl-md border border-white/5 bg-white/[0.04] px-4 py-4">
      <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
      <p className="text-sm text-white/50">AI LAB analisando...</p>
    </div>
  );
}

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
      <div className="min-w-0">
        <p className="text-sm text-red-300">{message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 text-xs text-red-400 underline hover:text-red-300"
        >
          Tentar novamente
        </button>
      </div>
    </div>
  );
}
