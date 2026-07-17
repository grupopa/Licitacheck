"use client";

import { useState } from "react";
import {
  ExternalLink,
  Link2,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

// ─── Types ────────────────────────────────────────────────────────────────────

interface MonitoredLink {
  id: string;
  portal: string;
  url: string;
  label: string;
  status: string;
  lastCheckedAt: string | null;
  lastMessageAt: string | null;
  lastError: string | null;
  companyCnpj: string | null;
}

interface Props {
  links: MonitoredLink[];
  onAddLink: () => void;
  onRefresh: () => void;
}

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  monitoring: {
    label: "Monitorando",
    className: "bg-success/10 text-success",
  },
  waiting_agent: {
    label: "Aguardando monitor",
    className: "bg-warning/10 text-warning-foreground",
  },
  active: {
    label: "Ativo",
    className: "bg-success/10 text-success",
  },
  paused: {
    label: "Pausado",
    className: "bg-neutral-100 text-neutral-500",
  },
  error: {
    label: "Erro",
    className: "bg-destructive/10 text-destructive",
  },
  expired: {
    label: "Expirado",
    className: "bg-neutral-100 text-neutral-500",
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

export function MonitoredLinksSection({ links, onAddLink, onRefresh }: Props) {
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);

  const handlePause = async (linkId: string) => {
    setActionLoading(linkId);
    try {
      await fetch("/api/monitoring/links", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: linkId, status: "paused" }),
      });
      onRefresh();
    } finally {
      setActionLoading(null);
      setMenuOpen(null);
    }
  };

  const handleReactivate = async (linkId: string) => {
    setActionLoading(linkId);
    try {
      await fetch("/api/monitoring/links", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: linkId, status: "active" }),
      });
      onRefresh();
    } finally {
      setActionLoading(null);
      setMenuOpen(null);
    }
  };

  const handleDelete = async (linkId: string) => {
    if (!confirm("Tem certeza que deseja excluir este link?")) return;
    setActionLoading(linkId);
    try {
      await fetch("/api/monitoring/links", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: linkId }),
      });
      onRefresh();
    } finally {
      setActionLoading(null);
      setMenuOpen(null);
    }
  };

  const activeLinks = links.filter((l) => l.status !== "paused");
  const pausedLinks = links.filter((l) => l.status === "paused");

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Link2 className="h-4 w-4 text-primary" />
              Links BLL/BNC
            </CardTitle>
            <CardDescription>
              Links de sessao monitorados pelo aplicativo local.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={onAddLink}>
            <Plus className="mr-2 h-3.5 w-3.5" />
            Adicionar
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {links.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-200 bg-neutral-100/20 px-6 py-8 text-center">
            <Link2 className="mx-auto h-8 w-8 text-neutral-500/50" />
            <p className="mt-3 text-sm font-medium text-neutral-900">
              Nenhum link cadastrado
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Adicione links de sessao BLL ou BNC para monitorar mensagens de licitacoes nesses portais.
            </p>
            <Button variant="outline" size="sm" className="mt-4" onClick={onAddLink}>
              <Plus className="mr-2 h-3.5 w-3.5" />
              Adicionar primeiro link
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {activeLinks.map((link) => (
              <LinkRow
                key={link.id}
                link={link}
                loading={actionLoading === link.id}
                menuOpen={menuOpen === link.id}
                onToggleMenu={() => setMenuOpen(menuOpen === link.id ? null : link.id)}
                onPause={() => handlePause(link.id)}
                onDelete={() => handleDelete(link.id)}
              />
            ))}
            {pausedLinks.length > 0 && (
              <>
                <div className="my-3 border-t border-neutral-200" />
                <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
                  Pausados ({pausedLinks.length})
                </p>
                {pausedLinks.map((link) => (
                  <LinkRow
                    key={link.id}
                    link={link}
                    loading={actionLoading === link.id}
                    menuOpen={menuOpen === link.id}
                    onToggleMenu={() => setMenuOpen(menuOpen === link.id ? null : link.id)}
                    onReactivate={() => handleReactivate(link.id)}
                    onDelete={() => handleDelete(link.id)}
                  />
                ))}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Link row ─────────────────────────────────────────────────────────────────

function LinkRow({
  link,
  loading,
  menuOpen,
  onToggleMenu,
  onPause,
  onReactivate,
  onDelete,
}: {
  link: MonitoredLink;
  loading: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onPause?: () => void;
  onReactivate?: () => void;
  onDelete: () => void;
}) {
  const config = STATUS_CONFIG[link.status] || STATUS_CONFIG.waiting_agent;
  const portalLabel = link.portal.toUpperCase();

  return (
    <div className="group relative flex items-center gap-3 rounded-lg border border-neutral-200 bg-white px-4 py-3 transition-colors hover:bg-neutral-50">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-neutral-50">
        <span className="text-xs font-bold text-neutral-500">{portalLabel}</span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-neutral-900">
            {link.label || truncateUrl(link.url)}
          </span>
          <Badge variant="outline" className={`shrink-0 text-xs ${config.className}`}>
            {config.label}
          </Badge>
        </div>
        <div className="mt-0.5 flex items-center gap-3 text-xs text-neutral-500">
          <span className="truncate max-w-[200px]">{truncateUrl(link.url)}</span>
          {link.lastCheckedAt && (
            <span>Verificado: {formatShortDate(link.lastCheckedAt)}</span>
          )}
          {link.status === "error" && link.lastError && (
            <span className="text-destructive truncate max-w-[150px]">{link.lastError}</span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="relative shrink-0">
        <button
          onClick={onToggleMenu}
          disabled={loading}
          className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
        >
          <MoreVertical className="h-4 w-4" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-8 z-10 w-40 rounded-lg border border-neutral-200 bg-white py-1 shadow-lg">
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2 text-xs text-neutral-900 hover:bg-neutral-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir link
            </a>
            {link.status !== "paused" && onPause && (
              <button
                onClick={onPause}
                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-neutral-900 hover:bg-neutral-100"
              >
                <Pause className="h-3.5 w-3.5" />
                Pausar
              </button>
            )}
            {link.status === "paused" && onReactivate && (
              <button
                onClick={onReactivate}
                className="flex w-full items-center gap-2 px-3 py-2 text-xs text-neutral-900 hover:bg-neutral-100"
              >
                <Play className="h-3.5 w-3.5" />
                Reativar
              </button>
            )}
            <button
              onClick={onDelete}
              className="flex w-full items-center gap-2 px-3 py-2 text-xs text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function truncateUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.length > 30
      ? parsed.pathname.slice(0, 27) + "..."
      : parsed.pathname;
    return `${parsed.hostname}${path}`;
  } catch {
    return url.length > 50 ? url.slice(0, 47) + "..." : url;
  }
}

function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
