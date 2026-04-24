"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Download,
  FileSearch,
  ShieldAlert,
  Upload
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import type {
  CertidaoAcao,
  CertidaoResult,
  CertidoesWorkerResult
} from "@/src/lib/certidoes/types";
import type { QualificationCenterSnapshot } from "@/server/services/compliance/qualification-center-service";

type CategoryFilter =
  | "ALL"
  | "CARTAO_CNPJ"
  | "CERTIDAO_FEDERAL"
  | "CERTIDAO_ESTADUAL"
  | "CERTIDAO_MUNICIPAL"
  | "FGTS"
  | "CNDT"
  | "FALENCIA_CONCORDATA"
  | "ATESTADO_CAPACIDADE_TECNICA"
  | "DECLARACAO"
  | "CONTRATO_SOCIAL"
  | "BALANCO_PATRIMONIAL";

type StatusFilter = "ALL" | "OK" | "ATENCAO" | "VENCIDO" | "FALTANTE";
type ExpiryFilter = "ALL" | "HOJE" | "PROXIMOS_7_DIAS" | "VENCIDAS";
type ValidationStatus = "PENDENTE" | "VALIDADO" | "REJEITADO";
type UploadCategory = Exclude<CategoryFilter, "ALL">;
type AutoFetchCategoryStatus = "FOUND" | "REQUIRES_UPLOAD" | "UNAVAILABLE";

type AutoFetchSnapshot = {
  cnpj: string;
  checkedAt: string;
  sourceChecks: Array<{
    source: "BRASILAPI" | "PNCP" | "TCU" | "CEIS_CNEP" | "SICAF" | "MANUAL";
    status: string;
    summary: string;
    referenceUrl: string | null;
  }>;
  categories: Array<{
    category: UploadCategory;
    categoryLabel: string;
    status: AutoFetchCategoryStatus;
    source: "BRASILAPI" | "PNCP" | "TCU" | "CEIS_CNEP" | "SICAF" | "MANUAL";
    summary: string;
    referenceUrl: string | null;
    persistedDocumentId: string | null;
  }>;
  persisted: {
    analysisId: string | null;
    documentCount: number;
    documents: Array<{
      documentId: string;
      category: UploadCategory;
      originalName: string;
    }>;
  };
  workerResult: CertidoesWorkerResult;
};

const categoryOptions: Array<{ value: CategoryFilter; label: string }> = [
  { value: "ALL", label: "Todas as categorias" },
  { value: "CERTIDAO_FEDERAL", label: "Certidao federal" },
  { value: "FGTS", label: "FGTS" },
  { value: "CNDT", label: "Trabalhista (CNDT)" },
  { value: "CERTIDAO_ESTADUAL", label: "Certidao estadual" },
  { value: "CERTIDAO_MUNICIPAL", label: "Certidao municipal" },
  { value: "FALENCIA_CONCORDATA", label: "Falencia e concordata" },
  { value: "CONTRATO_SOCIAL", label: "Contrato social" },
  { value: "BALANCO_PATRIMONIAL", label: "Balanco patrimonial" },
  { value: "DECLARACAO", label: "Declaracoes / procuracoes" },
  { value: "ATESTADO_CAPACIDADE_TECNICA", label: "Atestados tecnicos" },
  { value: "CARTAO_CNPJ", label: "Cartao CNPJ" }
];

const statusOptions: Array<{ value: StatusFilter; label: string }> = [
  { value: "ALL", label: "Todos os status" },
  { value: "OK", label: "OK" },
  { value: "ATENCAO", label: "Atencao" },
  { value: "VENCIDO", label: "Vencido" },
  { value: "FALTANTE", label: "Faltante" }
];

const uploadCategoryOptions: Array<{ value: UploadCategory; label: string }> = [
  { value: "CERTIDAO_FEDERAL", label: "Certidao federal" },
  { value: "FGTS", label: "FGTS" },
  { value: "CNDT", label: "Trabalhista (CNDT)" },
  { value: "CERTIDAO_ESTADUAL", label: "Certidao estadual" },
  { value: "CERTIDAO_MUNICIPAL", label: "Certidao municipal" },
  { value: "FALENCIA_CONCORDATA", label: "Falencia e concordata" },
  { value: "CONTRATO_SOCIAL", label: "Contrato social" },
  { value: "BALANCO_PATRIMONIAL", label: "Balanco patrimonial" },
  { value: "DECLARACAO", label: "Declaracoes / procuracoes" },
  { value: "ATESTADO_CAPACIDADE_TECNICA", label: "Atestados tecnicos" },
  { value: "CARTAO_CNPJ", label: "Cartao CNPJ" }
];

