"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent, MouseEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Code2,
  Copy,
  Eye,
  Plus,
  Trash2
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type ManagedPage = {
  key: "landing" | "pricing" | "terms" | "privacy";
  title: string;
  path: string;
  description: string;
  html: string;
  isPublished: boolean;
  updatedAt: string | null;
  updatedByUserId: string | null;
};

const PAGE_KEY_LABELS: Record<ManagedPage["key"], string> = {
  landing: "Página inicial",
  pricing: "Página de preços",
  terms: "Termos de uso",
  privacy: "Política de privacidade"
};

type EditorMode = "visual" | "html";

const editableSelector = "h1,h2,h3,h4,h5,h6,p,li,a,button,span,strong,em,small";

function stripEditorMetadata(rawHtml: string) {
  if (typeof window === "undefined") {
    return rawHtml;
  }

  const template = document.createElement("template");
  template.innerHTML = rawHtml;
  template.content.querySelectorAll<HTMLElement>("[data-lc-editor-id]").forEach((element) => {
    element.removeAttribute("data-lc-editor-id");
    element.removeAttribute("data-lc-editor-selected");
    element.removeAttribute("draggable");
  });

  return template.innerHTML.trim();
}

function assignEditorMetadata(root: HTMLElement) {
  let index = 0;
  root.querySelectorAll<HTMLElement>("*").forEach((element) => {
    if (!element.dataset.lcEditorId) {
      index += 1;
      element.dataset.lcEditorId = `editable-${Date.now()}-${index}`;
    }

    if (element.parentElement === root) {
      element.draggable = true;
    }
  });
}

function prepareHtmlForVisualEditor(rawHtml: string) {
  if (typeof window === "undefined") {
    return rawHtml;
  }

  const wrapper = document.createElement("div");
  wrapper.innerHTML = rawHtml.trim() || "<section><h1>Seu conteúdo</h1><p>Edite visualmente esta página.</p></section>";
  assignEditorMetadata(wrapper);
  return wrapper.innerHTML;
}

