"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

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

export function AdminPagesConsole({ initialPages }: { initialPages: ManagedPage[] }) {
  const router = useRouter();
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
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");

  const activePage = useMemo(
    () => pages.find((page) => page.key === activeKey) ?? null,
    [activeKey, pages]
  );

  const switchPage = (page: ManagedPage) => {
    setActiveKey(page.key);
    setHtml(page.html);
    setIsPublished(page.isPublished);
    setMessage(null);
  };

  const saveActivePage = async () => {
    if (!activePage) {
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      const response = await fetch("/api/admin/pages", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          pageKey: activePage.key,
          html,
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
    <div className="space-y-5">
      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Páginas públicas</p>
          <CardTitle className="mt-2">Editor HTML com publicação</CardTitle>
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
                      ? "rounded-xl border border-[#2563EB] bg-[#EFF6FF] px-4 py-3 text-left"
                      : "rounded-xl border border-[#D7DEEA] bg-white px-4 py-3 text-left transition hover:bg-[#F8FAFC]"
                  }
                >
                  <p className="text-sm font-semibold text-slate-900">{PAGE_KEY_LABELS[page.key]}</p>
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
                <p className="text-sm font-semibold text-slate-900">{activePage.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{activePage.description}</p>
              </div>

              <div className="space-y-2">
                <Label>HTML da página</Label>
                <Textarea
                  value={html}
                  onChange={(event) => setHtml(event.target.value)}
                  className="min-h-[420px] font-mono text-xs"
                  placeholder="<section><h1>Seu conteúdo</h1><p>Edite em HTML.</p></section>"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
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