const expiryOptions: Array<{ value: ExpiryFilter; label: string }> = [
  { value: "ALL", label: "Qualquer vencimento" },
  { value: "HOJE", label: "Vencendo hoje" },
  { value: "PROXIMOS_7_DIAS", label: "Proximos 7 dias" },
  { value: "VENCIDAS", label: "Vencidas" }
];

function toDateInputValue(value: string | null) {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function statusBadgeTone(status: string) {
  if (status === "OK") {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534] dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200";
  }

  if (status === "VENCIDO" || status === "FALTANTE") {
    return "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200";
  }

  return "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200";
}

function autoFetchBadgeTone(status: AutoFetchCategoryStatus) {
  if (status === "FOUND") {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534] dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200";
  }

  if (status === "UNAVAILABLE") {
    return "border-[#CBD5E1] bg-[#F8FAFC] text-[#475467] dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]";
  }

  return "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200";
}

function certidaoStatusBadgeTone(status: CertidaoResult["status"]) {
  if (status === "OK") {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534] dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200";
  }

  if (status === "IRREGULAR" || status === "VENCIDA") {
    return "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200";
  }

  return "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200";
}

function certidaoStatusLabel(status: CertidaoResult["status"]) {
  if (status === "OK") return "Regular";
  if (status === "IRREGULAR") return "Irregular";
  if (status === "VENCIDA") return "Vencida";
  if (status === "PENDENTE_UPLOAD") return "Envio necessario";
  if (status === "MANUAL") return "Emissao assistida";
  if (status === "ERRO") return "Acao necessaria";
  return "Consultar e validar";
}

function certidaoTipoLabel(tipo: CertidaoResult["tipo"]) {
  if (tipo === "FEDERAL") return "Certidao federal";
  if (tipo === "FGTS") return "FGTS";
  if (tipo === "CNDT") return "CNDT";
  if (tipo === "ESTADUAL") return "Certidao estadual";
  if (tipo === "MUNICIPAL") return "Certidao municipal";
  if (tipo === "FALENCIA") return "Falencia e recuperacao judicial";
  return "Outro documento";
}

function certidaoActionLabel(acao: CertidaoAcao) {
  if (acao === "BAIXAR") return "Baixar certidao";
  if (acao === "EMITIR") return "Emitir no portal";
  if (acao === "ENVIAR") return "Enviar documento";
  return "Revisar validacao";
}

function scoreBadgeTone(label: CertidoesWorkerResult["score_label"]) {
  if (label === "Regularidade alta") {
    return "border-[#BBF7D0] bg-[#ECFDF3] text-[#166534] dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200";
  }

  if (label === "Risco de habilitacao") {
    return "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200";
  }

  return "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200";
}

function certidaoTipoToUploadCategory(tipo: CertidaoResult["tipo"]): UploadCategory | null {
  if (tipo === "FEDERAL") return "CERTIDAO_FEDERAL";
  if (tipo === "FGTS") return "FGTS";
  if (tipo === "CNDT") return "CNDT";
  if (tipo === "ESTADUAL") return "CERTIDAO_ESTADUAL";
  if (tipo === "MUNICIPAL") return "CERTIDAO_MUNICIPAL";
  if (tipo === "FALENCIA") return "FALENCIA_CONCORDATA";
  return null;
}

function trafficTone(status: QualificationCenterSnapshot["trafficLight"]["status"]) {
  if (status === "OK") {
    return "text-[#166534]";
  }

  if (status === "CRITICO") {
    return "text-[#B91C1C]";
  }

  return "text-[#92400E]";
}

function isQualificationCenterSnapshot(
  payload: QualificationCenterSnapshot | { error?: string } | null
): payload is QualificationCenterSnapshot {
  if (!payload || typeof payload !== "object") {
    return false;
  }

  return (
    "company" in payload &&
    "counters" in payload &&
    "trafficLight" in payload &&
    "checklist" in payload &&
    "documents" in payload &&
    Array.isArray(payload.documents)
  );
}