export function AdminPagesConsole({ initialPages }: { initialPages: ManagedPage[] }) {
  const router = useRouter();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const draggedIdRef = useRef<string | null>(null);
  const [pages, setPages] = useState(initialPages);
  const [activeKey, setActiveKey] = useState<ManagedPage["key"]>(
    initialPages[0]?.key ?? "landing"
  );
  const [html, setHtml] = useState(
    initialPages.find((page) => page.key === (initialPages[0]?.key ?? "landing"))?.html ?? ""
  );
  const [isPublished, setIsPublished] = useState(
    initialPages.find((page) => page.key === (initialPages[0]?.key ?? "landing"))?.isPublished ??
      false
  );
  const [editorMode, setEditorMode] = useState<EditorMode>("visual");
  const [selectedEditorId, setSelectedEditorId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");

  const activePage = useMemo(
    () => pages.find((page) => page.key === activeKey) ?? null,
    [activeKey, pages]
  );

  const selectedElementLabel = useMemo(() => {
    if (!selectedEditorId || !editorRef.current) {
      return "Nenhum bloco selecionado";
    }

    const element = editorRef.current.querySelector<HTMLElement>(
      `[data-lc-editor-id="${selectedEditorId}"]`
    );

    if (!element) {
      return "Nenhum bloco selecionado";
    }

    const text = element.textContent?.trim().replace(/\s+/g, " ").slice(0, 42);
    return `${element.tagName.toLowerCase()}${text ? `: ${text}` : ""}`;
  }, [selectedEditorId]);

  useEffect(() => {
    if (editorMode !== "visual" || !editorRef.current) {
      return;
    }

    editorRef.current.innerHTML = prepareHtmlForVisualEditor(html);
    setSelectedEditorId(null);
  }, [activeKey, editorMode, html]);

  const switchPage = (page: ManagedPage) => {
    setActiveKey(page.key);
    setHtml(page.html);
    setIsPublished(page.isPublished);
    setSelectedEditorId(null);
    setMessage(null);
  };

  const syncHtmlFromVisualEditor = () => {
    if (!editorRef.current) {
      return;
    }

    setHtml(stripEditorMetadata(editorRef.current.innerHTML));
  };

  const getSelectedElement = () => {
    if (!selectedEditorId || !editorRef.current) {
      return null;
    }

    return editorRef.current.querySelector<HTMLElement>(
      `[data-lc-editor-id="${selectedEditorId}"]`
    );
  };

  const selectElement = (element: HTMLElement | null) => {
    if (!editorRef.current) {
      return;
    }

    editorRef.current
      .querySelectorAll<HTMLElement>("[data-lc-editor-selected]")
      .forEach((node) => node.removeAttribute("data-lc-editor-selected"));

    if (!element || element === editorRef.current) {
      setSelectedEditorId(null);
      return;
    }

    if (!element.dataset.lcEditorId) {
      assignEditorMetadata(editorRef.current);
    }

    element.dataset.lcEditorSelected = "true";
    setSelectedEditorId(element.dataset.lcEditorId ?? null);
  };

  const handleVisualClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("a,button")) {
      event.preventDefault();
    }

    const target = event.target as HTMLElement;
    const editableElement = target.closest<HTMLElement>(editableSelector);
    const blockElement = target.closest<HTMLElement>("[data-lc-editor-id]");
    selectElement(editableElement ?? blockElement);
  };

  const deleteSelectedElement = () => {
    const element = getSelectedElement();

    if (!element) {
      return;
    }

    element.remove();
    setSelectedEditorId(null);
    syncHtmlFromVisualEditor();
  };

  const duplicateSelectedElement = () => {
    const element = getSelectedElement();

    if (!element) {
      return;
    }

    const clone = element.cloneNode(true) as HTMLElement;
    clone.querySelectorAll<HTMLElement>("[data-lc-editor-id]").forEach((node) => {
      node.removeAttribute("data-lc-editor-id");
      node.removeAttribute("data-lc-editor-selected");
    });
    clone.removeAttribute("data-lc-editor-id");
    clone.removeAttribute("data-lc-editor-selected");
    element.after(clone);

    if (editorRef.current) {
      assignEditorMetadata(editorRef.current);
    }

    selectElement(clone);
    syncHtmlFromVisualEditor();
  };

  const moveSelectedElement = (direction: "up" | "down") => {
    const element = getSelectedElement();

    if (!element || !element.parentElement) {
      return;
    }

    if (direction === "up" && element.previousElementSibling) {
      element.parentElement.insertBefore(element, element.previousElementSibling);
    }

    if (direction === "down" && element.nextElementSibling) {
      element.parentElement.insertBefore(element.nextElementSibling, element);
    }

    selectElement(element);
    syncHtmlFromVisualEditor();
  };

  const addSection = () => {
    if (!editorRef.current) {
      return;
    }

    const section = document.createElement("section");
    section.innerHTML = "<h2>Novo bloco</h2><p>Edite este texto diretamente no editor visual.</p>";
    editorRef.current.append(section);
    assignEditorMetadata(editorRef.current);
    selectElement(section);
    syncHtmlFromVisualEditor();
  };

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-lc-editor-id]");

    if (!target || target.parentElement !== editorRef.current) {
      return;
    }

    draggedIdRef.current = target.dataset.lcEditorId ?? null;
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();

    if (!editorRef.current || !draggedIdRef.current) {
      return;
    }

    const dragged = editorRef.current.querySelector<HTMLElement>(
      `[data-lc-editor-id="${draggedIdRef.current}"]`
    );
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-lc-editor-id]");

    if (!dragged || !target || dragged === target || target.parentElement !== editorRef.current) {
      draggedIdRef.current = null;
      return;
    }

    const targetBox = target.getBoundingClientRect();
    const shouldInsertAfter = event.clientY > targetBox.top + targetBox.height / 2;

    if (shouldInsertAfter) {
      target.after(dragged);
    } else {
      target.before(dragged);
    }

    selectElement(dragged);
    syncHtmlFromVisualEditor();
    draggedIdRef.current = null;
  };

  const saveActivePage = async () => {
    if (!activePage) {
      return;
    }

    setIsSaving(true);
    setMessage(null);
    const htmlToSave =
      editorMode === "visual" && editorRef.current
        ? stripEditorMetadata(editorRef.current.innerHTML)
        : html;

    try {
      const response = await fetch("/api/admin/pages", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          pageKey: activePage.key,
          html: htmlToSave,
          isPublished
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            page?: ManagedPage;
          }
        | null;

      if (!response.ok) {
        setMessageTone("error");
        setMessage(payload?.error ?? "Falha ao salvar HTML da página.");
        return;
      }

      const nextPage = payload?.page;
      if (nextPage) {
        setPages((current) =>
          current.map((page) => (page.key === nextPage.key ? nextPage : page))
        );
        setHtml(nextPage.html);
      }

      setMessageTone("success");
      setMessage("Página salva com sucesso.");
      router.refresh();
    } catch {
      setMessageTone("error");
      setMessage("Falha de comunicação ao salvar página.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="admin-page">
      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Páginas públicas</p>
          <CardTitle className="mt-2">Editor visual com publicação</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            {pages.map((page) => {
              const isActive = page.key === activeKey;
              return (
                <button
                  key={page.key}
                  type="button"
                  onClick={() => switchPage(page)}
                  className={
                    isActive
                      ? "rounded-xl border border-[#2563EB] bg-blue-50 dark:bg-blue-950/30 px-4 py-3 text-left"
                      : "rounded-xl border border-[#D7DEEA] bg-white px-4 py-3 text-left transition hover:bg-background"
                  }
                >
                  <p className="text-sm font-semibold text-card-foreground">{PAGE_KEY_LABELS[page.key]}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{page.path}</p>
                  <p className="mt-2 text-xs">
                    <span
                      className={
                        page.isPublished ? "text-emerald-700 font-medium" : "text-amber-700 font-medium"
                      }
                    >
                      {page.isPublished ? "Publicado" : "Rascunho"}
                    </span>
                  </p>
                </button>
              );
            })}
          </div>

          {activePage ? (
            <div className="space-y-4 rounded-2xl border border-[#D7DEEA] bg-white p-4">
              <div>
                <p className="text-sm font-semibold text-card-foreground">{activePage.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{activePage.description}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-full border border-[#D7DEEA] bg-background p-1">
                  <button
                    type="button"
                    onClick={() => setEditorMode("visual")}
                    className={
                      editorMode === "visual"
                        ? "inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-foreground shadow-sm"
                        : "inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-muted-foreground"
                    }
                  >
                    <Eye className="h-4 w-4" />
                    Visual
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      syncHtmlFromVisualEditor();
                      setEditorMode("html");
                    }}
                    className={
                      editorMode === "html"
                        ? "inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-foreground shadow-sm"
                        : "inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-muted-foreground"
                    }
                  >
                    <Code2 className="h-4 w-4" />
                    HTML
                  </button>
                </div>

                {editorMode === "visual" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={addSection}>
                      <Plus className="mr-2 h-4 w-4" />
                      Seção
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => moveSelectedElement("up")}
                      disabled={!selectedEditorId}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => moveSelectedElement("down")}
                      disabled={!selectedEditorId}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={duplicateSelectedElement}
                      disabled={!selectedEditorId}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={deleteSelectedElement}
                      disabled={!selectedEditorId}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label>{editorMode === "visual" ? "Página" : "HTML da página"}</Label>
                {editorMode === "visual" ? (
                  <div className="space-y-2">
                    <div className="rounded-xl border border-[#D7DEEA] bg-background px-3 py-2 text-xs text-muted-foreground">
                      {selectedElementLabel}
                    </div>
                    <div
                      ref={editorRef}
                      contentEditable
                      suppressContentEditableWarning
                      onClick={handleVisualClick}
                      onInput={syncHtmlFromVisualEditor}
                      onBlur={syncHtmlFromVisualEditor}
                      onDragStart={handleDragStart}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={handleDrop}
                      className="admin-visual-page-editor min-h-[520px] overflow-auto rounded-2xl border border-[#D7DEEA] bg-white p-5 text-foreground outline-none focus:border-[#2563EB]"
                    />
                  </div>
                ) : (
                  <Textarea
                    value={html}
                    onChange={(event) => setHtml(event.target.value)}
                    className="min-h-[520px] font-mono text-xs"
                    placeholder="<section><h1>Seu conteúdo</h1><p>Edite em HTML.</p></section>"
                  />
                )}
              </div>

              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-slate-900"
                  checked={isPublished}
                  onChange={(event) => setIsPublished(event.target.checked)}
                />
                Publicar imediatamente no site
              </label>

              {activePage.updatedAt ? (
                <p className="text-xs text-muted-foreground">
                  Última atualização: {new Date(activePage.updatedAt).toLocaleString("pt-BR")}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Sem histórico de atualização.</p>
              )}

              {message ? (
                <div
                  className={
                    messageTone === "success"
                      ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
                      : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700"
                  }
                >
                  {message}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button onClick={saveActivePage} disabled={isSaving}>
                  {isSaving ? "Salvando..." : "Salvar página"}
                </Button>
                <Button asChild variant="outline">
                  <a href={activePage.path} target="_blank" rel="noreferrer">
                    Abrir página publicada
                  </a>
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
