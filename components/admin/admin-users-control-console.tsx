"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";

type PlanKey = "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
type UserRole = "ADMIN" | "CUSTOMER";
type SubscriptionStatus = "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
type LifecycleAction = "BLOCK" | "UNBLOCK" | "FORCE_LOGOUT" | "RESET_PASSWORD" | "DELETE" | "IMPERSONATE";

type PlanOption = { key: PlanKey; name: string };
type ManagedUserRow = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  companyName: string | null;
  companyCnpj: string | null;
  plan: { planKey: PlanKey; status: SubscriptionStatus } | null;
  analysesCount: number;
  activeSessions: number;
  lastSessionAt: string | null;
  isBlocked: boolean;
};
type UsersSummary = {
  total: number;
  blocked: number;
  active: number;
  admins: number;
  customers: number;
  withTrial: number;
};

const PAGE_SIZE = 20;

function statusLabel(status: SubscriptionStatus) {
  if (status === "ACTIVE") return "Ativa";
  if (status === "TRIALING") return "Trial";
  if (status === "PAST_DUE") return "Em atraso";
  return "Cancelada";
}

function statusClass(status: SubscriptionStatus) {
  const base = "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold";
  if (status === "ACTIVE") return `${base} border-emerald-300/70 bg-emerald-50 text-emerald-700`;
  if (status === "TRIALING") return `${base} border-sky-300/70 bg-sky-50 text-sky-700`;
  if (status === "PAST_DUE") return `${base} border-amber-300/70 bg-amber-50 text-amber-700`;
  return `${base} border-slate-300/70 bg-slate-50 text-slate-700`;
}

