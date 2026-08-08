"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Search, HardDrive } from "lucide-react";

import { DriveFileCard } from "./drive-file-card";
import { DrivePreviewModal } from "./drive-preview-modal";
import { DriveUploadZone } from "./drive-upload-zone";
import { EmptyState } from "@/components/shared/empty-state";
import { MetricCard, WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import type { DriveFileItem } from "@/types/drive";

type TabValue = "ALL" | "EDITAL" | "TERMO_REFERENCIA" | "QUALIFICACAO" | "PROPOSTA_CATALOGO";

const TABS: { value: TabValue; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "EDITAL", label: "Edital" },
  { value: "TERMO_REFERENCIA", label: "Termo de Referência" },
  { value: "QUALIFICACAO", label: "Qualificação" },
  { value: "PROPOSTA_CATALOGO", label: "Proposta / Catálogo" }
];

const BUCKET_LABELS: Record<string, string> = {
  EDITAL: "Edital",
  TERMO_REFERENCIA: "Termo de Referência",
  QUALIFICACAO: "Qualificação",
  PROPOSTA_CATALOGO: "Proposta / Catálogo"
};

export function DrivePage() {
  const [items, setItems] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabValue>("ALL");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [previewItem, setPreviewItem] = useState<DriveFileItem | null>(null);
  const [isPending, startTransition] = useTransition();

  const fetchFiles = useCallback((tab: TabValue, searchVal: string, category: string, signal?: AbortSignal) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (tab !== "ALL") params.set("bucket", tab);
    if (searchVal) params.set("search", searchVal);
    if (category !== "ALL") params.set("category", category);

    fetch(`/api/drive/files?${params}`, { signal })
      .then((r) => r.json())
      .then((data) => {
        setItems(data.items ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchFiles(activeTab, search, categoryFilter, controller.signal);
    return () => controller.abort();
  }, [activeTab, search, categoryFilter, fetchFiles]);

  const handleTabChange = (tab: TabValue) => {
    setActiveTab(tab);
  };

  const handleDelete = (item: DriveFileItem) => {
    if (!confirm(`Excluir "${item.originalName}"?`)) return;
    startTransition(async () => {
      try {
        const res = await fetch(`/api/drive/files/${item.id}?source=${item.source}`, { method: "DELETE" });
        if (res.ok) {
          setItems((prev) => prev.filter((i) => i.id !== item.id));
        }
      } catch {
        // keep item in UI on network error
      }
    });
  };

  const bucketCounts = items.reduce<Record<string, number>>((acc, item) => {
    acc[item.bucket] = (acc[item.bucket] ?? 0) + 1;
    return acc;
  }, {});

  const totalSize = items.reduce((acc, item) => acc + item.fileSizeBytes, 0);
  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Arquivos"
        title="Drive"
        description="Centralize todos os seus documentos num único lugar. Edital, termo de referência, habilitação e proposta."
      />

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Total de arquivos" value={items.length.toString()} />
        <MetricCard label="Espaço usado" value={formatSize(totalSize)} />
        {(["EDITAL", "TERMO_REFERENCIA", "QUALIFICACAO", "PROPOSTA_CATALOGO"] as const).map((bucket) => (
          <MetricCard
            key={bucket}
            label={BUCKET_LABELS[bucket]}
            value={(bucketCounts[bucket] ?? 0).toString()}
          />
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((tab) => (
            <Button
              key={tab.value}
              variant={activeTab === tab.value ? "default" : "outline"}
              size="sm"
              onClick={() => handleTabChange(tab.value)}
            >
              {tab.label}
              {tab.value !== "ALL" && bucketCounts[tab.value] != null ? (
                <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${
                  activeTab === tab.value
                    ? "bg-white/20"
                    : "bg-neutral-100 text-neutral-600"
                }`}>
                  {bucketCounts[tab.value]}
                </span>
              ) : null}
            </Button>
          ))}
        </div>

        {/* Search + filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <Input
              placeholder="Buscar por nome..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[220px]">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todas as categorias</SelectItem>
              {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([key, label]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Upload zone */}
        <DriveUploadZone
          bucket={activeTab === "ALL" ? "QUALIFICACAO" : activeTab as "EDITAL" | "TERMO_REFERENCIA" | "QUALIFICACAO" | "PROPOSTA_CATALOGO"}
          onUploadComplete={() => fetchFiles(activeTab, search, categoryFilter)}
        />
      </div>

      {/* File grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-neutral-100" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={HardDrive}
          title="Nenhum arquivo encontrado"
          description={
            search || categoryFilter !== "ALL"
              ? "Tente ajustar os filtros ou buscar por outro termo."
              : "Envie documentos usando a área de upload acima. Aceitamos PDF, DOCX e TXT."
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => (
            <DriveFileCard
              key={`${item.source}-${item.id}`}
              item={item}
              onPreview={setPreviewItem}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <DrivePreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
      />
    </WorkspacePage>
  );
}
