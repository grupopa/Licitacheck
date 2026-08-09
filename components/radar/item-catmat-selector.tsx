"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

type CatalogSuggestion = {
  type: "CATMAT" | "CATSER";
  code: number;
  description: string;
  score: number;
  groupName: string | null;
  className: string | null;
};

type Props = {
  itemId: string;
  itemDescription: string;
  currentCatmat: string | null;
  currentCatser: string | null;
  currentSource: string | null;
  currentConfidence: string | null;
  numeroControlePncp: string;
  onRecalculate: () => void;
};

export function ItemCatmatSelector({
  itemId,
  itemDescription,
  currentCatmat,
  currentCatser,
  currentSource,
  currentConfidence,
  numeroControlePncp,
  onRecalculate,
}: Props) {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [suggestions, setSuggestions] = useState<CatalogSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const hasSelection = Boolean(currentCatmat || currentCatser);
  const confidenceColor = currentConfidence === "HIGH" ? "text-emerald-600" : currentConfidence === "MEDIUM" ? "text-amber-600" : "text-muted-foreground";
  const codeLabel = currentCatmat ? `CATMAT ${currentCatmat}` : currentCatser ? `CATSER ${currentCatser}` : null;

  const doSearch = useCallback(async (term: string) => {
    if (term.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/catalogo/search?q=${encodeURIComponent(term)}&limit=6`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Falha ao buscar catálogo");
      const data = await res.json();
      setSuggestions(data.suggestions ?? []);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError("Erro ao buscar CATMAT/CATSER");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (searchTerm.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => doSearch(searchTerm), 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [searchTerm, open, doSearch]);

  useEffect(() => {
    if (!open || hasSelection) {
      return;
    }

    if (searchTerm.trim().length > 0) {
      return;
    }

    const initialTerm = itemDescription.trim();
    if (initialTerm.length < 2) {
      return;
    }

    setSearchTerm(initialTerm);
  }, [hasSelection, itemDescription, open, searchTerm]);

  const selectCode = useCallback(async (type: "CATMAT" | "CATSER", code: number) => {
    setSaving(true);
    setError(null);
    try {
      const catmatCode = type === "CATMAT" ? String(code) : null;
      const catserCode = type === "CATSER" ? String(code) : null;
      const res = await fetch(`/api/radar/opportunity/items/${encodeURIComponent(itemId)}/catmat`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catmatCode, catserCode }),
      });
      if (!res.ok) throw new Error("Falha ao salvar código");
      setOpen(false);
      setSearchTerm("");
      setSuggestions([]);
      onRecalculate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }, [itemId, onRecalculate]);

  const clearCode = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/radar/opportunity/items/${encodeURIComponent(itemId)}/catmat`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catmatCode: null, catserCode: null }),
      });
      if (!res.ok) throw new Error("Falha ao limpar código");
      setOpen(false);
      setSearchTerm("");
      setSuggestions([]);
      onRecalculate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao limpar");
    } finally {
      setSaving(false);
    }
  }, [itemId, onRecalculate]);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
          hasSelection
            ? "bg-blue-400/15 text-primary border border-blue-400/30 hover:bg-blue-400/25"
            : "bg-muted text-muted-foreground border border-border/60 hover:bg-neutral-100"
        )}
      >
        {codeLabel ? (
          <>
            <span className={cn("w-1.5 h-1.5 rounded-full", confidenceColor)} />
            {codeLabel}
          </>
        ) : (
          "CATMAT"
        )}
        <ChevronDown className="w-3 h-3" />
      </button>

      {open && (
        <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
      )}

      {open && (
        <div className="absolute right-0 top-8 z-50 w-80 rounded-xl border border-border bg-background shadow-xl">
          <div className="p-3 border-b border-border">
            <div className="flex items-center gap-2 bg-neutral-100 rounded-lg px-3 py-2">
              <Search className="w-4 h-4 text-muted-foreground shrink-0" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar CATMAT/CATSER..."
                className="bg-transparent border-none outline-none text-sm w-full text-foreground placeholder:text-muted-foreground"
                autoFocus
              />
              {loading && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground shrink-0" />}
            </div>
          </div>

          {currentSource === "MANUAL" && codeLabel && (
            <div className="px-3 py-2 border-b border-border bg-blue-400/5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-primary">
                  {codeLabel} · Fonte: Manual · Confiança: Alta
                </span>
                <button
                  type="button"
                  onClick={clearCode}
                  disabled={saving}
                  className="text-xs text-rose-600 hover:text-rose-700"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {!hasSelection && !currentSource && (
            <div className="px-3 py-2 border-b border-border text-xs text-muted-foreground">
              Sem CATMAT/CATSER confiável. Selecione manualmente para melhorar a estimativa.
            </div>
          )}

          <div className="max-h-52 overflow-y-auto">
            {suggestions.length === 0 && !loading && searchTerm.trim().length >= 2 && (
              <div className="px-3 py-4 text-xs text-center text-muted-foreground">
                Nenhum código encontrado para &ldquo;{searchTerm}&rdquo;
              </div>
            )}
            {suggestions.map((s) => (
              <button
                key={`${s.type}-${s.code}`}
                type="button"
                disabled={saving}
                onClick={() => selectCode(s.type, s.code)}
                className="w-full text-left px-3 py-2.5 hover:bg-muted transition-colors border-b border-border/50 last:border-0"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-foreground">
                    {s.type} {s.code}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {s.groupName ?? s.className ?? ""}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                  {s.description}
                </p>
              </button>
            ))}
            {!searchTerm.trim() && (
              <div className="px-3 py-4 text-xs text-center text-muted-foreground">
                Digite um termo para buscar no catálogo
              </div>
            )}
          </div>

          {error && (
            <div className="px-3 py-2 border-t border-border">
              <p className="text-xs text-rose-600">{error}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
