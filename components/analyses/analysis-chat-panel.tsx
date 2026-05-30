"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  UploadCloud,
  UserRound
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime, formatFileSize, formatOfficialSessionDateTime } from "@/lib/format";

type CanonicalChatMode =
  | "general"
  | "summary"
  | "participation_decision"
  | "checklist"
  | "risks"
  | "qualification_analysis"
  | "competitor_analysis"
  | "appeal_analysis"
  | "draft_generation";

type ChatModeRequest = CanonicalChatMode | "decision";

type ParticipationDecision = "PARTICIPAR" | "CAUTELA" | "NAO_PARTICIPAR";
type RiskSeverity = "BAIXO" | "MEDIO" | "ALTO";
type DecisionRecommendation =
  | "participate"
  | "participate_with_caution"
  | "do_not_participate";
type ArgumentStrength = "strong" | "moderate" | "weak";
type CompetitorRecommendation =
  | "appeal"
  | "request_diligence"
  | "weak_argument"
  | "no_relevant_basis_found";
type AppealViability = "strong" | "moderate" | "weak";
type AppealRecommendation =
  | "file_appeal"
  | "seek_clarification_first"
  | "collect_more_evidence"
  | "do_not_file";
type DraftType =
  | "clarification_request"
  | "objection_impugnacao"
  | "administrative_appeal"
  | "counterargument"
  | "technical_justification"
  | "internal_executive_summary";

type ExecutiveSummaryPayload = {
  object_summary: string;
  modality: string;
  key_deadlines: string[];
  critical_requirements: string[];
  major_risks: string[];
  initial_recommendation: string;
};

type ParticipationDecisionPayload = {
  recommendation: DecisionRecommendation;
  rationale: string;
  critical_requirements: string[];
  key_risks: string[];
  pending_validations: string[];
  next_actions: string[];
};

type ChecklistPayload = {
  mandatory_documents: string[];
  technical_documents: string[];
  declarations: string[];
  supplier_or_manufacturer_validations: string[];
  deadlines: string[];
  priorities: string[];
};

type RisksPayload = {
  risks: Array<{
    title: string;
    severity: RiskSeverity;
    reason: string;
    impact: string;
    recommended_action: string;
  }>;
};

type QualificationAnalysisPayload = {
  compliance_overview: string;
  missing_documents: string[];
  doubtful_documents: string[];
  critical_noncompliance: string[];
  recommendation: string;
};

type CompetitorAnalysisPayload = {
  main_thesis: string;
  potential_irregularities: string[];
  strength_of_each_point: Array<{
    point: string;
    strength: ArgumentStrength;
    rationale: string;
  }>;
  rationale: string;
  recommendation: CompetitorRecommendation;
};

type AppealAnalysisPayload = {
  appeal_viability: AppealViability;
  supporting_points: string[];
  fragilities: string[];
  evidence_gaps: string[];
  recommendation: AppealRecommendation;
  next_actions: string[];
};

type DraftGenerationPayload = {
  draft_type: DraftType;
  subject: string;
  body: string;
  key_arguments: string[];
  evidence_references: string[];
  cautions: string[];
};

type ChatModePayload =
  | { mode: "summary"; payload: ExecutiveSummaryPayload }
  | { mode: "participation_decision"; payload: ParticipationDecisionPayload }
  | { mode: "checklist"; payload: ChecklistPayload }
  | { mode: "risks"; payload: RisksPayload }
  | { mode: "qualification_analysis"; payload: QualificationAnalysisPayload }
  | { mode: "competitor_analysis"; payload: CompetitorAnalysisPayload }
  | { mode: "appeal_analysis"; payload: AppealAnalysisPayload }
  | { mode: "draft_generation"; payload: DraftGenerationPayload }
  | { mode: "general"; payload: Record<string, never> };

type ChatStructuredAnalysis = {
  schemaVersion?: "v2";
  mode: CanonicalChatMode | "decision";
  headline: string;
  executiveSummary: string;
  participationDecision: ParticipationDecision;
  decisionRationale: string;
  requiredDocuments: string[];
  riskAnalysis: Array<{
    title: string;
    severity: RiskSeverity;
    impact: string;
    mitigation: string;
  }>;
  recommendations: string[];
  evidence: string[];
  unknowns: string[];
  confidenceNote: string;
  modePayload?: ChatModePayload;
};

type ChatSessionView = {
  id: string;
  analysisId: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
};

type ChatMessageView = {
  id: string;
  sessionId: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  mode: string | null;
  content: string;
  structured: ChatStructuredAnalysis | null;
  createdAt: string;
};

type SendMessageResponse = {
  session: ChatSessionView;
  userMessage: ChatMessageView;
  assistantMessage: ChatMessageView;
  meta: {
    traceId?: string;
    provider: string;
    model: string | null;
    warning: string | null;
    structured?: ChatStructuredAnalysis;
    attempts?: number;
    latencyMs?: number | null;
    retrievedChunks: number;
  };
};

type ChatContextAnalysisView = {
  id: string;
  kind: "COMPETITOR_REVIEW" | "OPPORTUNITY_SCOUT";
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: string;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
};