export function AdminUsersControlConsole({
  initialUsers,
  summary,
  planOptions,
  currentAdminId,
  isCurrentSuperAdmin
}: {
  initialUsers: ManagedUserRow[];
  summary: UsersSummary;
  planOptions: PlanOption[];
  currentAdminId: string;
  isCurrentSuperAdmin: boolean;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [draftRoleById, setDraftRoleById] = useState<Record<string, UserRole>>(
    Object.fromEntries(initialUsers.map((user) => [user.id, user.role]))
  );
  const [draftPlanById, setDraftPlanById] = useState<Record<string, PlanKey>>(
    Object.fromEntries(initialUsers.map((user) => [user.id, user.plan?.planKey ?? "FREE_TRIAL"])) as Record<
      string,
      PlanKey
    >
  );

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return users;
    return users.filter((user) => {
      return (
        user.name.toLowerCase().includes(normalized) ||
        user.email.toLowerCase().includes(normalized) ||
        (user.companyName ?? "").toLowerCase().includes(normalized) ||
        (user.companyCnpj ?? "").includes(normalized)
      );
    });
  }, [users, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const currentRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function runLifecycle(userId: string, action: LifecycleAction, newPassword?: string) {
    setActionLoading(`${action}:${userId}`);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/users/${userId}/lifecycle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(newPassword ? { newPassword } : {}) })
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; password?: string; redirectTo?: string }
        | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha na ação administrativa.");
        return;
      }

      if (action === "BLOCK") {
        setUsers((current) =>
          current.map((user) =>
            user.id === userId ? { ...user, isBlocked: true, activeSessions: 0 } : user
          )
        );
      } else if (action === "UNBLOCK") {
        setUsers((current) =>
          current.map((user) => (user.id === userId ? { ...user, isBlocked: false } : user))
        );
      } else if (action === "FORCE_LOGOUT") {
        setUsers((current) =>
          current.map((user) => (user.id === userId ? { ...user, activeSessions: 0 } : user))
        );
      } else if (action === "DELETE") {
        setUsers((current) => current.filter((user) => user.id !== userId));
        setSelectedIds((current) => current.filter((id) => id !== userId));
      } else if (action === "RESET_PASSWORD" && payload?.password) {
        window.alert(`Senha temporária: ${payload.password}`);
      } else if (action === "IMPERSONATE" && payload?.redirectTo) {
        window.location.href = payload.redirectTo;
        return;
      }

      feedback("success", "Ação aplicada com sucesso.");
    } catch {
      feedback("error", "Falha de comunicação.");
    } finally {
      setActionLoading(null);
    }
  }

  async function saveAccess(userId: string) {
    setActionLoading(`ACCESS:${userId}`);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: draftRoleById[userId] ?? "CUSTOMER",
          planKey: draftPlanById[userId] ?? "FREE_TRIAL"
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao salvar acesso.");
        return;
      }
      setUsers((current) =>
        current.map((user) =>
          user.id === userId
            ? {
                ...user,
                role: draftRoleById[userId] ?? "CUSTOMER",
                plan: {
                  planKey: draftPlanById[userId] ?? "FREE_TRIAL",
                  status: user.plan?.status ?? "ACTIVE"
                }
              }
            : user
        )
      );
      feedback("success", "Acesso atualizado.");
    } catch {
      feedback("error", "Falha de comunicação.");
    } finally {
      setActionLoading(null);
    }
  }

  async function runBulk(action: "BLOCK" | "UNBLOCK" | "FORCE_LOGOUT") {
    if (selectedIds.length === 0) {
      feedback("error", "Selecione usuários para ação em lote.");
      return;
    }
    setActionLoading(`BULK:${action}`);
    let okCount = 0;
    for (const id of selectedIds) {
      // eslint-disable-next-line no-await-in-loop
      const response = await fetch(`/api/admin/users/${id}/lifecycle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      if (response.ok) okCount += 1;
    }
    if (action === "BLOCK") {
      setUsers((current) =>
        current.map((user) => (selectedIds.includes(user.id) ? { ...user, isBlocked: true, activeSessions: 0 } : user))
      );
    } else if (action === "UNBLOCK") {
      setUsers((current) =>
        current.map((user) => (selectedIds.includes(user.id) ? { ...user, isBlocked: false } : user))
      );
    } else {
      setUsers((current) =>
        current.map((user) => (selectedIds.includes(user.id) ? { ...user, activeSessions: 0 } : user))
      );
    }
    setSelectedIds([]);
    feedback("success", `Ação em lote concluída (${okCount}/${selectedIds.length}).`);
    setActionLoading(null);
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard label="Usuários" value={String(summary.total)} />
        <MetricCard label="Bloqueados" value={String(summary.blocked)} />
        <MetricCard label="Sessão ativa" value={String(summary.active)} />
        <MetricCard label="Admins" value={String(summary.admins)} />
        <MetricCard label="Clientes" value={String(summary.customers)} />
        <MetricCard label="Trial" value={String(summary.withTrial)} />
      </div>

      <div className="rounded-[24px] border border-[#D7DEEA] bg-white p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_repeat(3,max-content)]">
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nome, email, empresa ou CNPJ"
          />
          <Button size="sm" variant="outline" disabled={actionLoading === "BULK:BLOCK"} onClick={() => runBulk("BLOCK")}>
            Bloquear lote
          </Button>
          <Button size="sm" variant="outline" disabled={actionLoading === "BULK:UNBLOCK"} onClick={() => runBulk("UNBLOCK")}>
            Desbloquear lote
          </Button>
          <Button size="sm" variant="outline" disabled={actionLoading === "BULK:FORCE_LOGOUT"} onClick={() => runBulk("FORCE_LOGOUT")}>
            Logout lote
          </Button>
        </div>
        {message ? (
          <div className={messageTone === "success" ? "mt-3 rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700" : "mt-3 rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700"}>
            {message}
          </div>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-[24px] border border-border/70 bg-white/95">
        <Table>
          <TableHeader className="bg-slate-50/90">
            <TableRow className="hover:bg-slate-50/90">
              <TableHead className="w-[44px]">
                <input
                  type="checkbox"
                  checked={currentRows.length > 0 && currentRows.every((user) => selectedIds.includes(user.id))}
                  onChange={(event) =>
                    event.target.checked
                      ? setSelectedIds((current) => [...new Set([...current, ...currentRows.map((user) => user.id)])])
                      : setSelectedIds((current) => current.filter((id) => !currentRows.some((user) => user.id === id)))
                  }
                />
              </TableHead>
              <TableHead>Usuário</TableHead>
              <TableHead>Empresa</TableHead>
              <TableHead>Plano/Papel</TableHead>
              <TableHead>Uso</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {currentRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground">Nenhum usuário encontrado.</TableCell>
              </TableRow>
            ) : (
              currentRows.map((user) => {
                const isCurrentUser = user.id === currentAdminId;
                const rowLoading = actionLoading?.endsWith(`:${user.id}`) || actionLoading === `ACCESS:${user.id}`;

                return (
                  <TableRow key={user.id}>
                    <TableCell>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(user.id)}
                        onChange={(event) =>
                          event.target.checked
                            ? setSelectedIds((current) => [...new Set([...current, user.id])])
                            : setSelectedIds((current) => current.filter((id) => id !== user.id))
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <p className="text-sm font-semibold text-slate-900">{user.name}</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                      <p className="text-xs text-muted-foreground">Criado em {formatDateTime(user.createdAt)}</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm text-slate-900">{user.companyName ?? "-"}</p>
                      <p className="text-xs text-muted-foreground">{formatCompanyIdentifier(user.companyCnpj)}</p>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-2">
                        <select
                          className="h-9 w-full rounded-xl border border-[#CBD5E1] bg-white px-2 text-xs"
                          value={draftPlanById[user.id] ?? "FREE_TRIAL"}
                          onChange={(event) =>
                            setDraftPlanById((current) => ({ ...current, [user.id]: event.target.value as PlanKey }))
                          }
                        >
                          {planOptions.map((plan) => (
                            <option key={plan.key} value={plan.key}>{plan.name}</option>
                          ))}
                        </select>
                        <select
                          className="h-9 w-full rounded-xl border border-[#CBD5E1] bg-white px-2 text-xs"
                          value={draftRoleById[user.id] ?? "CUSTOMER"}
                          onChange={(event) =>
                            setDraftRoleById((current) => ({ ...current, [user.id]: event.target.value as UserRole }))
                          }
                        >
                          <option value="CUSTOMER">Cliente</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                        <Button size="sm" variant="outline" disabled={Boolean(rowLoading)} onClick={() => saveAccess(user.id)}>
                          Salvar
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm text-slate-900">{user.analysesCount} análises</p>
                      <p className="text-xs text-muted-foreground">{user.activeSessions} sessão(ões)</p>
                      <p className="text-xs text-muted-foreground">{user.lastSessionAt ? formatDateTime(user.lastSessionAt) : "Sem login"}</p>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        {user.plan ? <span className={statusClass(user.plan.status)}>{statusLabel(user.plan.status)}</span> : <span className="inline-flex rounded-full border border-slate-300/70 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">Sem assinatura</span>}
                        <p className={user.isBlocked ? "text-xs font-semibold text-rose-600" : "text-xs font-semibold text-emerald-600"}>
                          {user.isBlocked ? "Bloqueado" : "Ativo"}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Button size="sm" variant="outline" disabled={Boolean(rowLoading)} onClick={() => runLifecycle(user.id, user.isBlocked ? "UNBLOCK" : "BLOCK")}>
                          {user.isBlocked ? "Desbloquear" : "Bloquear"}
                        </Button>
                        <Button size="sm" variant="outline" disabled={Boolean(rowLoading)} onClick={() => runLifecycle(user.id, "FORCE_LOGOUT")}>
                          Logout
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={Boolean(rowLoading)}
                          onClick={() => {
                            const password = window.prompt("Nova senha (vazio = gerar automática):");
                            if (password === null) return;
                            runLifecycle(user.id, "RESET_PASSWORD", password.trim() || undefined);
                          }}
                        >
                          Reset
                        </Button>
                        {isCurrentSuperAdmin && !isCurrentUser ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={Boolean(rowLoading)}
                            onClick={() => {
                              if (!window.confirm("Impersonar este usuário agora?")) return;
                              runLifecycle(user.id, "IMPERSONATE");
                            }}
                          >
                            Impersonate
                          </Button>
                        ) : null}
                        {!isCurrentUser ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={Boolean(rowLoading)}
                            onClick={() => {
                              if (!window.confirm("Excluir usuário definitivamente?")) return;
                              runLifecycle(user.id, "DELETE");
                            }}
                          >
                            Excluir
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between rounded-[20px] border border-[#D7DEEA] bg-white px-4 py-3 text-sm">
        <span className="text-muted-foreground">Página {currentPage}/{totalPages} ({filtered.length} resultados)</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Anterior</Button>
          <Button size="sm" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Próxima</Button>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] border border-[#D7DEEA] bg-white px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
    </div>
  );
}
