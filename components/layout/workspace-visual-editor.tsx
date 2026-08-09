"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { EyeOff, MousePointer2, RotateCcw, Save, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type VisualElementEdit = {
  text?: string;
  hidden?: boolean;
};

type VisualPageEdits = Record<string, VisualElementEdit>;

const candidateSelector = [
  "main h1",
  "main h2",
  "main h3",
  "main h4",
  "main p",
  "main a",
  "main button",
  "main label",
  "main th",
  "main td",
  "main li",
  "main [data-visual-editable]"
].join(",");

function isUsefulCandidate(element: Element) {
  const text = element.textContent?.trim().replace(/\s+/g, " ") ?? "";

  if (text.length === 0 || text.length > 220) {
    return false;
  }

  if (element.closest("[data-visual-editor-panel]")) {
    return false;
  }

  return true;
}

function getElementPath(element: Element) {
  const main = document.querySelector("main");

  if (!main || !main.contains(element)) {
    return "";
  }

  const parts: string[] = [];
  let current: Element | null = element;

  while (current && current !== main) {
    const parent: HTMLElement | null = current.parentElement;

    if (!parent) {
      break;
    }

    const sameTagSiblings = Array.from(parent.children) as Element[];
    const sameTagIndex = sameTagSiblings.filter(
      (child: Element) => child.tagName === current?.tagName
    );
    const index = Math.max(1, sameTagIndex.indexOf(current) + 1);
    parts.unshift(`${current.tagName.toLowerCase()}:nth-of-type(${index})`);
    current = parent;
  }

  return parts.join(">");
}

function findElementByPath(path: string) {
  const main = document.querySelector("main");

  if (!main || !path) {
    return null;
  }

  try {
    return main.querySelector<HTMLElement>(path);
  } catch {
    return null;
  }
}

function assignCandidateMetadata() {
  const candidates = Array.from(document.querySelectorAll<HTMLElement>(candidateSelector)).filter(
    isUsefulCandidate
  );

  for (const candidate of candidates) {
    const path = getElementPath(candidate);

    if (!path) {
      continue;
    }

    candidate.dataset.visualEditPath = path;
    candidate.classList.add("visual-edit-candidate");
  }

  return candidates;
}

function restoreOriginals() {
  document.querySelectorAll<HTMLElement>("[data-visual-edit-original-text]").forEach((element) => {
    element.textContent = element.dataset.visualEditOriginalText ?? element.textContent;
    element.removeAttribute("data-visual-edit-original-text");
  });

  document.querySelectorAll<HTMLElement>("[data-visual-edit-hidden]").forEach((element) => {
    element.style.display = element.dataset.visualEditOriginalDisplay ?? "";
    element.removeAttribute("data-visual-edit-hidden");
    element.removeAttribute("data-visual-edit-original-display");
  });
}

function applyEdits(edits: VisualPageEdits) {
  restoreOriginals();
  assignCandidateMetadata();

  for (const [path, edit] of Object.entries(edits)) {
    const element = findElementByPath(path);

    if (!element) {
      continue;
    }

    if (typeof edit.text === "string") {
      element.dataset.visualEditOriginalText = element.textContent ?? "";
      element.textContent = edit.text;
    }

    if (edit.hidden) {
      element.dataset.visualEditHidden = "true";
      element.dataset.visualEditOriginalDisplay = element.style.display;
      element.style.display = "none";
    }
  }
}