type ChatContextDocumentView = {
  id: string;
  originalName: string;
  bucket: "EDITAL" | "TERMO_REFERENCIA" | "QUALIFICACAO" | "PROPOSTA_CATALOGO";
  extractionStatus: "PENDING" | "EXTRACTED" | "FAILED" | "MANUAL_REVIEW";
  unreadable: boolean;
  uploadedAt: string;
  fileSizeBytes: number;
};

type ChatContextResponse = {
  analysis: ChatContextAnalysisView;
  uploadedDocuments: ChatContextDocumentView[];
};

type ChatApiErrorPayload = {
  error?: string;
  errorCode?: string;
  hint?: string;
  retryable?: boolean;
};

function toApiErrorMessage(payload: ChatApiErrorPayload | null, fallbackMessage: string) {
  const base = payload?.error?.trim() || fallbackMessage;
  const hint = payload?.hint?.trim();
  return hint ? `${base} ${hint}` : base;
}

const modeButtons: Array<{ mode: CanonicalChatMode; label: string }> = [
  { mode: "general", label: "Pergunta livre" },
  { mode: "summary", label: "Resumo executivo" },
  { mode: "participation_decision", label: "Decisão de participação" },
  { mode: "checklist", label: "Checklist documental" },
  { mode: "risks", label: "Mapa de riscos" },
  { mode: "qualification_analysis", label: "Análise de habilitação" },
  { mode: "competitor_analysis", label: "Análise de concorrente" },
  { mode: "appeal_analysis", label: "Viabilidade de recurso" },
  { mode: "draft_generation", label: "Gerar minuta" }
];

const quickActions: Array<{ label: string; mode: CanonicalChatMode; prompt: string }> = [
  {
    label: "Resumir edital",
    mode: "summary",
    prompt:
      "Resuma este edital com foco em objeto, modalidade, prazos críticos e requisitos que impactam a decisão."
  },
  {
    label: "Vale participar?",
    mode: "participation_decision",
    prompt:
      "Vale a pena participar desta licitação? Entregue recomendação objetiva, riscos-chave e próximas ações."
  },
  {
    label: "Listar documentos",
    mode: "checklist",
    prompt:
      "Liste os documentos necessários por categoria e destaque prioridade para evitar inabilitação."
  },
  {
    label: "Mapear riscos",
    mode: "risks",
    prompt:
      "Mapeie riscos documental, técnico, jurídico, operacional e comercial, com severidade e mitigação."
  }
];

function normalizeMode(mode: ChatModeRequest | null | undefined): CanonicalChatMode {
  if (mode === "decision" || mode === "participation_decision") {
    return "participation_decision";
  }

  if (mode === "summary") {
    return "summary";
  }

  if (mode === "checklist") {
    return "checklist";
  }

  if (mode === "risks") {
    return "risks";
  }

  if (mode === "qualification_analysis") {
    return "qualification_analysis";
  }

  if (mode === "competitor_analysis") {
    return "competitor_analysis";
  }

  if (mode === "appeal_analysis") {
    return "appeal_analysis";
  }

  if (mode === "draft_generation") {
    return "draft_generation";
  }

  return "general";
}

function toDecisionLabel(value: ParticipationDecision) {
  if (value === "PARTICIPAR") {
    return "Participar";
  }

  if (value === "CAUTELA") {
    return "Participar com cautela";
  }

  return "Não participar";
}

function toRecommendationLabel(value: DecisionRecommendation) {
  if (value === "participate") {
    return "Participar";
  }

  if (value === "participate_with_caution") {
    return "Participar com cautela";
  }

  return "Não participar";
}

function riskClass(value: RiskSeverity) {
  if (value === "ALTO") {
    return "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]";
  }

  if (value === "BAIXO") {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534]";
  }

  return "border-[#FDE68A] bg-[#FFFBEB] text-amber-700 dark:text-amber-300";
}

function modeLabel(mode: CanonicalChatMode) {
  if (mode === "summary") {
    return "Resumo executivo";
  }

  if (mode === "participation_decision") {
    return "Decisão de participação";
  }

  if (mode === "checklist") {
    return "Checklist documental";
  }

  if (mode === "risks") {
    return "Mapa de riscos";
  }

  if (mode === "qualification_analysis") {
    return "Análise de habilitação";
  }

  if (mode === "competitor_analysis") {
    return "Análise de concorrente";
  }

  if (mode === "appeal_analysis") {
    return "Viabilidade de recurso";
  }

  if (mode === "draft_generation") {
    return "Geração de minuta";
  }

  return "Geral";
}

function processStatusLabel(status: ChatContextAnalysisView["status"]) {
  if (status === "COMPLETED") {
    return "Concluida";
  }

  if (status === "PENDING_REVIEW") {
    return "Revisão pendente";
  }

  return "Em andamento";
}

function processStatusClass(status: ChatContextAnalysisView["status"]) {
  if (status === "COMPLETED") {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534]";
  }

  if (status === "PENDING_REVIEW") {
    return "border-[#FDE68A] bg-[#FFFBEB] text-amber-700 dark:text-amber-300";
  }

  return "border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400";
}

