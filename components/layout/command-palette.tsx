"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CalendarDays,
  ClipboardList,
  Compass,
  FileCheck2,
  FileSearch,
  Gavel,
  LayoutDashboard,
  Lightbulb,
  Search,
  Target,
} from "lucide-react";

import { cn } from "@/lib/utils";

type PaletteItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  group: "navigation" | "tools";
  shortcut?: string;
};

const PALETTE_ITEMS: PaletteItem[] = [
  { href: "/inicio", label: "Início", icon: LayoutDashboard, group: "navigation", shortcut: "G H" },
  { href: "/radar", label: "Radar", icon: Compass, group: "navigation", shortcut: "G R" },
  { href: "/opportunities", label: "Esteira de Licitações", icon: Target, group: "navigation", shortcut: "G L" },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, group: "navigation", shortcut: "G A" },
  { href: "/ferramentas/propostas", label: "Propostas", icon: ClipboardList, group: "navigation", shortcut: "G P" },
  { href: "/ferramentas/habilitacao", label: "Habilitação", icon: FileCheck2, group: "navigation", shortcut: "G B" },
  { href: "/analyses", label: "Inteligência", icon: FileSearch, group: "tools", shortcut: "G I" },
  { href: "/opportunities/bidding", label: "Lances", icon: Gavel, group: "tools", shortcut: "G D" },
  { href: "/ferramentas", label: "Ferramentas", icon: Lightbulb, group: "tools", shortcut: "G T" },
];

type GroupedItems = {
  navigation: PaletteItem[];
  tools: PaletteItem[];
};

export function CommandPalette({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const grouped: GroupedItems = { navigation: [], tools: [] };
  for (const item of PALETTE_ITEMS) {
    grouped[item.group].push(item);
  }

  const searchFilter = useCallback(
    (items: PaletteItem[]) => {
      if (!query.trim()) return items;
      const term = query.toLowerCase().trim();
      return items.filter(
        (item) =>
          item.label.toLowerCase().includes(term) ||
          item.href.toLowerCase().includes(term)
      );
    },
    [query]
  );

  const filteredNav = searchFilter(grouped.navigation);
  const filteredTools = searchFilter(grouped.tools);

  const allVisible: PaletteItem[] = [...filteredNav, ...filteredTools];

  const safeIndex = Math.min(selectedIndex, Math.max(0, allVisible.length - 1));

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleSelect = useCallback(
    (item: PaletteItem) => {
      router.push(item.href as Route);
      setOpen(false);
    },
    [router]
  );

  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.querySelector(`[data-index="${safeIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [safeIndex]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % allVisible.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + allVisible.length) % allVisible.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (allVisible[safeIndex]) {
          handleSelect(allVisible[safeIndex]);
        }
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    },
    [allVisible, safeIndex, handleSelect]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 pt-[15vh]"
      onClick={() => setOpen(false)}
    >
      <div
        className="mx-4 w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            placeholder="Buscar páginas..."
            aria-label="Buscar páginas"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <kbd className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-muted-foreground">
            ESC
          </kbd>
        </div>

        <ul ref={listRef} className="max-h-[360px] overflow-y-auto p-2">
          {filteredNav.length > 0 && (
            <>
              <li className="mb-1 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                Navegação
              </li>
              {filteredNav.map((item, index) => (
                <li key={item.href}>
                  <button
                    type="button"
                    data-index={index}
                    onClick={() => handleSelect(item)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:outline-none",
                      safeIndex === index
                        ? "bg-[#2563EB] text-foreground"
                        : "text-muted-foreground hover:bg-white/[0.06]"
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.shortcut && (
                      <kbd className="text-[10px] text-muted-foreground">
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                </li>
              ))}
            </>
          )}

          {filteredTools.length > 0 && filteredNav.length > 0 && (
            <li className="mx-3 my-2 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          )}

          {filteredTools.length > 0 && (
            <>
              <li className="mb-1 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                Ferramentas
              </li>
              {filteredTools.map((item, index) => {
                const globalIndex = filteredNav.length + index;
                return (
                  <li key={item.href}>
                    <button
                      type="button"
                      data-index={globalIndex}
                      onClick={() => handleSelect(item)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                        safeIndex === globalIndex
                          ? "bg-[#2563EB] text-foreground"
                          : "text-muted-foreground hover:bg-white/[0.06]"
                      )}
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 text-left">{item.label}</span>
                      {item.shortcut && (
                        <kbd className="text-[10px] text-muted-foreground">
                          {item.shortcut}
                        </kbd>
                      )}
                    </button>
                  </li>
                );
              })}
            </>
          )}

          {allVisible.length === 0 && (
            <li className="py-8 text-center text-sm text-muted-foreground">
              Nenhum resultado encontrado.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