export function WorkspaceVisualEditor({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const [isEditing, setIsEditing] = useState(false);
  const [edits, setEdits] = useState<VisualPageEdits>({});
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selectedText, setSelectedText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const lastSelectedElementRef = useRef<HTMLElement | null>(null);

  const selectedLabel = useMemo(() => {
    if (!selectedPath) {
      return "Nenhum elemento selecionado";
    }

    const element = findElementByPath(selectedPath);
    const text = element?.textContent?.trim().replace(/\s+/g, " ").slice(0, 54);
    return `${element?.tagName.toLowerCase() ?? "elemento"}${text ? `: ${text}` : ""}`;
  }, [selectedPath]);

  const loadEdits = useCallback(async () => {
    if (!enabled) {
      return;
    }

    const response = await fetch(`/api/admin/visual-edits?path=${encodeURIComponent(pathname ?? "")}`, {
      cache: "no-store"
    });
    const payload = (await response.json().catch(() => null)) as
      | {
          edits?: VisualPageEdits;
        }
      | null;

    const nextEdits = payload?.edits ?? {};
    setEdits(nextEdits);
    window.setTimeout(() => applyEdits(nextEdits), 50);
  }, [enabled, pathname]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadEdits();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadEdits]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const timers = [80, 400, 1200].map((delay) =>
      window.setTimeout(() => applyEdits(edits), delay)
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [edits, enabled, pathname]);

  useEffect(() => {
    if (!isEditing) {
      document.documentElement.classList.remove("visual-editing-active");
      document
        .querySelectorAll<HTMLElement>("[data-visual-edit-selected]")
        .forEach((element) => element.removeAttribute("data-visual-edit-selected"));
      return;
    }

    document.documentElement.classList.add("visual-editing-active");
    assignCandidateMetadata();

    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;

      if (target.closest("[data-visual-editor-panel]")) {
        return;
      }

      const candidate = target.closest<HTMLElement>("[data-visual-edit-path]");

      if (!candidate) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      lastSelectedElementRef.current?.removeAttribute("data-visual-edit-selected");
      candidate.dataset.visualEditSelected = "true";
      lastSelectedElementRef.current = candidate;

      const path = candidate.dataset.visualEditPath ?? getElementPath(candidate);
      setSelectedPath(path);
      setSelectedText(candidate.textContent?.trim().replace(/\s+/g, " ") ?? "");
      setMessage(null);
    };

    document.addEventListener("click", handleClick, true);

    return () => {
      document.removeEventListener("click", handleClick, true);
      document.documentElement.classList.remove("visual-editing-active");
    };
  }, [isEditing]);

  const patchEdit = async (edit: VisualElementEdit) => {
    if (!selectedPath) {
      return;
    }

    const response = await fetch("/api/admin/visual-edits", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        path: pathname,
        elementPath: selectedPath,
        ...edit
      })
    });
    const payload = (await response.json().catch(() => null)) as
      | {
          edits?: VisualPageEdits;
          error?: string;
        }
      | null;

    if (!response.ok || !payload?.edits) {
      setMessage(payload?.error ?? "Falha ao salvar edição.");
      return;
    }

    setEdits(payload.edits);
    applyEdits(payload.edits);
    setMessage("Alteração salva.");
  };

  const deleteEdit = async () => {
    if (!selectedPath) {
      return;
    }

    const response = await fetch("/api/admin/visual-edits", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        path: pathname,
        elementPath: selectedPath
      })
    });
    const payload = (await response.json().catch(() => null)) as
      | {
          edits?: VisualPageEdits;
          error?: string;
        }
      | null;

    if (!response.ok || !payload?.edits) {
      setMessage(payload?.error ?? "Falha ao restaurar elemento.");
      return;
    }

    setEdits(payload.edits);
    applyEdits(payload.edits);
    setMessage("Elemento restaurado.");
  };

  if (!enabled) {
    return null;
  }

  return (
    <div data-visual-editor-panel className="fixed bottom-5 right-5 z-[80] print:hidden">
      {!isEditing ? (
        <Button
          type="button"
          className="gap-2 shadow-xl"
          onClick={() => {
            setIsEditing(true);
            setMessage("Clique em um texto ou botão da tela para editar.");
          }}
        >
          <MousePointer2 className="h-4 w-4" />
          Editar tela
        </Button>
      ) : (
        <div className="w-[360px] rounded-2xl border border-border bg-background p-4 text-foreground shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Editor visual
              </p>
              <p className="mt-1 text-sm font-semibold">{pathname}</p>
            </div>
            <button
              type="button"
              className="rounded-full p-2 text-muted-foreground hover:bg-neutral-100"
              onClick={() => setIsEditing(false)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 rounded-xl border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
            {selectedLabel}
          </div>

          <div className="mt-3 space-y-2">
            <Textarea
              value={selectedText}
              onChange={(event) => setSelectedText(event.target.value)}
              disabled={!selectedPath}
              className="min-h-[110px] text-sm"
              placeholder="Clique em um texto da tela."
            />
          </div>

          {message ? <p className="mt-2 text-xs text-primary">{message}</p> : null}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button
              type="button"
              size="sm"
              disabled={!selectedPath}
              onClick={() => patchEdit({ text: selectedText })}
            >
              <Save className="mr-2 h-4 w-4" />
              Texto
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!selectedPath}
              onClick={() => patchEdit({ hidden: true })}
            >
              <EyeOff className="mr-2 h-4 w-4" />
              Ocultar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!selectedPath}
              onClick={deleteEdit}
              className="col-span-2"
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Restaurar selecionado
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