function processRiskLabel(risk: ChatContextAnalysisView["overallRisk"]) {
  if (risk === "LOW") {
    return "Risco baixo";
  }

  if (risk === "HIGH") {
    return "Risco alto";
  }

  return "Risco moderado";
}

function processRiskClass(risk: ChatContextAnalysisView["overallRisk"]) {
  if (risk === "LOW") {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534]";
  }

  if (risk === "HIGH") {
    return "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]";
  }

  return "border-[#FDE68A] bg-[#FFFBEB] text-amber-700 dark:text-amber-300";
}

function bucketLabel(bucket: ChatContextDocumentView["bucket"]) {
  if (bucket === "EDITAL") return "Edital";
  if (bucket === "TERMO_REFERENCIA") return "Termo de referência";
  if (bucket === "QUALIFICACAO") return "Qualificação";
  return "Proposta/catálogo";
}

function extractionStatusLabel(status: ChatContextDocumentView["extractionStatus"]) {
  if (status === "EXTRACTED") return "Lido";
  if (status === "FAILED") return "Falha de leitura";
  if (status === "MANUAL_REVIEW") return "Revisão manual";
  return "Pendente";
}

function extractionStatusClass(status: ChatContextDocumentView["extractionStatus"]) {
  if (status === "EXTRACTED") return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534]";
  if (status === "FAILED") return "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]";
  if (status === "MANUAL_REVIEW") return "border-[#FDE68A] bg-[#FFFBEB] text-amber-700 dark:text-amber-300";
  return "border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400";
}

function providerLabel(provider: string) {
  const normalized = String(provider || "").trim().toLowerCase();
  if (normalized === "openai") {
    return "Assistente";
  }
  if (normalized === "groq") {
    return "Assistente";
  }
  if (normalized === "gemini") {
    return "Assistente";
  }
  if (normalized === "ollama") {
    return "Assistente local";
  }
  return "Leitura estruturada";
}

function providerClass(provider: string) {
  const normalized = String(provider || "").trim().toLowerCase();
  if (
    normalized === "openai" ||
    normalized === "groq" ||
    normalized === "gemini" ||
    normalized === "ollama"
  ) {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534]";
  }
  return "border-[#FDE68A] bg-[#FFFBEB] text-amber-700 dark:text-amber-300";
}

function ErrorBanner({
  title,
  message
}: {
  title: string;
  message: string;
}) {
  return (
    <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-sm text-[#B91C1C]">
      <p className="font-semibold">{title}</p>
      <p className="mt-1">{message}</p>
      <p className="mt-1 text-xs">
        Ação sugerida: recarregue a página. Se persistir, valide sessão ativa e conectividade com a API.
      </p>
    </div>
  );
}

function SessionsLoadingSkeleton() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={`session-skeleton-${index}`}
          className="animate-pulse rounded-lg border border-border bg-background px-3 py-3"
        >
          <div className="h-3 w-4/5 rounded bg-[#E5E7EB]" />
          <div className="mt-2 h-2 w-1/2 rounded bg-[#E5E7EB]" />
          <div className="mt-2 h-2 w-3/5 rounded bg-[#E5E7EB]" />
        </div>
      ))}
    </div>
  );
}

function MessagesLoadingSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <div
          key={`message-skeleton-${index}`}
          className="animate-pulse rounded-lg border border-border bg-white px-3 py-3"
        >
          <div className="h-3 w-1/4 rounded bg-[#E5E7EB]" />
          <div className="mt-3 h-2 w-full rounded bg-[#E5E7EB]" />
          <div className="mt-2 h-2 w-5/6 rounded bg-[#E5E7EB]" />
          <div className="mt-2 h-2 w-2/3 rounded bg-[#E5E7EB]" />
        </div>
      ))}
    </div>
  );
}

function ContextLoadingSkeleton() {
  return (
    <div className="space-y-3">
      <div className="animate-pulse rounded-lg border border-border bg-background p-3">
        <div className="h-3 w-1/2 rounded bg-[#E5E7EB]" />
        <div className="mt-2 h-2 w-full rounded bg-[#E5E7EB]" />
        <div className="mt-2 h-2 w-3/4 rounded bg-[#E5E7EB]" />
      </div>
      <div className="animate-pulse rounded-lg border border-border bg-background p-3">
        <div className="h-3 w-1/3 rounded bg-[#E5E7EB]" />
        <div className="mt-2 h-2 w-full rounded bg-[#E5E7EB]" />
        <div className="mt-2 h-2 w-4/5 rounded bg-[#E5E7EB]" />
      </div>
    </div>
  );
}

function ListBlock({
  title,
  items
}: {
  title: string;
  items: string[];
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="rounded-lg border border-border bg-white p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{title}</p>
      <div className="mt-2 space-y-1.5">
        {items.map((item, index) => (
          <p key={`${title}-${index}-${item}`} className="text-sm leading-6 text-foreground">
            - {item}
          </p>
        ))}
      </div>
    </section>
  );
}

