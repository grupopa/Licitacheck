"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Loader2, Send, Sparkles, ChevronDown, UserRound, CheckCircle2, AlertTriangle, ShieldAlert, TrendingUp } from "lucide-react";

// ---------------------------------------------------------------------------
// Simple Markdown Renderer Component
// ---------------------------------------------------------------------------

function MarkdownContent({ content }: { content: string }) {
  // Simple markdown-like formatting without external dependencies
  const formatted = content
    // Remove excessive newlines
    .replace(/\n{3,}/g, '\n\n')
    // Remove markdown headers markers but keep text bold
    .replace(/^#+\s*/g, '')
    // Convert bullet points
    .replace(/^[-*]\s/gm, '• ')
    // Remove bold markers but keep text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    // Remove italic markers but keep text
    .replace(/\*([^*]+)\*/g, '$1')
    // Remove code blocks markers
    .replace(/```[\s\S]*?```/g, (match) => match.replace(/```/g, ''))
    .trim();

  // Split into paragraphs
  const paragraphs = formatted.split(/\n\n+/);

  return (
    <div className="space-y-2">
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

interface PreliminaryData {
  decision: string;
  confidence: string;
  summary: string;
  risks: string[];
  opportunities: string[];
  nextSteps: string[];
}

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

type Props = {
  analysisId?: string | null;
  agency: string | null;
  object: string | null;
  modality: string | null;
  estimatedValue: string | null;
  sessionDate: string | null;
  controlNumber?: string | null;
  uf?: string | null;
  city?: string | null;
};

// ---------------------------------------------------------------------------
// Quick questions for chat
// ---------------------------------------------------------------------------

const QUICK_QUESTIONS = [
  { label: "Resumo executivo", question: "Gere um resumo executivo desta licitação" },
  { label: "Riscos", question: "Quais são os principais riscos desta licitação?" },
  { label: "Documentação", question: "Quais documentos são obrigatórios para habilitação?" },
  { label: "Prazos", question: "Quais são os prazos mais importantes?" },
  { label: "Decisão", question: "Devo participar desta licitação? Por quê?" },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function OpportunityAssistantSection({
  analysisId,
  agency,
  object,
  modality,
  estimatedValue,
  sessionDate,
  controlNumber,
  uf,
  city,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  // Usar analysisId ou um ID temporário para chat livre
  const chatId = analysisId || `radar-detached-${Date.now()}`;

  return (
    <section className="mx-auto max-w-5xl px-2 sm:px-0 mt-6">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-5 py-3 text-left hover:bg-accent/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          <span className="text-sm font-semibold text-card-foreground">Assistente IA</span>
          <span className="text-xs text-muted-foreground">Análise rápida e perguntas sobre esta licitação</span>
        </div>
        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="mt-3 space-y-4">
          <PreliminaryAnalysisPanel
            analysisId={analysisId || "radar-detached"}
            agency={agency}
            object={object}
            modality={modality}
            estimatedValue={estimatedValue}
            sessionDate={sessionDate}
          />
          {/* Chat sempre disponível - usa context da página */}
          <ChatPanel
            analysisId={chatId}
            context={{ agency, object, modality, estimatedValue, sessionDate, controlNumber, uf, city }}
          />
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Preliminary Analysis Panel
// ---------------------------------------------------------------------------

function PreliminaryAnalysisPanel({
  analysisId,
  agency,
  object,
  modality,
  estimatedValue,
  sessionDate,
}: Omit<Props, never>) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<PreliminaryData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalysis = useCallback(async () => {
    if (loading || data) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai-lab/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `Analise rapidamente esta licitação e me dê uma recomendação objetiva em JSON:
- Órgão: ${agency || "N/A"}
- Objeto: ${object || "N/A"}
- Modalidade: ${modality || "N/A"}
- Valor: ${estimatedValue ? `R$ ${estimatedValue}` : "N/A"}
- Sessão: ${sessionDate || "N/A"}

Responda APENAS em JSON: { "decision": "PARTICIPAR|PARTICIPAR_COM_ATENCAO|ANALISAR|NAO_PRIORIZAR", "confidence": "alta|media|baixa", "summary": "resumo curto", "risks": ["risco1"], "opportunities": ["oport1"], "nextSteps": ["passo1"] }`,
          analysisMode: "quick",
          context: {
            sourceApp: "licitacheck",
            currentRoute: "/radar",
            currentPageType: "opportunity_details",
            opportunity: {
              id: analysisId,
              object: object ?? undefined,
            },
          },
        }),
      });

      if (!res.ok) {
        throw new Error("Falha ao gerar análise preliminar.");
      }

      const json = await res.json();
      const reply: string = json.answer ?? json.data?.reply ?? json.data?.message ?? "";

      // Tentar parsear JSON da resposta
      const jsonMatch = reply.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        setData({
          decision: parsed.decision ?? "ANALISAR",
          confidence: parsed.confidence ?? "media",
          summary: parsed.summary ?? reply,
          risks: Array.isArray(parsed.risks) ? parsed.risks : [],
          opportunities: Array.isArray(parsed.opportunities) ? parsed.opportunities : [],
          nextSteps: Array.isArray(parsed.nextSteps) ? parsed.nextSteps : [],
        });
      } else {
        setData({
          decision: "ANALISAR",
          confidence: "media",
          summary: reply || "Análise não estruturada.",
          risks: [],
          opportunities: [],
          nextSteps: [],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado.");
    } finally {
      setLoading(false);
    }
  }, [analysisId, agency, object, modality, estimatedValue, sessionDate, loading, data]);

  if (!data && !loading && !error) {
    return (
      <div className="rounded-xl border border-border bg-background p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-card-foreground">Análise Preliminar</p>
            <p className="text-xs text-muted-foreground mt-0.5">Baseada nos dados do PNCP (sem PDF)</p>
          </div>
          <button
            type="button"
            onClick={fetchAnalysis}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition"
          >
            <Sparkles className="h-3 w-3" />
            Gerar
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-background p-4">
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          <span className="text-sm text-muted-foreground">Gerando análise preliminar...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <p className="text-sm text-destructive">{error}</p>
        <button
          type="button"
          onClick={() => { setError(null); setData(null); }}
          className="mt-2 text-xs text-muted-foreground underline"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!data) return null;

  const decisionColors: Record<string, string> = {
    PARTICIPAR: "border-emerald-200 bg-emerald-500/5",
    PARTICIPAR_COM_ATENCAO: "border-amber-200 bg-amber-500/5",
    ANALISAR: "border-blue-200 bg-blue-500/5",
    NAO_PRIORIZAR: "border-red-200 bg-red-500/5",
  };

  const decisionIcons: Record<string, React.ReactNode> = {
    PARTICIPAR: <CheckCircle2 className="h-4 w-4 text-emerald-500" />,
    PARTICIPAR_COM_ATENCAO: <AlertTriangle className="h-4 w-4 text-amber-500" />,
    ANALISAR: <Sparkles className="h-4 w-4 text-blue-500" />,
    NAO_PRIORIZAR: <ShieldAlert className="h-4 w-4 text-red-500" />,
  };

  return (
    <div className={`rounded-xl border p-4 ${decisionColors[data.decision] ?? "border-border bg-background"}`}>
      <div className="flex items-center gap-2 mb-2">
        {decisionIcons[data.decision] ?? <Sparkles className="h-4 w-4" />}
        <span className="text-sm font-bold">{data.decision.replace(/_/g, " ")}</span>
        <span className="text-xs text-muted-foreground">• confiança {data.confidence}</span>
      </div>
      <p className="text-sm text-card-foreground leading-relaxed">{data.summary}</p>

      {(data.risks.length > 0 || data.opportunities.length > 0 || data.nextSteps.length > 0) && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {data.risks.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase text-muted-foreground mb-1 flex items-center gap-1">
                <ShieldAlert className="h-3 w-3" /> Riscos
              </p>
              <ul className="space-y-0.5">
                {data.risks.map((r, i) => (
                  <li key={i} className="text-xs text-muted-foreground">• {r}</li>
                ))}
              </ul>
            </div>
          )}
          {data.opportunities.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase text-muted-foreground mb-1 flex items-center gap-1">
                <TrendingUp className="h-3 w-3" /> Oportunidades
              </p>
              <ul className="space-y-0.5">
                {data.opportunities.map((o, i) => (
                  <li key={i} className="text-xs text-muted-foreground">• {o}</li>
                ))}
              </ul>
            </div>
          )}
          {data.nextSteps.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase text-muted-foreground mb-1 flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" /> Próximos passos
              </p>
              <ul className="space-y-0.5">
                {data.nextSteps.map((s, i) => (
                  <li key={i} className="text-xs text-muted-foreground">• {s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chat Panel
// ---------------------------------------------------------------------------

interface ChatContext {
  agency: string | null;
  object: string | null;
  modality: string | null;
  estimatedValue: string | null;
  sessionDate: string | null;
  controlNumber?: string | null;
  uf?: string | null;
  city?: string | null;
}

function ChatPanel({ analysisId, context }: { analysisId: string; context?: ChatContext }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const sendMessage = useCallback(
    async (messageText: string) => {
      const trimmed = messageText.trim();
      if (!trimmed || isLoading) return;

      const userMessage: ChatMessage = { role: "user", content: trimmed };
      setMessages((prev) => [...prev, userMessage]);
      setInput("");
      setError(null);
      setIsLoading(true);

      try {
        // Se tem analysisId real (não começa com "radar-detached"), usa API de chat
        if (analysisId && !analysisId.startsWith("radar-detached")) {
          const response = await fetch(`/api/opportunities/${analysisId}/ai-chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: trimmed,
              history: messages.slice(-6),
            }),
          });

          if (!response.ok) {
            const body = await response.json().catch(() => null);
            throw new Error(body?.error ?? "Falha ao obter resposta.");
          }

          const data = await response.json();
          setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
        } else {
          // Chat livre com dados do PNCP - usa API específica
          const response = await fetch("/api/ai-lab/radar-chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: trimmed,
              opportunityContext: context ? {
                controlNumber: context.controlNumber ?? undefined,
                agency: context.agency ?? undefined,
                object: context.object ?? undefined,
                modality: context.modality ?? undefined,
                estimatedValue: context.estimatedValue ?? undefined,
                sessionDate: context.sessionDate ?? undefined,
                uf: context.uf ?? undefined,
                city: context.city ?? undefined,
              } : undefined,
            }),
          });

          if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            const errorMsg = body?.error ?? `Erro ${response.status}`;
            throw new Error(errorMsg);
          }

          const data = await response.json();
          if (!data.reply) {
            throw new Error("Resposta vazia do servidor");
          }
          setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao enviar mensagem.");
      } finally {
        setIsLoading(false);
        textareaRef.current?.focus();
      }
    },
    [analysisId, isLoading, messages, context]
  );

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      void sendMessage(input);
    },
    [input, sendMessage]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void sendMessage(input);
      }
    },
    [input, sendMessage]
  );

  return (
    <div className="rounded-xl border border-border bg-background overflow-hidden">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <Bot className="h-4 w-4 text-indigo-400" />
        <span className="text-sm font-semibold text-card-foreground">Pergunte sobre esta licitação</span>
      </div>

      <div className="h-[300px] overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              O assistente responde com base nos dados do edital. Escolha uma pergunta rápida ou digite a sua:
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => void sendMessage(q.question)}
                  disabled={isLoading}
                  className="rounded-lg border border-border bg-muted px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={`${msg.role}-${i}`}
            className={`rounded-xl border p-3 text-sm leading-6 ${
              msg.role === "user"
                ? "border-indigo-200 bg-indigo-50"
                : "border-border bg-muted"
            }`}
          >
            <div className="flex items-center gap-1.5 mb-1">
              {msg.role === "user" ? (
                <UserRound className="h-3 w-3 text-indigo-500" />
              ) : (
                <Bot className="h-3 w-3 text-emerald-500" />
              )}
              <span className="text-xs font-medium uppercase text-muted-foreground">
                {msg.role === "user" ? "Você" : "AI Lab"}
              </span>
            </div>
            {msg.role === "assistant" ? (
              <MarkdownContent content={msg.content} />
            ) : (
              <div className="whitespace-pre-wrap text-sm text-card-foreground">{msg.content}</div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-2 px-3 py-2">
            <Loader2 className="h-3 w-3 animate-spin text-indigo-400" />
            <span className="text-xs text-muted-foreground">Pensando...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t px-4 py-3">
        <div className="flex gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Pergunte sobre a licitação..."
            rows={2}
            className="flex-1 min-h-[50px] resize-none rounded-lg border border-border bg-muted px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="h-[50px] w-[50px] shrink-0 flex items-center justify-center rounded-lg bg-indigo-600 text-foreground hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