export function QualificationCenter({
  initialSnapshot
}: {
  initialSnapshot: QualificationCenterSnapshot;
}) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [category, setCategory] = useState<CategoryFilter>("ALL");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [expiryWindow, setExpiryWindow] = useState<ExpiryFilter>("ALL");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [isPending, startTransition] = useTransition();
  const [uploadAnalysisId, setUploadAnalysisId] = useState(
    initialSnapshot.analysisOptions[0]?.analysisId ?? ""
  );
  const [autoFetchAnalysisId, setAutoFetchAnalysisId] = useState(
    initialSnapshot.analysisOptions[0]?.analysisId ?? ""
  );
  const [uploadCategory, setUploadCategory] = useState<UploadCategory>("CERTIDAO_FEDERAL");
  const [uploadIssueDate, setUploadIssueDate] = useState("");
  const [uploadExpiryDate, setUploadExpiryDate] = useState("");
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadInputKey, setUploadInputKey] = useState(0);
  const [autoFetchResult, setAutoFetchResult] = useState<AutoFetchSnapshot | null>(null);
  const uploadSectionRef = useRef<HTMLElement | null>(null);
  const documentsSectionRef = useRef<HTMLElement | null>(null);
  const [draftById, setDraftById] = useState<
    Record<
      string,
      {
        validationStatus: ValidationStatus;
        issueDate: string;
        expiryDate: string;
        internalNote: string;
      }
    >
  >(
    Object.fromEntries(
      initialSnapshot.documents.map((row) => [
        row.id,
        {
          validationStatus: row.validationStatus,
          issueDate: toDateInputValue(row.issueDate),
          expiryDate: toDateInputValue(row.expiryDate),
          internalNote: row.internalNote ?? ""
        }
      ])
    )
  );

  const sortedDocuments = useMemo(
    () =>
      [...snapshot.documents].sort(
        (left, right) => new Date(right.uploadedAt).getTime() - new Date(left.uploadedAt).getTime()
      ),
    [snapshot.documents]
  );

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  function scrollToSection(target: { current: HTMLElement | null }) {
    target.current?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  function downloadPdfBase64(base64: string, fileName: string) {
    const normalizedBase64 = base64.includes(",") ? base64.split(",").pop() ?? base64 : base64;
    const byteCharacters = atob(normalizedBase64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let index = 0; index < byteCharacters.length; index += 1) {
      byteNumbers[index] = byteCharacters.charCodeAt(index);
    }

    const blob = new Blob([new Uint8Array(byteNumbers)], { type: "application/pdf" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  }

  function handleCertidaoAction(certidao: CertidaoResult) {
    if (certidao.acao === "BAIXAR") {
      if (certidao.pdf_url) {
        window.open(certidao.pdf_url, "_blank", "noopener,noreferrer");
        return;
      }

      if (certidao.pdf_base64) {
        downloadPdfBase64(certidao.pdf_base64, `certidao_${certidao.tipo.toLowerCase()}.pdf`);
        return;
      }

      if (certidao.url_emissao) {
        window.open(certidao.url_emissao, "_blank", "noopener,noreferrer");
        return;
      }

      feedback("error", "Nao foi encontrado arquivo para download desta certidao.");
      return;
    }

    if (certidao.acao === "EMITIR") {
      if (certidao.url_emissao) {
        window.open(certidao.url_emissao, "_blank", "noopener,noreferrer");
        return;
      }

      feedback("error", "O portal oficial desta certidao nao foi informado.");
      return;
    }

    if (certidao.acao === "ENVIAR") {
      const nextCategory = certidaoTipoToUploadCategory(certidao.tipo);
      if (nextCategory) {
        setUploadCategory(nextCategory);
      }
      scrollToSection(uploadSectionRef);
      feedback(
        "success",
        "Envie o PDF desta certidao na area de upload para validar a vigencia e monitorar vencimentos."
      );
      return;
    }

    scrollToSection(documentsSectionRef);
    feedback(
      "success",
      "Revise os dados extraidos na central de documentos e ajuste emissao ou vencimento se necessario."
    );
  }

  function hydrateDrafts(nextSnapshot: QualificationCenterSnapshot) {
    setDraftById((current) => {
      const next = { ...current };

      for (const row of nextSnapshot.documents) {
        if (!next[row.id]) {
          next[row.id] = {
            validationStatus: row.validationStatus,
            issueDate: toDateInputValue(row.issueDate),
            expiryDate: toDateInputValue(row.expiryDate),
            internalNote: row.internalNote ?? ""
          };
        }
      }

      return next;
    });
  }

  function loadSnapshot(options?: {
    category?: CategoryFilter;
    status?: StatusFilter;
    expiryWindow?: ExpiryFilter;
    search?: string;
  }) {
    startTransition(async () => {
      setMessage(null);
      try {
        const categoryParam = options?.category ?? category;
        const statusParam = options?.status ?? status;
        const expiryWindowParam = options?.expiryWindow ?? expiryWindow;
        const searchParam = options?.search ?? search;
        const params = new URLSearchParams();

        if (categoryParam !== "ALL") {
          params.set("category", categoryParam);
        }

        if (statusParam !== "ALL") {
          params.set("status", statusParam);
        }

        if (expiryWindowParam !== "ALL") {
          params.set("expiryWindow", expiryWindowParam);
        }

        if (searchParam.trim().length > 0) {
          params.set("search", searchParam.trim());
        }

        const queryString = params.toString();
        const response = await fetch(
          `/api/compliance/qualification${queryString ? `?${queryString}` : ""}`,
          {
          method: "GET",
          cache: "no-store"
          }
        );
        const payload = (await response.json().catch(() => null)) as
          | QualificationCenterSnapshot
          | { error?: string }
          | null;

        if (!response.ok || !isQualificationCenterSnapshot(payload)) {
          const maybeError =
            payload && typeof payload === "object" && "error" in payload
              ? payload.error
              : undefined;
          feedback("error", maybeError ?? "Falha ao carregar documentos.");
          return;
        }

        setSnapshot(payload);
        hydrateDrafts(payload);
        setUploadAnalysisId((current) => {
          if (current && payload.analysisOptions.some((item) => item.analysisId === current)) {
            return current;
          }

          return payload.analysisOptions[0]?.analysisId ?? "";
        });
        setAutoFetchAnalysisId((current) => {
          if (current && payload.analysisOptions.some((item) => item.analysisId === current)) {
            return current;
          }

          return payload.analysisOptions[0]?.analysisId ?? "";
        });
      } catch {
        feedback("error", "Falha de comunicacao ao carregar o centro de habilitacao.");
      }
    });
  }

  function saveDocument(documentId: string) {
    const draft = draftById[documentId];
    if (!draft) {
      feedback("error", "Rascunho nao encontrado.");
      return;
    }

    startTransition(async () => {
      setMessage(null);
      try {
        const response = await fetch(`/api/compliance/qualification/${documentId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            validationStatus: draft.validationStatus,
            issueDate: draft.issueDate || "",
            expiryDate: draft.expiryDate || "",
            internalNote: draft.internalNote
          })
        });
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;

        if (!response.ok) {
          feedback("error", payload?.error ?? "Falha ao salvar documento.");
          return;
        }

        feedback("success", "Documento atualizado com sucesso.");
        setEditingId(null);
        loadSnapshot();
      } catch {
        feedback("error", "Falha de comunicacao ao salvar documento.");
      }
    });
  }

  function uploadQualificationDocument() {
    if (!uploadAnalysisId) {
      feedback("error", "Selecione uma licitacao para anexar o documento.");
      return;
    }

    if (uploadFiles.length === 0) {
      feedback("error", "Selecione um arquivo para upload.");
      return;
    }

    if (!uploadExpiryDate) {
      feedback("error", "Informe a data de vencimento para monitoramento automatico.");
      return;
    }

    startTransition(async () => {
      setMessage(null);
      try {
        const formData = new FormData();
        formData.set("bucket", "QUALIFICACAO");
        formData.append("files", uploadFiles[0]);

        const uploadResponse = await fetch(`/api/analyses/${uploadAnalysisId}/upload`, {
          method: "POST",
          body: formData
        });
        const uploadPayload = (await uploadResponse.json().catch(() => null)) as
          | { uploaded?: string[]; error?: string }
          | null;

        if (!uploadResponse.ok) {
          feedback("error", uploadPayload?.error ?? "Falha ao enviar o documento.");
          return;
        }

        const uploadedIds = Array.isArray(uploadPayload?.uploaded) ? uploadPayload.uploaded : [];
        if (uploadedIds.length === 0) {
          feedback("error", "Upload concluido sem identificador de documento retornado.");
          return;
        }

        for (const documentId of uploadedIds) {
          const categoryResponse = await fetch(
            `/api/analyses/${uploadAnalysisId}/documents/${documentId}`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                category: uploadCategory
              })
            }
          );
          const categoryPayload = (await categoryResponse.json().catch(() => null)) as
            | { error?: string }
            | null;

          if (!categoryResponse.ok) {
            feedback("error", categoryPayload?.error ?? "Falha ao classificar o documento.");
            return;
          }

          const metadataResponse = await fetch(`/api/compliance/qualification/${documentId}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              issueDate: uploadIssueDate || "",
              expiryDate: uploadExpiryDate,
              validationStatus: "PENDENTE"
            })
          });
          const metadataPayload = (await metadataResponse.json().catch(() => null)) as
            | { error?: string }
            | null;

          if (!metadataResponse.ok) {
            feedback(
              "error",
              metadataPayload?.error ?? "Falha ao registrar validade do documento."
            );
            return;
          }
        }

        setUploadFiles([]);
        setUploadIssueDate("");
        setUploadExpiryDate("");
        setUploadInputKey((current) => current + 1);
        feedback("success", "Documento enviado e validade registrada com sucesso.");
        loadSnapshot();
      } catch {
        feedback("error", "Falha de comunicacao durante o upload.");
      }
    });
  }

  function runAutoFetchByCnpj() {
    startTransition(async () => {
      setMessage(null);
      try {
        const response = await fetch("/api/compliance/qualification/auto-fetch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            analysisId: autoFetchAnalysisId || undefined
          })
        });
        const payload = (await response.json().catch(() => null)) as
          | ({ ok?: boolean; error?: string } & Partial<AutoFetchSnapshot>)
          | null;

        if (
          !response.ok ||
          !payload?.ok ||
          !Array.isArray(payload.categories) ||
          !Array.isArray(payload.sourceChecks) ||
          !payload.persisted ||
          !payload.workerResult ||
          typeof payload.cnpj !== "string" ||
          typeof payload.checkedAt !== "string"
        ) {
          feedback("error", payload?.error ?? "Falha na busca automatica por CNPJ.");
          return;
        }

        const normalizedResult: AutoFetchSnapshot = {
          cnpj: payload.cnpj,
          checkedAt: payload.checkedAt,
          sourceChecks: payload.sourceChecks as AutoFetchSnapshot["sourceChecks"],
          categories: payload.categories as AutoFetchSnapshot["categories"],
          persisted: payload.persisted as AutoFetchSnapshot["persisted"],
          workerResult: payload.workerResult as AutoFetchSnapshot["workerResult"]
        };
        setAutoFetchResult(normalizedResult);

        const foundCount = normalizedResult.categories.filter((item) => item.status === "FOUND").length;
        const pendingCount = normalizedResult.categories.filter(
          (item) => item.status !== "FOUND"
        ).length;
        const persistedCount = normalizedResult.persisted.documentCount;
        feedback(
          "success",
          persistedCount > 0
            ? `Busca automatica concluida: ${foundCount} categoria(s) encontrada(s), ${pendingCount} pendente(s) e ${persistedCount} documento(s) salvo(s) na central.`
            : `Busca automatica concluida: ${foundCount} categoria(s) encontrada(s) e ${pendingCount} pendente(s) de upload.`
        );
        if (persistedCount > 0) {
          loadSnapshot();
        }
      } catch {
        feedback("error", "Falha de comunicacao na busca automatica por CNPJ.");
      }
    });
  }

  return (
    <div className="space-y-5">
      <section className="surface-strong px-6 py-6">
        <p className="panel-label dark:text-[#94A3B8]">Empresa vinculada</p>
        <h2 className="mt-2 text-xl font-semibold text-slate-950 dark:text-[#E2E8F0]">
          {snapshot.company.companyName || snapshot.company.tradeName || "Empresa sem nome"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
          {snapshot.company.cnpj
            ? formatCompanyIdentifier(snapshot.company.cnpj)
            : "CNPJ nao localizado no cadastro da empresa."}
        </p>
        <p className={`mt-3 text-sm font-semibold ${trafficTone(snapshot.trafficLight.status)}`}>
          Status da habilitacao: {snapshot.trafficLight.label}
        </p>
        <div className="mt-4 grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              Salvar na licitacao
            </span>
            <select
              value={autoFetchAnalysisId}
              onChange={(event) => setAutoFetchAnalysisId(event.target.value)}
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              <option value="">Apenas consultar (sem salvar)</option>
              {snapshot.analysisOptions.map((item) => (
                <option key={item.analysisId} value={item.analysisId}>
                  {item.caseName}
                </option>
              ))}
            </select>
          </label>
          <Button type="button" variant="outline" disabled={isPending} onClick={runAutoFetchByCnpj}>
            {isPending ? "Consultando..." : "Buscar certidoes por CNPJ"}
          </Button>
        </div>
      </section>

      {autoFetchResult ? (
        <section className="surface px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-slate-950 dark:text-[#E2E8F0]">
                Resultado da busca automatica
              </h3>
              <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
                CNPJ {autoFetchResult.cnpj} consultado em {formatDateTime(autoFetchResult.checkedAt)}.
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {autoFetchResult.categories.map((item) => (
              <article
                key={item.category}
                className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 dark:border-[#1E2A44] dark:bg-[#111C31]"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#E2E8F0]">
                    {item.categoryLabel}
                  </p>
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${autoFetchBadgeTone(item.status)}`}
                  >
                    {item.status === "FOUND" ? "Encontrado" : "Precisa upload"}
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground dark:text-[#94A3B8]">
                  Fonte: {item.source} | {item.summary}
                </p>
                {item.referenceUrl ? (
                  <a
                    href={item.referenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Abrir fonte oficial
                  </a>
                ) : null}
              </article>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-white px-4 py-4 dark:border-[#1E2A44] dark:bg-[#111C31]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                  Motor hibrido de certidoes
                </p>
                <h4 className="mt-1 text-base font-semibold text-slate-950 dark:text-[#E2E8F0]">
                  Score de regularidade {autoFetchResult.workerResult.score_regularidade}/100
                </h4>
              </div>
              <span
                className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${scoreBadgeTone(autoFetchResult.workerResult.score_label)}`}
              >
                {autoFetchResult.workerResult.score_label ?? "Atencao necessaria"}
              </span>
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {autoFetchResult.workerResult.certidoes.map((certidao) => (
                <article
                  key={`${certidao.tipo}-${certidao.fonte}`}
                  className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 dark:border-[#1E2A44] dark:bg-[#0F172A]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-[#E2E8F0]">
                        {certidaoTipoLabel(certidao.tipo)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground dark:text-[#94A3B8]">
                        {certidao.emissor ?? certidao.fonte}
                      </p>
                    </div>
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${certidaoStatusBadgeTone(certidao.status)}`}
                    >
                      {certidaoStatusLabel(certidao.status)}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-2 text-xs text-[#475467] dark:text-[#94A3B8] sm:grid-cols-2">
                    <p>
                      <span className="font-semibold text-slate-700 dark:text-[#CBD5E1]">
                        Validade:
                      </span>{" "}
                      {certidao.validade ? formatDateTime(certidao.validade) : "A confirmar"}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-700 dark:text-[#CBD5E1]">
                        Modo:
                      </span>{" "}
                      {certidao.modo === "AUTOMATICO"
                        ? "Automatico"
                        : certidao.modo === "UPLOAD"
                          ? "Upload"
                          : "Assistido"}
                    </p>
                  </div>

                  <p className="mt-3 text-sm text-[#334155] dark:text-[#CBD5E1]">
                    {certidao.mensagem}
                  </p>

                  {certidao.instrucao ? (
                    <p className="mt-2 text-xs text-[#475467] dark:text-[#94A3B8]">
                      {certidao.instrucao}
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleCertidaoAction(certidao)}
                      className="gap-2"
                    >
                      {certidao.acao === "BAIXAR" ? (
                        <Download className="h-4 w-4" />
                      ) : certidao.acao === "EMITIR" ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : certidao.acao === "ENVIAR" ? (
                        <Upload className="h-4 w-4" />
                      ) : (
                        <FileSearch className="h-4 w-4" />
                      )}
                      {certidaoActionLabel(certidao.acao)}
                    </Button>
                    {certidao.url_emissao ? (
                      <a
                        href={certidao.url_emissao}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        Abrir portal oficial
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 dark:border-[#1E2A44] dark:bg-[#111C31]">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              Fontes consultadas
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {autoFetchResult.sourceChecks.map((item) => (
                <span
                  key={`${item.source}-${item.status}`}
                  className="inline-flex rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#334155] dark:border-[#2B3A55] dark:bg-[#0F172A] dark:text-[#94A3B8]"
                >
                  {item.source}: {item.status}
                </span>
              ))}
            </div>
            {autoFetchResult.persisted.documentCount > 0 ? (
              <p className="mt-2 text-xs text-[#475467] dark:text-[#94A3B8]">
                {autoFetchResult.persisted.documentCount} documento(s) salvos automaticamente na
                central de habilitacao.
              </p>
            ) : (
              <p className="mt-2 text-xs text-[#475467] dark:text-[#94A3B8]">
                Nenhum documento foi salvo automaticamente nesta execucao.
              </p>
            )}
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Metric
          icon={Clock3}
          label="Vencendo hoje"
          value={String(snapshot.counters.expiringToday)}
          tone="text-[#92400E]"
        />
        <Metric
          icon={AlertTriangle}
          label="Proximos 7 dias"
          value={String(snapshot.counters.expiringNext7Days)}
          tone="text-[#92400E]"
        />
        <Metric
          icon={ShieldAlert}
          label="Vencidos"
          value={String(snapshot.counters.expired)}
          tone="text-[#B91C1C]"
        />
        <Metric
          icon={Clock3}
          label="Com atencao"
          value={String(snapshot.counters.attention)}
          tone="text-[#92400E]"
        />
        <Metric
          icon={CheckCircle2}
          label="Total documentos"
          value={String(snapshot.counters.totalDocuments)}
          tone="text-[#166534]"
        />
      </div>

      <section className="surface px-6 py-5">
        <div className="flex flex-wrap gap-2">
          {snapshot.checklist.map((row) => (
            <span
              key={row.key}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeTone(row.status)}`}
            >
              {row.label}: {row.status}
            </span>
          ))}
        </div>
      </section>

      <section className="surface px-6 py-5">
        <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-5">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8] dark:text-[#94A3B8]">
              Categoria
            </span>
            <select
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
              value={category}
              onChange={(event) => {
                const next = event.target.value as CategoryFilter;
                setCategory(next);
                loadSnapshot({
                  category: next
                });
              }}
            >
              {categoryOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8] dark:text-[#94A3B8]">
              Status
            </span>
            <select
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
              value={status}
              onChange={(event) => {
                const next = event.target.value as StatusFilter;
                setStatus(next);
                loadSnapshot({
                  status: next
                });
              }}
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8] dark:text-[#94A3B8]">
              Vencimento
            </span>
            <select
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
              value={expiryWindow}
              onChange={(event) => {
                const next = event.target.value as ExpiryFilter;
                setExpiryWindow(next);
                loadSnapshot({
                  expiryWindow: next
                });
              }}
            >
              {expiryOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 md:col-span-2 xl:col-span-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8] dark:text-[#94A3B8]">
              Buscar
            </span>
            <div className="flex gap-2">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Arquivo, caso ou orgao"
              />
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => loadSnapshot()}
              >
                Filtrar
              </Button>
            </div>
          </label>
        </div>
      </section>

      <section ref={uploadSectionRef} className="surface">
        <header className="border-b border-[#E5E7EB] px-6 py-4 dark:border-[#1E2A44]">
          <h3 className="text-lg font-semibold text-slate-950 dark:text-[#E2E8F0]">
            Upload manual de habilitacao
          </h3>
          <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
            Quando o sistema nao localizar documento online, envie o arquivo e informe a validade.
          </p>
        </header>
        <div className="grid gap-3 px-6 py-5 md:grid-cols-2 xl:grid-cols-5">
          <label className="space-y-1 md:col-span-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              Licitacao
            </span>
            <select
              value={uploadAnalysisId}
              onChange={(event) => setUploadAnalysisId(event.target.value)}
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              {snapshot.analysisOptions.length === 0 ? (
                <option value="">Sem licitacao disponivel</option>
              ) : (
                snapshot.analysisOptions.map((item) => (
                  <option key={item.analysisId} value={item.analysisId}>
                    {item.caseName}
                  </option>
                ))
              )}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              Categoria
            </span>
            <select
              value={uploadCategory}
              onChange={(event) => setUploadCategory(event.target.value as UploadCategory)}
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              {uploadCategoryOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              Emissao
            </span>
            <input
              type="date"
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
              value={uploadIssueDate}
              onChange={(event) => setUploadIssueDate(event.target.value)}
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              Vencimento
            </span>
            <input
              type="date"
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
              value={uploadExpiryDate}
              onChange={(event) => setUploadExpiryDate(event.target.value)}
            />
          </label>
          <label className="space-y-1 md:col-span-3 xl:col-span-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              Arquivo
            </span>
            <input
              key={uploadInputKey}
              type="file"
              className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#E2E8F0] file:px-2.5 file:py-1.5 file:text-xs file:font-semibold dark:bg-[#111C31] dark:text-[#E2E8F0] dark:file:bg-[#1E2A44] dark:file:text-[#E2E8F0]"
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
              onChange={(event) => {
                const files = event.target.files ? Array.from(event.target.files) : [];
                setUploadFiles(files.slice(0, 1));
              }}
            />
          </label>
          <div className="flex items-end">
            <Button type="button" disabled={isPending} onClick={uploadQualificationDocument}>
              {isPending ? "Enviando..." : "Enviar documento"}
            </Button>
          </div>
        </div>
      </section>

      <section ref={documentsSectionRef} className="surface">
        <header className="border-b border-[#E5E7EB] px-6 py-4 dark:border-[#1E2A44]">
          <h3 className="text-lg font-semibold text-slate-950 dark:text-[#E2E8F0]">
            Central de documentos de habilitacao
          </h3>
          <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
            Exibe somente documentos de habilitacao da empresa para monitorar vencimentos.
          </p>
        </header>
        <div className="space-y-3 px-6 py-5">
          {sortedDocuments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-4 text-sm text-muted-foreground dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]">
              Nenhum documento encontrado no filtro atual.
            </p>
          ) : (
            sortedDocuments.map((row) => {
              const draft = draftById[row.id] ?? {
                validationStatus: row.validationStatus,
                issueDate: toDateInputValue(row.issueDate),
                expiryDate: toDateInputValue(row.expiryDate),
                internalNote: row.internalNote ?? ""
              };
              const isEditing = editingId === row.id;

              return (
                <article key={row.id} className="rounded-2xl border border-[#E5E7EB] bg-white px-4 py-4 dark:border-[#1E2A44] dark:bg-[#111C31]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-[#E2E8F0]">
                        {row.originalName}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground dark:text-[#94A3B8]">
                        {row.categoryLabel} | {row.caseName} | Upload {formatDateTime(row.uploadedAt)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground dark:text-[#94A3B8]">
                        Validade: {row.expiryDate ? formatDateTime(row.expiryDate) : "Nao informada"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusBadgeTone(row.status)}`}
                      >
                        {row.status}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingId(isEditing ? null : row.id)}
                      >
                        {isEditing ? "Fechar" : "Editar"}
                      </Button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="mt-3 grid gap-3 md:grid-cols-4">
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Validacao
                        </span>
                        <select
                          className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#0F172A] dark:text-[#E2E8F0]"
                          value={draft.validationStatus}
                          onChange={(event) =>
                            setDraftById((current) => ({
                              ...current,
                              [row.id]: {
                                ...draft,
                                validationStatus: event.target.value as ValidationStatus
                              }
                            }))
                          }
                        >
                          <option value="PENDENTE">Pendente</option>
                          <option value="VALIDADO">Validado</option>
                          <option value="REJEITADO">Rejeitado</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Emissao
                        </span>
                        <input
                          type="date"
                          className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#0F172A] dark:text-[#E2E8F0]"
                          value={draft.issueDate}
                          onChange={(event) =>
                            setDraftById((current) => ({
                              ...current,
                              [row.id]: { ...draft, issueDate: event.target.value }
                            }))
                          }
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Vencimento
                        </span>
                        <input
                          type="date"
                          className="h-10 w-full rounded-xl border border-input/90 bg-white px-3 text-sm dark:bg-[#0F172A] dark:text-[#E2E8F0]"
                          value={draft.expiryDate}
                          onChange={(event) =>
                            setDraftById((current) => ({
                              ...current,
                              [row.id]: { ...draft, expiryDate: event.target.value }
                            }))
                          }
                        />
                      </label>
                      <div className="flex items-end">
                        <Button
                          size="sm"
                          disabled={isPending}
                          onClick={() => saveDocument(row.id)}
                        >
                          {isPending ? "Salvando..." : "Salvar"}
                        </Button>
                      </div>
                      <label className="space-y-1 md:col-span-4">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Nota interna
                        </span>
                        <textarea
                          className="min-h-[88px] w-full rounded-xl border border-input/90 bg-white px-3 py-2 text-sm dark:bg-[#0F172A] dark:text-[#E2E8F0]"
                          value={draft.internalNote}
                          onChange={(event) =>
                            setDraftById((current) => ({
                              ...current,
                              [row.id]: { ...draft, internalNote: event.target.value }
                            }))
                          }
                        />
                      </label>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </section>

      {message ? (
        <div
          className={
            messageTone === "success"
              ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
              : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
          }
        >
          {message}
        </div>
      ) : null}
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  tone
}: {
  icon: typeof Clock3;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <div className="rounded-[18px] border border-[#D7DEEA] bg-white px-4 py-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
      <div className={`flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] ${tone}`}>
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#E2E8F0]">
        {value}
      </p>
    </div>
  );
}