function CollapsibleListSection({
  title,
  items,
  defaultOpen = false
}: {
  title: string;
  items: string[];
  defaultOpen?: boolean;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <details open={defaultOpen} className="rounded-lg border border-border bg-white px-3 py-2">
      <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.14em] text-[#667085]">
        {title}
      </summary>
      <div className="mt-2">
        <div className="space-y-1.5">
          {items.map((item, index) => (
            <p key={`${title}-${index}-${item}`} className="text-sm leading-6 text-foreground">
              - {item}
            </p>
          ))}
        </div>
      </div>
    </details>
  );
}

function SummaryModeView({ payload }: { payload: ExecutiveSummaryPayload }) {
  return (
    <div className="space-y-3">
      <section className="rounded-lg border border-border bg-white p-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Resumo do objeto
        </p>
        <p className="mt-2 text-sm leading-6 text-foreground">{payload.object_summary}</p>
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-lg border border-border bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Modalidade
          </p>
          <p className="mt-2 text-sm font-semibold text-foreground">{payload.modality}</p>
        </section>

        <section className="rounded-lg border border-border bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Recomendacao inicial
          </p>
          <p className="mt-2 text-sm leading-6 text-foreground">{payload.initial_recommendation}</p>
        </section>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <ListBlock title="Prazos críticos" items={payload.key_deadlines} />
        <ListBlock title="Exigências críticas" items={payload.critical_requirements} />
        <ListBlock title="Riscos principais" items={payload.major_risks} />
      </div>
    </div>
  );
}

function ParticipationDecisionModeView({
  payload
}: {
  payload: ParticipationDecisionPayload;
}) {
  return (
    <div className="space-y-3">
      <section className="rounded-lg border border-border bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
            {toRecommendationLabel(payload.recommendation)}
          </span>
        </div>
        <p className="mt-2 text-sm leading-6 text-foreground">{payload.rationale}</p>
      </section>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <ListBlock title="Exigências críticas" items={payload.critical_requirements} />
        <ListBlock title="Riscos-chave" items={payload.key_risks} />
        <ListBlock title="Validações pendentes" items={payload.pending_validations} />
        <ListBlock title="Próximas ações" items={payload.next_actions} />
      </div>
    </div>
  );
}

function ChecklistModeView({ payload }: { payload: ChecklistPayload }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <ListBlock title="Documentos obrigatórios" items={payload.mandatory_documents} />
      <ListBlock title="Documentos técnicos" items={payload.technical_documents} />
      <ListBlock title="Declarações" items={payload.declarations} />
      <ListBlock
        title="Validações de fornecedor/fabricante"
        items={payload.supplier_or_manufacturer_validations}
      />
      <ListBlock title="Prazos" items={payload.deadlines} />
      <ListBlock title="Prioridades" items={payload.priorities} />
    </div>
  );
}

