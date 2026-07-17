"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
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
import { useAiLabRegisteredContext } from "@/contexts/ai-lab-context";
import type {
  AiLabChatResponse,
  AiLabOpportunityContext,
  AiLabPageType,
  AiLabQuickAction,
} from "@/types/ai-lab-context";
import type { AiLabRadarSummary } from "@/contexts/ai-lab-context";

// ---------------------------------------------------------------------------
// Quick actions
// ---------------------------------------------------------------------------

function getQuickActions(
  pageType: AiLabPageType,
  hasOpportunity: boolean,
  radarSummary?: AiLabRadarSummary | null
): AiLabQuickAction[] {
  if (pageType === "opportunity_details" || pageType === "proposal") {
    if (hasOpportunity) {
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
    }
    return [
      {
        id: "what_can_i_do",
        label: "O que posso fazer aqui?",
        analysisMode: "quick",
        defaultMessage: "O que posso fazer nesta tela do LicitaCheck?",
      },
    ];
  }

  if (pageType === "radar") {
    if (hasOpportunity) {
      return [
        {
          id: "summarize_object",
          label: "Resumir esta licitação",
          analysisMode: "quick",
          defaultMessage: "Resuma o objeto desta licitação do radar.",
        },
        {
          id: "analyze_participation",
          label: "Posso participar?",
          analysisMode: "quick",
          defaultMessage: "Analise se esta licitação do radar é uma boa oportunidade.",
        },
        {
          id: "critical_deadlines",
          label: "Prazo desta licitação",
          analysisMode: "quick",
          defaultMessage: "Qual o prazo desta licitação e o que precisa ser feito?",
        },
      ];
    }

    const topItemsText =
      radarSummary && radarSummary.topItems.length > 0
        ? "\n\nOportunidades visíveis:\n" +
          radarSummary.topItems
            .map(
              (item, i) =>
                `${i + 1}. ${item.object} — ${item.agency}${item.uf ? ` (${item.uf})` : ""}${item.estimatedValue ? ` — ${item.estimatedValue}` : ""}${item.disputeDate ? ` — Disputa: ${item.disputeDate}` : ""}`
            )
            .join("\n")
        : "";

    const totalLabel = radarSummary?.totalVisible
      ? ` (${radarSummary.totalVisible} visíveis)`
      : "";

    return [
      {
        id: "best_opportunities",
        label: `Melhores oportunidades${totalLabel}`,
        analysisMode: "quick",
        defaultMessage: `Quais são as melhores oportunidades no radar agora?${topItemsText}`,
      },
      {
        id: "summarize_radar",
        label: "Resumir lista do radar",
        analysisMode: "quick",
        defaultMessage: `Resuma as oportunidades visíveis no radar.${topItemsText}`,
      },
      {
        id: "what_can_i_do",
        label: "Como usar o radar?",
        analysisMode: "quick",
        defaultMessage: "Como funciona o radar de oportunidades e como posso usá-lo melhor?",
      },
    ];
  }

  if (pageType === "organization") {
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
  }

  if (pageType === "calendar") {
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
  }

  if (pageType === "monitoring") {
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
  }

  if (pageType === "tools") {
    return [
      {
        id: "tool_best_fit",
        label: "Qual ferramenta usar",
        analysisMode: "quick",
        defaultMessage: "Com base na minha necessidade, qual ferramenta devo usar agora e por quê?",
      },
      {
        id: "qualification_checklist",
        label: "Checklist habilitação",
        analysisMode: "deep",
        defaultMessage: "Monte um checklist objetivo de habilitação e certidões para eu executar hoje.",
      },
      {
        id: "price_search_strategy",
        label: "Estratégia de precificação",
        analysisMode: "quick",
        defaultMessage: "Me dê uma estratégia prática para levantar preços de referência e defender meu valor.",
      },
    ];
  }

  // @ts-expect-error AI Lab deprecated; stub AiLabPageType may not include all values
  if (pageType === "reports") {
    return [
      {
        id: "executive_summary",
        label: "Resumo executivo",
        analysisMode: "quick",
        defaultMessage: "Me ajude a estruturar um resumo executivo claro para decisão de participação.",
      },
      {
        id: "risk_report_focus",
        label: "Foco em riscos",
        analysisMode: "deep",
        defaultMessage: "Quais blocos de risco não podem faltar em um relatório consultivo de licitação?",
      },
    ];
  }

  if (pageType === "notifications") {
    return [
      {
        id: "notification_triage",
        label: "Priorizar alertas",
        analysisMode: "quick",
        defaultMessage: "Como priorizar os alertas e quais devem virar ação imediata?",
      },
      {
        id: "notification_playbook",
        label: "Plano de ação",
        analysisMode: "quick",
        defaultMessage: "Me dê um playbook curto para tratar notificações de licitações sem perder prazo.",
      },
    ];
  }

  if (pageType === "account") {
    return [
      {
        id: "account_setup_review",
        label: "Revisar configuração",
        analysisMode: "quick",
        defaultMessage: "Quais configurações da conta devo revisar para operar com segurança e produtividade?",
      },
      {
        id: "plan_upgrade_guidance",
        label: "Quando fazer upgrade",
        analysisMode: "quick",
        defaultMessage: "Com base no uso do produto, quando vale migrar de plano e qual ganho prático esperar?",
      },
    ];
  }

  if (pageType === "admin") {
    return [
      {
        id: "admin_health_check",
        label: "Saúde operacional",
        analysisMode: "quick",
        defaultMessage: "Quais indicadores devo acompanhar para garantir saúde operacional da plataforma?",
      },
      {
        id: "admin_priority_actions",
        label: "Prioridades da semana",
        analysisMode: "quick",
        defaultMessage: "Me ajude a definir as prioridades da semana para estabilidade e crescimento do produto.",
      },
    ];
  }

  if (pageType === "dashboard") {
    return [
      {
        id: "daily_briefing",
        label: "Briefing do dia",
        analysisMode: "quick",
        defaultMessage: "Me dê um briefing rápido sobre minhas licitações para hoje.",
      },
    ];
  }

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

function getContextLabel(
  pageType: AiLabPageType,
  opportunity?: AiLabOpportunityContext | null,
  radarSummary?: AiLabRadarSummary | null
): string {
  if (pageType === "opportunity_details" || pageType === "proposal") {
    if (opportunity?.agency && opportunity?.object) {
      const agency = opportunity.agency.length > 28
        ? opportunity.agency.slice(0, 28) + "…"
        : opportunity.agency;
      return agency;
    }
    if (opportunity?.agency) return opportunity.agency;
    return pageType === "proposal" ? "Proposta" : "Detalhe da Licitação";
  }

  if (pageType === "radar") {
    if (radarSummary?.totalVisible) {
      return `Radar — ${radarSummary.totalVisible} oportunidade${radarSummary.totalVisible !== 1 ? "s" : ""}`;
    }
    return "Radar de Oportunidades";
  }

  const labels: Record<string, string> = {
    dashboard: "Início",
    radar: "Radar de Oportunidades",
    opportunity_details: "Detalhe da Licitação",
    organization: "Minhas Licitações",
    calendar: "Agenda",
    proposal: "Proposta",
    monitoring: "Monitoramento",
    tools: "Ferramentas",
    reports: "Relatórios",
    notifications: "Notificações",
    account: "Conta e Preferências",
    admin: "Administração",
    ai_lab_workspace: "AI LAB Workspace",
    generic: "Workspace",
  };
  return labels[pageType] ?? "Workspace";
}

// ---------------------------------------------------------------------------
// Markdown-like renderer
// ---------------------------------------------------------------------------

function renderAnswer(text: string) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let key = 0;

  for (const line of lines) {
    if (line === undefined) continue;
    if (line.startsWith("### ")) {
      elements.push(
        <p key={key++} className="mt-3 mb-1 text-xs font-semibold uppercase tracking-wider text-neutral-900/50 first:mt-0">
          {line.slice(4)}
        </p>
      );
    } else if (line.startsWith("- ")) {
      elements.push(
        <p key={key++} className="flex gap-2 text-sm text-neutral-900/80">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
          <span>{line.slice(2)}</span>
        </p>
      );
    } else if (line.startsWith("_") && line.endsWith("_")) {
      elements.push(
        <p key={key++} className="mt-2 text-xs text-neutral-900/40 italic">
          {line.slice(1, -1)}
        </p>
      );
    } else if (line.trim()) {
      elements.push(
        <p key={key++} className="text-sm text-neutral-900/80">{line}</p>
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
  sources?: string[];
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function GlobalAiLabHost() {
  const pathname = usePathname();
  const routeCtx = useAiLabPageContext();
  const registered = useAiLabRegisteredContext();

  // Merge: registered context takes precedence over route-based fallback
  // @ts-expect-error AI Lab deprecated; stubs may not include all context fields
  const pageType = registered.pageType ?? routeCtx.currentPageType;
  // @ts-expect-error AI Lab deprecated; stubs may not include all context fields
  const opportunity = registered.opportunity ?? routeCtx.opportunity ?? null;
  const radarSummary = registered.radarSummary ?? null;

  const hasOpportunity = Boolean(
    opportunity && (opportunity.id || opportunity.object)
  );

  const quickActions = useMemo(
    () => getQuickActions(pageType, hasOpportunity, radarSummary),
    [pageType, hasOpportunity, radarSummary]
  );

  const contextLabel = useMemo(
    () => getContextLabel(pageType, opportunity, radarSummary),
    [pageType, opportunity, radarSummary]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Clear error and messages when navigating
  useEffect(() => {
    setError(null);
    setMessages([]);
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

      const contextPayload = {
        sourceApp: "licitacheck" as const,
        currentRoute: pathname,
        currentPageType: pageType,
        opportunity: opportunity ?? null,
      };

      if (process.env.NODE_ENV === "development") {
        console.debug("[AI LAB] context payload", {
          currentPageType: contextPayload.currentPageType,
          currentRoute: contextPayload.currentRoute,
          hasOpportunity: Boolean(contextPayload.opportunity),
          opportunityId: contextPayload.opportunity?.id,
          hasObject: Boolean(contextPayload.opportunity?.object),
          quickActionId,
          analysisMode,
        });
      }

      try {
        const response = await fetch("/api/ai-lab/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            quickActionId: quickActionId ?? null,
            analysisMode,
            context: contextPayload,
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
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: data.answer,
            confidence: (data.confidence ?? "high") as ConversationMessage["confidence"],
            limitations: data.limitations,
            sources: data.sources,
          },
        ]);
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
    [isLoading, opportunity, pageType, pathname]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(inputValue);
    }
  };

  return (
    <>
      {/* Floating button */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title="Abrir AI LAB"
        className={cn(
          "fixed bottom-6 right-6 z-[90] flex h-13 w-13 items-center justify-center rounded-2xl p-3 shadow-lg transition-all duration-200 print:hidden",
          "bg-primary/90 text-neutral-900 hover:bg-primary/80 hover:shadow-[0_0_20px_rgba(29,78,216,0.5)]",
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
          "fixed inset-y-0 right-0 z-[97] flex w-full flex-col bg-white shadow-2xl transition-transform duration-250 ease-out print:hidden",
          "sm:w-[400px]",
          isOpen ? "translate-x-0" : "translate-x-full"
        )}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/90">
            <Bot className="h-4 w-4 text-neutral-900" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-neutral-900">AI LAB</p>
            <p className="truncate text-xs text-neutral-900/40">{contextLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-900/40 transition-colors hover:bg-white/10 hover:text-neutral-900"
            title="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Opportunity pill */}
        {hasOpportunity && opportunity?.object && (
          <div className="shrink-0 border-b border-white/5 px-4 py-2">
            <p className="line-clamp-2 text-xs text-neutral-900/50">{opportunity.object}</p>
          </div>
        )}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <EmptyState
              contextLabel={contextLabel}
              hasOpportunity={hasOpportunity}
              pageType={pageType}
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

        {/* Quick actions — compact strip after first message */}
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
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-neutral-900/60 transition-colors hover:border-white/20 hover:bg-white/10 hover:text-neutral-900/90"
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
          <div className="flex items-end gap-2 rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10 focus-within:ring-primary/60">
            <textarea
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                hasOpportunity
                  ? "Pergunte sobre esta licitação..."
                  : "Pergunte sobre licitações..."
              }
              rows={1}
              className="flex-1 resize-none bg-transparent text-sm text-neutral-900 placeholder:text-neutral-900/30 focus:outline-none"
              style={{ maxHeight: 120 }}
              disabled={isLoading}
            />
            <button
              type="button"
              onClick={() => void sendMessage(inputValue)}
              disabled={isLoading || !inputValue.trim()}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/90 text-neutral-900 transition-colors hover:bg-primary/80 disabled:opacity-40"
              title="Enviar"
            >
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          <p className="mt-2 text-center text-xs text-neutral-900/20">
            AI LAB responde em qualquer tela e aprofunda com documentos quando disponiveis.
          </p>
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-white/10 px-4 py-3">
          <Link
            href={"/analyses" as Route}
            onClick={() => setIsOpen(false)}
            className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs text-neutral-900/30 transition-colors hover:text-neutral-900/60"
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
  hasOpportunity,
  pageType,
  quickActions,
  onQuickAction,
}: {
  contextLabel: string;
  hasOpportunity: boolean;
  pageType: AiLabPageType;
  quickActions: AiLabQuickAction[];
  onQuickAction: (action: AiLabQuickAction) => void;
}) {
  const noContextPages = new Set<AiLabPageType>(["dashboard", "generic"]);

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-white/5 bg-white/[0.03] px-4 py-4">
        <p className="text-xs font-medium text-neutral-900/40 uppercase tracking-wider mb-1">
          Contexto atual
        </p>
        <p className="text-sm text-neutral-900/70">{contextLabel}</p>
        {!hasOpportunity && noContextPages.has(pageType) && (
          <p className="mt-2 text-xs text-neutral-900/30">
            Posso responder agora; abra uma licitação para analise documental detalhada.
          </p>
        )}
        {!hasOpportunity &&
          (pageType === "opportunity_details" || pageType === "proposal") && (
            <p className="mt-2 text-xs text-amber-400/70">
              Aguardando carregamento da licitação...
            </p>
          )}
      </div>

      <div>
        <p className="mb-3 text-xs font-medium uppercase tracking-wider text-neutral-900/30">
          Ações rápidas
        </p>
        <div className="space-y-2">
          {quickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={() => onQuickAction(action)}
              className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-4 py-3 text-left text-sm text-neutral-900/70 transition-all hover:border-white/10 hover:bg-white/[0.07] hover:text-neutral-900/90"
            >
              {action.analysisMode === "deep" ? (
                <Zap className="h-3.5 w-3.5 shrink-0 text-blue-400" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-neutral-900/30" />
              )}
              <span>{action.label}</span>
              <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-neutral-900/20" />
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
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary/90 px-4 py-3">
          <p className="text-sm text-neutral-900">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-2xl rounded-bl-md border border-white/5 bg-white/[0.04] px-4 py-4">
        {renderAnswer(message.content)}
        {message.sources && message.sources.length > 0 && message.sources[0] !== "AI LAB" ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.sources.slice(0, 4).map((source, index) => (
              <span
                key={index}
                className="rounded-full border border-blue-400/20 bg-blue-500/10 px-2 py-0.5 text-xs text-blue-300"
              >
                {source}
              </span>
            ))}
          </div>
        ) : null}
        {message.limitations && message.limitations.length > 0 && (
          <p className="mt-3 text-xs text-neutral-900/30 italic border-t border-white/5 pt-2">
            {message.limitations[0]}
          </p>
        )}
      </div>
      {message.confidence === "low" && (
        <p className="text-xs text-neutral-900/25 px-1">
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
      <p className="text-sm text-neutral-900/50">AI LAB analisando...</p>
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
