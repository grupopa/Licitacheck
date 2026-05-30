"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  FileUp,
  History,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Tab = "status" | "historico" | "base";

type StatsData = {
  health: boolean;
  enabled?: boolean;
  hasApiKey?: boolean;
  stats: { totalDocuments: number; totalChunks: number; embeddingsCount: number } | null;
  message?: string;
};

type HistoryEntry = {
  id?: string;
  decision?: string;
  confidence?: number;
  createdAt?: string;
  filename?: string;
};

const DECISION_LABELS: Record<string, { label: string; color: string }> = {
  PARTICIPAR: { label: "Participar", color: "text-emerald-400" },
  PARTICIPAR_COM_ATENCAO: { label: "Com atenção", color: "text-amber-400" },
  NAO_PARTICIPAR: { label: "Não participar", color: "text-rose-400" },
  PEDIR_ESCLARECIMENTO: { label: "Esclarecimento", color: "text-blue-400" },
  IMPUGNAR: { label: "Impugnar", color: "text-orange-400" },
  ANALISE_INSUFICIENTE: { label: "Insuficiente", color: "text-muted-foreground" },
};

export function AdminAiLabPanel() {
  const [activeTab, setActiveTab] = useState<Tab>("status");
  const [stats, setStats] = useState<StatsData | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{ ok: boolean; error?: string } | null>(null);

  const fetchStats = async () => {
    setStatsLoading(true);
    try {
      const response = await fetch("/api/admin/ai-lab/stats");
      const data = (await response.json()) as StatsData;
      setStats(data);
    } catch {
      setStats({ health: false, stats: null, message: "Falha ao conectar." });
    } finally {
      setStatsLoading(false);
    }
  };

  const fetchHistory = async () => {
    setHistoryLoading(true);
    try {
      const response = await fetch("/api/admin/ai-lab/history");
      const data = (await response.json()) as { runs: HistoryEntry[] };
      setHistory(data.runs ?? []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    void fetchStats();
  }, []);

  useEffect(() => {
    if (activeTab === "historico" && history.length === 0) {
      void fetchHistory();
    }
  }, [activeTab]);

  const handleUpload = async () => {
    if (!uploadFile || uploading) return;
    setUploading(true);
    setUploadResult(null);
    try {
      const formData = new FormData();
      formData.append("document", uploadFile);
      const response = await fetch("/api/admin/ai-lab/knowledge", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      setUploadResult(data);
      if (data.ok) {
        setUploadFile(null);
        void fetchStats();
      }
    } catch {
      setUploadResult({ ok: false, error: "Erro de rede ao fazer upload." });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-white/10 pb-1">
        {(
          [
            { id: "status", label: "Status", icon: Activity },
            { id: "historico", label: "Histórico", icon: History },
            { id: "base", label: "Base Jurídica", icon: BookOpen },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              activeTab === id
                ? "bg-blue-500/15 text-blue-300"
                : "text-muted-foreground hover:bg-white/[0.04] hover:text-muted-foreground"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === "status" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Status do AI Lab</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={statsLoading}
              onClick={() => void fetchStats()}
              className="h-8 gap-2 border-white/10 bg-white/[0.03] text-xs text-muted-foreground hover:bg-white/[0.08]"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", statsLoading && "animate-spin")} />
              Atualizar
            </Button>
          </div>

          {statsLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Verificando...
            </div>
          ) : stats ? (
            <div className="space-y-3">
              <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B1220] px-4 py-3">
                {stats.health ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">
                    {stats.health ? "AI Lab online" : "AI Lab indisponível"}
                  </p>
                  {stats.message ? (
                    <p className="mt-1 text-xs leading-5 text-amber-400">{stats.message}</p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    <span className={cn("text-xs", stats.enabled ? "text-emerald-400" : "text-rose-400")}>
                      AI_LAB_ENABLED: {stats.enabled ? "true ✓" : "false ✗"}
                    </span>
                    <span className={cn("text-xs", stats.hasApiKey ? "text-emerald-400" : "text-rose-400")}>
                      API Key: {stats.hasApiKey ? "configurada ✓" : "ausente ✗"}
                    </span>
                  </div>
                </div>
              </div>

              {stats.stats ? (
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { icon: FileUp, label: "Documentos", value: stats.stats.totalDocuments },
                    { icon: Database, label: "Chunks", value: stats.stats.totalChunks },
                    { icon: Activity, label: "Embeddings", value: stats.stats.embeddingsCount },
                  ].map(({ icon: Icon, label, value }) => (
                    <div
                      key={label}
                      className="rounded-xl border border-white/10 bg-[#0B1220] px-3 py-3 text-center"
                    >
                      <Icon className="mx-auto h-4 w-4 text-blue-400" />
                      <p className="mt-2 text-lg font-semibold text-foreground">{value.toLocaleString("pt-BR")}</p>
                      <p className="text-xs text-muted-foreground">{label}</p>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {activeTab === "historico" ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Últimas análises</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={historyLoading}
              onClick={() => void fetchHistory()}
              className="h-8 gap-2 border-white/10 bg-white/[0.03] text-xs text-muted-foreground hover:bg-white/[0.08]"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", historyLoading && "animate-spin")} />
              Atualizar
            </Button>
          </div>

          {historyLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando...
            </div>
          ) : history.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-muted-foreground">
              Nenhuma análise registrada no AI Lab.
            </p>
          ) : (
            <div className="space-y-2">
              {history.slice(0, 20).map((entry, index) => {
                const decisionInfo = entry.decision ? (DECISION_LABELS[entry.decision] ?? { label: entry.decision, color: "text-muted-foreground" }) : null;
                return (
                  <div
                    key={entry.id ?? index}
                    className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0B1220] px-4 py-3"
                  >
                    <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-foreground">
                        {entry.filename ?? "Documento analisado"}
                      </p>
                      {entry.createdAt ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {new Date(entry.createdAt).toLocaleString("pt-BR")}
                        </p>
                      ) : null}
                    </div>
                    {decisionInfo ? (
                      <span className={cn("shrink-0 text-xs font-semibold", decisionInfo.color)}>
                        {decisionInfo.label}
                      </span>
                    ) : null}
                    {typeof entry.confidence === "number" ? (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {Math.round(entry.confidence * 100)}%
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {activeTab === "base" ? (
        <div className="space-y-4">
          <p className="text-sm font-medium text-muted-foreground">Upload para base jurídica</p>
          <p className="text-xs text-muted-foreground">
            Envie PDFs, DOCXs ou TXTs com leis, acórdãos do TCU, modelos ou jurisprudência.
            O AI Lab processa automaticamente e adiciona à base de busca semântica.
          </p>

          <div className="rounded-xl border border-dashed border-white/10 bg-[#0B1220] px-4 py-5">
            <input
              type="file"
              id="ai-lab-upload"
              accept=".pdf,.docx,.doc,.txt,.html"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setUploadFile(file);
                setUploadResult(null);
              }}
            />
            <label
              htmlFor="ai-lab-upload"
              className="flex cursor-pointer flex-col items-center gap-2 text-center"
            >
              <FileUp className="h-8 w-8 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                {uploadFile ? uploadFile.name : "Clique para selecionar um arquivo"}
              </span>
              <span className="text-xs text-muted-foreground">PDF, DOCX, TXT, HTML — máx. 20 MB</span>
            </label>
          </div>

          {uploadFile ? (
            <Button
              type="button"
              disabled={uploading}
              onClick={() => void handleUpload()}
              className="w-full gap-2 bg-blue-600 text-sm font-semibold hover:bg-blue-500"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {uploading ? "Enviando..." : "Enviar para base jurídica"}
            </Button>
          ) : null}

          {uploadResult ? (
            <div
              className={cn(
                "flex items-center gap-2 rounded-xl border px-4 py-3 text-sm",
                uploadResult.ok
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-400/30 bg-rose-500/10 text-rose-300"
              )}
            >
              {uploadResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              {uploadResult.ok ? "Documento enviado com sucesso." : (uploadResult.error ?? "Falha no upload.")}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