function RisksModeView({ payload }: { payload: RisksPayload }) {
  if (payload.risks.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-white px-3 py-3 text-sm text-[#667085]">
        Sem riscos estruturados nesta rodada.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {payload.risks.map((risk, index) => (
        <article key={`${risk.title}-${index}`} className="rounded-lg border border-border bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">{risk.title}</p>
            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${riskClass(risk.severity)}`}>
              {risk.severity}
            </span>
          </div>
          <p className="mt-2 text-sm text-muted-foreground"><span className="font-semibold text-foreground">Motivo:</span> {risk.reason}</p>
          <p className="mt-1 text-sm text-muted-foreground"><span className="font-semibold text-foreground">Impacto:</span> {risk.impact}</p>
          <p className="mt-1 text-sm text-muted-foreground"><span className="font-semibold text-foreground">Acao recomendada:</span> {risk.recommended_action}</p>
        </article>
      ))}
    </div>
  );
}

function QualificationModeView({ payload }: { payload: QualificationAnalysisPayload }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <section className="rounded-lg border border-border bg-white p-3 md:col-span-2 xl:col-span-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Visao de conformidade
        </p>
        <p className="mt-2 text-sm leading-6 text-foreground">{payload.compliance_overview}</p>
      </section>
      <ListBlock title="Documentos ausentes" items={payload.missing_documents} />
      <ListBlock title="Documentos duvidosos" items={payload.doubtful_documents} />
      <ListBlock title="Não conformidades críticas" items={payload.critical_noncompliance} />
      <section className="rounded-lg border border-border bg-white p-3 md:col-span-2 xl:col-span-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Recomendacao
        </p>
        <p className="mt-2 text-sm leading-6 text-foreground">{payload.recommendation}</p>
      </section>
    </div>
  );
}

function CompetitorModeView({ payload }: { payload: CompetitorAnalysisPayload }) {
  return (
    <div className="space-y-3">
      <section className="rounded-lg border border-border bg-white p-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Tese principal
        </p>
        <p className="mt-2 text-sm leading-6 text-foreground">{payload.main_thesis}</p>
      </section>
      <div className="grid gap-3 md:grid-cols-2">
        <ListBlock title="Irregularidades potenciais" items={payload.potential_irregularities} />
        <section className="rounded-lg border border-border bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Força de cada ponto
          </p>
          <div className="mt-2 space-y-2">
            {payload.strength_of_each_point.length === 0 ? (
              <p className="text-sm text-[#667085]">Sem pontos estruturados.</p>
            ) : (
              payload.strength_of_each_point.map((item, index) => (
                <div key={`${item.point}-${index}`} className="rounded-md border border-border bg-background px-2 py-2">
                  <p className="text-sm font-semibold text-foreground">
                    {item.point} [{item.strength}]
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.rationale}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-lg border border-border bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Fundamentacao
          </p>
          <p className="mt-2 text-sm leading-6 text-foreground">{payload.rationale}</p>
        </section>
        <section className="rounded-lg border border-border bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Recomendacao
          </p>
          <p className="mt-2 text-sm leading-6 text-foreground">{payload.recommendation}</p>
        </section>
      </div>
    </div>
  );
}

function AppealModeView({ payload }: { payload: AppealAnalysisPayload }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <section className="rounded-lg border border-border bg-white p-3 md:col-span-2 xl:col-span-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Viabilidade de recurso
        </p>
        <p className="mt-2 text-sm font-semibold text-foreground">{payload.appeal_viability}</p>
      </section>
      <ListBlock title="Pontos de sustentação" items={payload.supporting_points} />
      <ListBlock title="Fragilidades" items={payload.fragilities} />
      <ListBlock title="Lacunas de evidência" items={payload.evidence_gaps} />
      <section className="rounded-lg border border-border bg-white p-3 md:col-span-2 xl:col-span-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Recomendação
        </p>
        <p className="mt-2 text-sm leading-6 text-foreground">{payload.recommendation}</p>
        <div className="mt-2">
          <ListBlock title="Próximas ações" items={payload.next_actions} />
        </div>
      </section>
    </div>
  );
}

function DraftModeView({ payload }: { payload: DraftGenerationPayload }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-lg border border-border bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Tipo de minuta
          </p>
          <p className="mt-2 text-sm font-semibold text-foreground">{payload.draft_type}</p>
        </section>
        <section className="rounded-lg border border-border bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Assunto
          </p>
          <p className="mt-2 text-sm leading-6 text-foreground">{payload.subject}</p>
        </section>
      </div>
      <section className="rounded-lg border border-border bg-white p-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Corpo</p>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">{payload.body}</p>
      </section>
      <div className="grid gap-3 md:grid-cols-3">
        <ListBlock title="Argumentos-chave" items={payload.key_arguments} />
        <ListBlock title="Referências de evidência" items={payload.evidence_references} />
        <ListBlock title="Cuidados" items={payload.cautions} />
      </div>
    </div>
  );
}

function StructuredModePayload({ structured }: { structured: ChatStructuredAnalysis }) {
  const mode = normalizeMode(structured.mode);
  const modePayload = structured.modePayload;

  if (!modePayload || normalizeMode(modePayload.mode) !== mode) {
    return null;
  }

  if (modePayload.mode === "summary") {
    return <SummaryModeView payload={modePayload.payload} />;
  }

  if (modePayload.mode === "participation_decision") {
    return <ParticipationDecisionModeView payload={modePayload.payload} />;
  }

  if (modePayload.mode === "checklist") {
    return <ChecklistModeView payload={modePayload.payload} />;
  }

  if (modePayload.mode === "risks") {
    return <RisksModeView payload={modePayload.payload} />;
  }

  if (modePayload.mode === "qualification_analysis") {
    return <QualificationModeView payload={modePayload.payload} />;
  }

  if (modePayload.mode === "competitor_analysis") {
    return <CompetitorModeView payload={modePayload.payload} />;
  }

  if (modePayload.mode === "appeal_analysis") {
    return <AppealModeView payload={modePayload.payload} />;
  }

  if (modePayload.mode === "draft_generation") {
    return <DraftModeView payload={modePayload.payload} />;
  }

  return null;
}

export function AnalysisChatPanel({ analysisId }: { analysisId: string }) {
  const [sessions, setSessions] = useState<ChatSessionView[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [analysisContext, setAnalysisContext] = useState<ChatContextAnalysisView | null>(null);
  const [uploadedDocuments, setUploadedDocuments] = useState<ChatContextDocumentView[]>([]);
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<CanonicalChatMode>("general");
  const [warning, setWarning] = useState<string | null>(null);
  const [lastMeta, setLastMeta] = useState<SendMessageResponse["meta"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [contextError, setContextError] = useState<string | null>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(false);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId]
  );

  const loadContext = useCallback(async () => {
    setIsLoadingContext(true);

    try {
      const response = await fetch(`/api/analyses/${analysisId}/chat/context`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ChatApiErrorPayload | null;
        setContextError(toApiErrorMessage(payload, "Falha ao carregar contexto da analise."));
        return;
      }

      const payload = (await response.json()) as ChatContextResponse;
      setAnalysisContext(payload.analysis ?? null);
      setUploadedDocuments(Array.isArray(payload.uploadedDocuments) ? payload.uploadedDocuments : []);
      setContextError(null);
    } catch {
      setContextError("Falha de comunicação ao carregar contexto da análise.");
    } finally {
      setIsLoadingContext(false);
    }
  }, [analysisId]);

  const loadSessions = useCallback(async () => {
    setIsLoadingSessions(true);

    try {
      const response = await fetch(`/api/analyses/${analysisId}/chat/sessions?limit=30`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ChatApiErrorPayload | null;
        setError(toApiErrorMessage(payload, "Falha ao carregar as sessões do chat."));
        return;
      }

      const payload = (await response.json()) as {
        items?: ChatSessionView[];
      };
      const items = Array.isArray(payload.items) ? payload.items : [];
      setSessions(items);
      setSelectedSessionId((current) => {
        if (items.length === 0) {
          return null;
        }

        if (!current) {
          return items[0].id;
        }

        return items.some((item) => item.id === current) ? current : items[0].id;
      });
      setError(null);
    } catch {
      setError("Falha de comunicação ao carregar as sessões do chat.");
    } finally {
      setIsLoadingSessions(false);
    }
  }, [analysisId]);

  const loadMessages = useCallback(
    async (sessionId: string) => {
      setIsLoadingMessages(true);

      try {
        const response = await fetch(
          `/api/analyses/${analysisId}/chat/messages?sessionId=${sessionId}&limit=150`,
          {
            method: "GET",
            cache: "no-store"
          }
        );

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as ChatApiErrorPayload | null;
          setError(toApiErrorMessage(payload, "Falha ao carregar mensagens da sessão."));
          return;
        }

        const payload = (await response.json()) as {
          items?: ChatMessageView[];
        };
        setMessages(Array.isArray(payload.items) ? payload.items : []);
        setError(null);
      } catch {
        setError("Falha de comunicação ao carregar as mensagens.");
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [analysisId]
  );

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  useEffect(() => {
    if (!selectedSessionId) {
      setMessages([]);
      return;
    }

    void loadMessages(selectedSessionId);
  }, [loadMessages, selectedSessionId]);

  async function createSession(title?: string) {
    setIsCreatingSession(true);

    try {
      const response = await fetch(`/api/analyses/${analysisId}/chat/sessions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          title: title ?? ""
        })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ChatApiErrorPayload | null;
        setError(toApiErrorMessage(payload, "Falha ao criar sessão."));
        return null;
      }

      const payload = (await response.json()) as {
        session: ChatSessionView;
      };
      const session = payload.session;
      setSessions((current) => [session, ...current.filter((item) => item.id !== session.id)]);
      setSelectedSessionId(session.id);
      setMessages([]);
      setError(null);
      return session;
    } catch {
      setError("Falha de comunicação ao criar sessão.");
      return null;
    } finally {
      setIsCreatingSession(false);
    }
  }

  async function sendCurrentMessage(input?: {
    nextMessage?: string;
    nextMode?: CanonicalChatMode;
  }) {
    const effectiveMessage = input?.nextMessage ?? message;
    const effectiveMode = input?.nextMode ?? mode;
    const normalized = effectiveMessage.replace(/\s+/g, " ").trim();

    if (!normalized || isSending) {
      return;
    }

    setIsSending(true);
    setError(null);
    setWarning(null);

    try {
      const response = await fetch(`/api/analyses/${analysisId}/chat/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          sessionId: selectedSessionId ?? "",
          message: normalized,
          mode: effectiveMode
        })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as ChatApiErrorPayload | null;
        setError(toApiErrorMessage(payload, "Falha ao enviar mensagem."));
        return;
      }

      const payload = (await response.json()) as SendMessageResponse;

      setSessions((current) => [
        payload.session,
        ...current.filter((session) => session.id !== payload.session.id)
      ]);
      setSelectedSessionId(payload.session.id);
      setMessages((current) => [...current, payload.userMessage, payload.assistantMessage]);
      setMessage("");
      setMode(effectiveMode);
      setWarning(payload.meta.warning ?? null);
      setLastMeta(payload.meta ?? null);
    } catch {
      setError("Falha de comunicação ao enviar mensagem.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)_320px]">
      <Card className="rounded-xl border border-border bg-white shadow-none">
        <CardHeader className="space-y-3">
          <p className="panel-label">Sessoes</p>
          <CardTitle className="text-base">Conversas desta analise</CardTitle>
          <Button
            type="button"
            variant="outline"
            className="justify-start gap-2 border-border"
            onClick={() => void createSession("Nova conversa")}
            disabled={isCreatingSession || isSending}
          >
            {isCreatingSession ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Nova sessao
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {isLoadingSessions ? (
            <SessionsLoadingSkeleton />
          ) : sessions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-background px-3 py-3 text-sm text-muted-foreground">
              Nenhuma sessao criada ainda.
            </p>
          ) : (
            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {sessions.map((session) => {
                const isActive = session.id === selectedSessionId;
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => setSelectedSessionId(session.id)}
                    className={`w-full rounded-lg border px-3 py-3 text-left transition ${
                      isActive
                        ? "border-[#2563EB] bg-blue-50 dark:bg-blue-950/30"
                        : "border-border bg-white hover:bg-background"
                    }`}
                  >
                    <p className="text-sm font-semibold text-foreground">
                      {session.title?.trim() || "Sessão sem título"}
                    </p>
                    <p className="mt-1 text-xs text-[#667085]">{session.messageCount} mensagem(ns)</p>
                    <p className="mt-1 text-xs text-[#98A2B3]">
                      Atualizada em {formatDateTime(session.updatedAt)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-xl border border-border bg-white shadow-none">
        <CardHeader className="space-y-3">
          <p className="panel-label">Assistente de decisao</p>
          <CardTitle className="text-base">
            Chat com analise estruturada para tomada de decisao de licitacoes
          </CardTitle>

          {analysisContext ? (
            <div className="rounded-lg border border-border bg-background px-3 py-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#667085]">
                Processo ativo
              </p>
              <p className="mt-1 text-sm font-semibold text-foreground">{analysisContext.caseName}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {analysisContext.agency} • Edital/Pregão: {analysisContext.editalNumber} • Sessao{" "}
                {formatOfficialSessionDateTime(analysisContext.sessionDate)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${processStatusClass(analysisContext.status)}`}
                >
                  {processStatusLabel(analysisContext.status)}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${processRiskClass(analysisContext.overallRisk)}`}
                >
                  {processRiskLabel(analysisContext.overallRisk)}
                </span>
              </div>
            </div>
          ) : isLoadingContext ? (
            <ContextLoadingSkeleton />
          ) : null}

          <div className="flex flex-wrap gap-2">
            {modeButtons.map((item) => (
              <Button
                key={item.mode}
                type="button"
                size="sm"
                variant={item.mode === mode ? "default" : "outline"}
                className={item.mode === mode ? "" : "border-border"}
                onClick={() => setMode(item.mode)}
                disabled={isSending}
              >
                {item.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {quickActions.map((action) => (
              <Button
                key={action.label}
                type="button"
                size="sm"
                variant="outline"
                className="border-border"
                disabled={isSending}
                onClick={() => {
                  setMessage(action.prompt);
                  void sendCurrentMessage({
                    nextMessage: action.prompt,
                    nextMode: action.mode
                  });
                }}
              >
                {action.label}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="h-[520px] overflow-y-auto rounded-lg border border-border bg-background p-3">
            {isLoadingMessages ? (
              <MessagesLoadingSkeleton />
            ) : messages.length === 0 ? (
              <div className="flex h-full items-center justify-center">
                <p className="max-w-md text-center text-sm text-[#667085]">
                  Envie sua primeira pergunta. O sistema recupera trechos dos documentos para gerar
                  resumo, decisao de participacao, checklist documental e mapa de riscos.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((item) => {
                  const isUser = item.role === "USER";
                  const structuredMode = item.structured ? normalizeMode(item.structured.mode) : "general";

                  return (
                    <article
                      key={item.id}
                      className={`rounded-lg border px-3 py-3 ${
                        isUser
                          ? "border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30"
                          : "border-border bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.15em] text-[#667085]">
                          {isUser ? (
                            <UserRound className="h-3.5 w-3.5" />
                          ) : (
                            <Bot className="h-3.5 w-3.5" />
                          )}
                          {isUser ? "Usuario" : "Assistente"}
                        </p>
                        <p className="text-xs text-[#98A2B3]">{formatDateTime(item.createdAt)}</p>
                      </div>

                      {isUser ? (
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">
                          {item.content}
                        </p>
                      ) : item.structured ? (
                        <div className="mt-2 space-y-3">
                          <div className="rounded-lg border border-border bg-background p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30 px-2 py-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                                <FileText className="h-3.5 w-3.5" />
                                {modeLabel(structuredMode)}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-[#ECFDF3] px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {toDecisionLabel(item.structured.participationDecision)}
                              </span>
                            </div>

                            <p className="mt-2 text-sm font-semibold text-foreground">
                              {item.structured.headline}
                            </p>
                            <p className="mt-1 text-sm leading-6 text-muted-foreground">
                              {item.structured.executiveSummary}
                            </p>
                            <p className="mt-2 text-sm leading-6 text-foreground">
                              <span className="font-semibold">Fundamentacao:</span> {item.structured.decisionRationale}
                            </p>
                          </div>

                          <StructuredModePayload structured={item.structured} />

                          <div className="space-y-2">
                            <CollapsibleListSection
                              title="Recomendações"
                              items={item.structured.recommendations}
                              defaultOpen
                            />
                            <CollapsibleListSection
                              title="Evidências"
                              items={item.structured.evidence}
                            />
                            <CollapsibleListSection
                              title="Pontos sem evidência"
                              items={item.structured.unknowns}
                            />
                            <section className="rounded-lg border border-border bg-white p-3">
                              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                Nota de confiança
                              </p>
                              <p className="mt-2 text-sm leading-6 text-foreground">
                                {item.structured.confidenceNote}
                              </p>
                            </section>
                          </div>

                          {item.structured.riskAnalysis.length > 0 ? (
                            <section className="rounded-lg border border-border bg-white p-3">
                              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Riscos em destaque
                              </p>
                              <div className="mt-2 space-y-2">
                                {item.structured.riskAnalysis.slice(0, 3).map((risk, index) => (
                                  <p
                                    key={`${risk.title}-${index}`}
                                    className={`rounded-md border px-2 py-1 text-xs ${riskClass(risk.severity)}`}
                                  >
                                    [{risk.severity}] {risk.title}
                                  </p>
                                ))}
                              </div>
                            </section>
                          ) : null}

                          <details className="rounded-md border border-border bg-white px-2 py-2">
                            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
                              JSON estruturado
                            </summary>
                            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[11px] leading-5 text-foreground">
{JSON.stringify(item.structured, null, 2)}
                            </pre>
                          </details>

                          <details className="rounded-md border border-border bg-white px-2 py-2">
                            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
                              Texto completo da resposta
                            </summary>
                            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">
                              {item.content}
                            </p>
                          </details>
                        </div>
                      ) : (
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">
                          {item.content}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {warning ? (
            <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
              {warning}
            </div>
          ) : null}

          {lastMeta ? (
            <div className="rounded-lg border border-border bg-white px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${providerClass(lastMeta.provider)}`}
                >
                  Provedor: {providerLabel(lastMeta.provider)}
                </span>
                {lastMeta.model ? (
                  <span className="rounded-full border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground">
                    Modelo: {lastMeta.model}
                  </span>
                ) : null}
                {typeof lastMeta.latencyMs === "number" ? (
                  <span className="rounded-full border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground">
                    Latencia: {lastMeta.latencyMs}ms
                  </span>
                ) : null}
                <span className="rounded-full border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground">
                  Contexto: {lastMeta.retrievedChunks} trechos
                </span>
              </div>
            </div>
          ) : null}

          {error ? (
            <ErrorBanner title="Erro no chat" message={error} />
          ) : null}

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void sendCurrentMessage();
            }}
          >
            <Textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Digite sua pergunta sobre o edital..."
              className="min-h-[110px]"
            />
            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-2 border-border"
                onClick={() => void createSession(message.slice(0, 80))}
                disabled={isCreatingSession || isSending}
              >
                {isCreatingSession ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MessageSquare className="h-4 w-4" />
                )}
                Nova conversa
              </Button>
              <Button type="submit" className="gap-2" disabled={isSending}>
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Enviar
              </Button>
            </div>
          </form>

          {selectedSession ? (
            <p className="text-xs text-[#98A2B3]">
              Sessao ativa: {selectedSession.title?.trim() || selectedSession.id}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card className="rounded-xl border border-border bg-white shadow-none">
        <CardHeader className="space-y-3">
          <p className="panel-label">Contexto operacional</p>
          <CardTitle className="text-base">Processo e documentos da analise</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoadingContext ? (
            <ContextLoadingSkeleton />
          ) : contextError ? (
            <ErrorBanner title="Falha ao carregar contexto" message={contextError} />
          ) : analysisContext ? (
            <>
              <section className="rounded-lg border border-border bg-background p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  Processo ativo
                </p>
                <p className="mt-2 text-sm font-semibold text-foreground">{analysisContext.caseName}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {analysisContext.agency}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Edital/Pregão: {analysisContext.editalNumber} • Sessao{" "}
                  {formatOfficialSessionDateTime(analysisContext.sessionDate)}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${processStatusClass(analysisContext.status)}`}
                  >
                    {processStatusLabel(analysisContext.status)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${processRiskClass(analysisContext.overallRisk)}`}
                  >
                    {processRiskLabel(analysisContext.overallRisk)}
                  </span>
                </div>
              </section>

              <section className="rounded-lg border border-border bg-white p-3">
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  <UploadCloud className="h-3.5 w-3.5" />
                  Documentos enviados
                </p>
                {uploadedDocuments.length === 0 ? (
                  <p className="mt-2 rounded-md border border-dashed border-[#D0D5DD] bg-background px-2 py-2 text-sm text-[#667085]">
                    Nenhum documento anexado para esta analise.
                  </p>
                ) : (
                  <div className="mt-2 max-h-[340px] space-y-2 overflow-y-auto pr-1">
                    {uploadedDocuments.map((document) => (
                      <article
                        key={document.id}
                        className="rounded-md border border-border bg-background px-2 py-2"
                      >
                        <p className="line-clamp-2 text-sm font-semibold text-foreground">
                          {document.originalName}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {bucketLabel(document.bucket)} • {formatFileSize(document.fileSizeBytes)}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Upload {formatDateTime(document.uploadedAt)}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${extractionStatusClass(document.extractionStatus)}`}
                          >
                            {extractionStatusLabel(document.extractionStatus)}
                          </span>
                          {document.unreadable ? (
                            <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              OCR/revisao necessaria
                            </span>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-lg border border-border bg-white p-3">
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5" />
                  Atalhos de analise
                </p>
                <div className="mt-2 space-y-2">
                  {quickActions.slice(0, 6).map((action) => (
                    <Button
                      key={`context-${action.label}`}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full justify-start border-border text-left"
                      disabled={isSending}
                      onClick={() => {
                        setMessage(action.prompt);
                        void sendCurrentMessage({
                          nextMessage: action.prompt,
                          nextMode: action.mode
                        });
                      }}
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <p className="rounded-lg border border-dashed border-[#D0D5DD] bg-background px-3 py-3 text-sm text-[#667085]">
              Contexto da analise indisponivel no momento.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
