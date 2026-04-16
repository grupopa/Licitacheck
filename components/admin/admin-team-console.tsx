"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import {
  ADMIN_PERMISSION_DESCRIPTIONS,
  ADMIN_PERMISSION_LABELS,
  ADMIN_PERMISSION_VALUES,
  type AdminPermissionKey
} from "@/lib/admin-permissions";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";

type AdminTeamUser = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  lastSessionAt: string | null;
  analysesCount: number;
  permissions: AdminPermissionKey[];
};

const ALL_PERMISSIONS = [...ADMIN_PERMISSION_VALUES];

function defaultPermissionMap(users: AdminTeamUser[]) {
  const map: Record<string, AdminPermissionKey[]> = {};

  for (const user of users) {
    map[user.id] = user.permissions?.length > 0 ? [...user.permissions] : [...ALL_PERMISSIONS];
  }

  return map;
}

export function AdminTeamConsole({ initialUsers }: { initialUsers: AdminTeamUser[] }) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newUserPermissions, setNewUserPermissions] = useState<AdminPermissionKey[]>([
    ...ALL_PERMISSIONS
  ]);
  const [permissionsByUserId, setPermissionsByUserId] = useState<Record<string, AdminPermissionKey[]>>(
    defaultPermissionMap(initialUsers)
  );
  const [savingPermissionsByUserId, setSavingPermissionsByUserId] = useState<Record<string, boolean>>(
    {}
  );
  const [isCreating, setIsCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");

  const sortedUsers = useMemo(
    () => [...users].sort((left, right) => left.name.localeCompare(right.name, "pt-BR")),
    [users]
  );

  const togglePermission = (
    current: AdminPermissionKey[],
    permission: AdminPermissionKey
  ) => {
    if (current.includes(permission)) {
      return current.filter((item) => item !== permission);
    }

    return [...current, permission];
  };

  const createAdminUser = async () => {
    setIsCreating(true);
    setMessage(null);

    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name,
          email,
          password,
          permissions: newUserPermissions
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            user?: {
              id: string;
              name: string;
              email: string;
              permissions?: AdminPermissionKey[];
            };
          }
        | null;

      if (!response.ok) {
        setMessageTone("error");
        setMessage(payload?.error ?? "Falha ao criar usuário administrativo.");
        return;
      }

      const createdPermissions =
        payload?.user?.permissions && payload.user.permissions.length > 0
          ? payload.user.permissions
          : [...newUserPermissions];

      const createdUser: AdminTeamUser = {
        id: payload?.user?.id ?? crypto.randomUUID(),
        name: payload?.user?.name ?? name.trim(),
        email: payload?.user?.email ?? email.trim(),
        createdAt: new Date().toISOString(),
        lastSessionAt: null,
        analysesCount: 0,
        permissions: createdPermissions
      };

      setUsers((current) => [createdUser, ...current]);
      setPermissionsByUserId((current) => ({
        ...current,
        [createdUser.id]: [...createdPermissions]
      }));
      setName("");
      setEmail("");
      setPassword("");
      setNewUserPermissions([...ALL_PERMISSIONS]);
      setMessageTone("success");
      setMessage("Usuário administrativo criado com sucesso.");
      router.refresh();
    } catch {
      setMessageTone("error");
      setMessage("Falha de comunicação ao criar usuário administrativo.");
    } finally {
      setIsCreating(false);
    }
  };

  const saveUserPermissions = async (userId: string) => {
    const selectedPermissions = permissionsByUserId[userId] ?? [];

    if (selectedPermissions.length === 0) {
      setMessageTone("error");
      setMessage("Selecione pelo menos uma permissão para o usuário.");
      return;
    }

    setSavingPermissionsByUserId((current) => ({
      ...current,
      [userId]: true
    }));
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/users/${userId}/permissions`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          permissions: selectedPermissions
        })
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            permissions?: AdminPermissionKey[];
          }
        | null;

      if (!response.ok) {
        setMessageTone("error");
        setMessage(payload?.error ?? "Falha ao atualizar permissões do usuário.");
        return;
      }

      const normalizedPermissions =
        payload?.permissions && payload.permissions.length > 0
          ? payload.permissions
          : selectedPermissions;

      setUsers((current) =>
        current.map((user) =>
          user.id === userId
            ? {
                ...user,
                permissions: normalizedPermissions
              }
            : user
        )
      );
      setPermissionsByUserId((current) => ({
        ...current,
        [userId]: [...normalizedPermissions]
      }));
      setMessageTone("success");
      setMessage("Permissões administrativas atualizadas.");
      router.refresh();
    } catch {
      setMessageTone("error");
      setMessage("Falha de comunicação ao atualizar permissões.");
    } finally {
      setSavingPermissionsByUserId((current) => ({
        ...current,
        [userId]: false
      }));
    }
  };

  return (
    <div className="space-y-5">
      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Equipe</p>
          <CardTitle className="mt-2">Novo usuário administrativo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Nome">
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nome do administrador"
              />
            </Field>
            <Field label="E-mail">
              <Input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                placeholder="admin@empresa.com.br"
              />
            </Field>
            <Field label="Senha inicial">
              <Input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                placeholder="Mínimo de 12 caracteres"
              />
            </Field>
          </div>

          <div className="rounded-2xl border border-[#D7DEEA] bg-white p-4">
            <p className="text-sm font-semibold text-slate-900">Permissões iniciais</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Defina exatamente o que este usuário poderá acessar no admin.
            </p>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {ALL_PERMISSIONS.map((permission) => (
                <label
                  key={`new-user-${permission}`}
                  className="flex items-start gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-slate-700"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-slate-900"
                    checked={newUserPermissions.includes(permission)}
                    onChange={() =>
                      setNewUserPermissions((current) => togglePermission(current, permission))
                    }
                  />
                  <span>
                    <strong className="text-slate-900">{ADMIN_PERMISSION_LABELS[permission]}</strong>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {ADMIN_PERMISSION_DESCRIPTIONS[permission]}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>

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

          <Button
            onClick={createAdminUser}
            disabled={
              isCreating ||
              !name.trim() ||
              !email.trim() ||
              !password.trim() ||
              newUserPermissions.length === 0
            }
          >
            {isCreating ? "Criando..." : "Criar usuário admin"}
          </Button>
        </CardContent>
      </Card>

      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Controle de acesso</p>
          <CardTitle className="mt-2">Usuários do portal admin</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-[24px] border border-border/70 bg-white/90">
            <Table>
              <TableHeader className="bg-slate-50/90">
                <TableRow className="hover:bg-slate-50/90">
                  <TableHead>Nome</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Criado em</TableHead>
                  <TableHead>Última sessão</TableHead>
                  <TableHead>Permissões</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedUsers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground">
                      Nenhum usuário administrativo cadastrado.
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="text-sm font-medium text-slate-900">
                        {user.name}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{user.email}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(user.createdAt)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {user.lastSessionAt ? formatDateTime(user.lastSessionAt) : "Nunca"}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {user.permissions.map((permission) => (
                            <span
                              key={`${user.id}-${permission}`}
                              className="inline-flex rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] text-slate-700"
                            >
                              {ADMIN_PERMISSION_LABELS[permission]}
                            </span>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Delegação</p>
          <CardTitle className="mt-2">Permissões por usuário</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {sortedUsers.map((user) => {
            const selectedPermissions = permissionsByUserId[user.id] ?? [];
            const isSavingPermissions = savingPermissionsByUserId[user.id] === true;

            return (
              <div key={`permissions-${user.id}`} className="rounded-2xl border border-[#D7DEEA] bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{user.name}</p>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => saveUserPermissions(user.id)}
                    disabled={isSavingPermissions || selectedPermissions.length === 0}
                  >
                    {isSavingPermissions ? "Salvando..." : "Salvar permissões"}
                  </Button>
                </div>

                <div className="mt-3 grid gap-2 md:grid-cols-2">
                  {ALL_PERMISSIONS.map((permission) => (
                    <label
                      key={`${user.id}-${permission}-editor`}
                      className="flex items-start gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-slate-700"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 accent-slate-900"
                        checked={selectedPermissions.includes(permission)}
                        onChange={() =>
                          setPermissionsByUserId((current) => ({
                            ...current,
                            [user.id]: togglePermission(current[user.id] ?? [], permission)
                          }))
                        }
                      />
                      <span>
                        <strong className="text-slate-900">{ADMIN_PERMISSION_LABELS[permission]}</strong>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {ADMIN_PERMISSION_DESCRIPTIONS[permission]}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
