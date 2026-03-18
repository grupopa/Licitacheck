"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { PLAN_KEY_LABELS, USER_ROLE_LABELS } from "@/lib/constants";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";

type AdminPlan = {
  id: string;
  key: "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  analysesPerMonth: number;
  aiEnabled: boolean;
  exportEnabled: boolean;
  prioritySupport: boolean;
  teamSeats: number;
  displayOrder: number;
  isActive: boolean;
};

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "CUSTOMER";
  createdAt: string;
  analysesCount: number;
  subscription: {
    id: string;
    planKey: "STARTER" | "PRO" | "ENTERPRISE";
    planName: string;
    status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
    currentPeriodEnd: string;
  } | null;
};

type SiteSettings = {
  marketingHeroTitle?: string;
  marketingHeroSubtitle?: string;
  pricingFootnote?: string;
  marketingHighlights?: string[];
};

export function AdminConsole({
  plans,
  users,
  siteSettings
}: {
  plans: AdminPlan[];
  users: AdminUser[];
  siteSettings: SiteSettings;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [planState, setPlanState] = useState(plans);
  const [userState, setUserState] = useState(
    users.map((user) => ({
      ...user,
      planKey: user.subscription?.planKey ?? "STARTER"
    }))
  );
  const [settingsState, setSettingsState] = useState({
    marketingHeroTitle: siteSettings.marketingHeroTitle ?? "",
    marketingHeroSubtitle: siteSettings.marketingHeroSubtitle ?? "",
    pricingFootnote: siteSettings.pricingFootnote ?? "",
    marketingHighlights: (siteSettings.marketingHighlights ?? []).join("\n")
  });

  const showMessage = (text: string, tone: "success" | "error") => {
    setMessage(text);
    setMessageTone(tone);
  };

  const savePlan = (plan: AdminPlan) => {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/admin/plans/${plan.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            name: plan.name,
            description: plan.description ?? "",
            priceMonthlyCents: plan.priceMonthlyCents,
            analysesPerMonth: plan.analysesPerMonth,
            aiEnabled: plan.aiEnabled,
            exportEnabled: plan.exportEnabled,
            prioritySupport: plan.prioritySupport,
            teamSeats: plan.teamSeats,
            displayOrder: plan.displayOrder,
            isActive: plan.isActive
          })
        });

        const payload = (await response.json().catch(() => null)) as { error?: string } | null;

        if (!response.ok) {
          showMessage(payload?.error ?? "Falha ao salvar o plano.", "error");
          return;
        }

        showMessage(`Plano ${plan.name} atualizado.`, "success");
        router.refresh();
      } catch {
        showMessage("Falha de comunicação ao salvar o plano.", "error");
      }
    });
  };

  const saveSiteSettings = () => {
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/site-settings", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            marketingHeroTitle: settingsState.marketingHeroTitle,
            marketingHeroSubtitle: settingsState.marketingHeroSubtitle,
            pricingFootnote: settingsState.pricingFootnote,
            marketingHighlights: settingsState.marketingHighlights
              .split("\n")
              .map((item) => item.trim())
              .filter(Boolean)
          })
        });

        const payload = (await response.json().catch(() => null)) as { error?: string } | null;

        if (!response.ok) {
          showMessage(payload?.error ?? "Falha ao salvar as informações comerciais.", "error");
          return;
        }

        showMessage("Informações comerciais atualizadas.", "success");
        router.refresh();
      } catch {
        showMessage("Falha de comunicação ao salvar as informações comerciais.", "error");
      }
    });
  };

  const saveUser = (userId: string, role: "ADMIN" | "CUSTOMER", planKey: "STARTER" | "PRO" | "ENTERPRISE") => {
    startTransition(async () => {
      try {
        const response = await fetch(`/api/admin/users/${userId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            role,
            planKey
          })
        });

        const payload = (await response.json().catch(() => null)) as { error?: string } | null;

        if (!response.ok) {
          showMessage(payload?.error ?? "Falha ao atualizar o usuário.", "error");
          return;
        }

        showMessage("Usuário atualizado.", "success");
        router.refresh();
      } catch {
        showMessage("Falha de comunicação ao atualizar o usuário.", "error");
      }
    });
  };

  return (
    <div className="space-y-6">
      {message ? (
        <div
          className={`rounded-[24px] border px-4 py-3 text-sm ${
            messageTone === "success"
              ? "border-success/20 bg-success/5 text-success"
              : "border-destructive/20 bg-destructive/5 text-destructive"
          }`}
        >
          {message}
        </div>
      ) : null}

      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Comercial</p>
          <CardTitle className="mt-2">Planos e preços</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 xl:grid-cols-3">
          {planState.map((plan, index) => (
            <div key={plan.id} className="rounded-[28px] border border-border/80 bg-white/90 p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    {plan.key}
                  </p>
                  <p className="mt-2 text-xl font-semibold text-slate-950">{plan.name}</p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Valor atual: {formatCurrencyBRL(plan.priceMonthlyCents)}
                  </p>
                </div>
                <span className="rounded-full border border-border/80 px-3 py-1 text-xs text-muted-foreground">
                  Ordem {index + 1}
                </span>
              </div>

              <div className="space-y-4">
                <Field label="Nome">
                  <Input
                    value={plan.name}
                    onChange={(event) =>
                      setPlanState((current) =>
                        current.map((item) =>
                          item.id === plan.id ? { ...item, name: event.target.value } : item
                        )
                      )
                    }
                  />
                </Field>
                <Field label="Descrição">
                  <Textarea
                    className="min-h-[110px]"
                    value={plan.description ?? ""}
                    onChange={(event) =>
                      setPlanState((current) =>
                        current.map((item) =>
                          item.id === plan.id
                            ? { ...item, description: event.target.value }
                            : item
                        )
                      )
                    }
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Preço mensal (centavos)">
                    <Input
                      type="number"
                      value={String(plan.priceMonthlyCents)}
                      onChange={(event) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id
                              ? {
                                  ...item,
                                  priceMonthlyCents: Number(event.target.value) || 0
                                }
                              : item
                          )
                        )
                      }
                    />
                  </Field>
                  <Field label="Análises por mês">
                    <Input
                      type="number"
                      value={String(plan.analysesPerMonth)}
                      onChange={(event) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id
                              ? {
                                  ...item,
                                  analysesPerMonth: Number(event.target.value) || 1
                                }
                              : item
                          )
                        )
                      }
                    />
                  </Field>
                  <Field label="Assentos">
                    <Input
                      type="number"
                      value={String(plan.teamSeats)}
                      onChange={(event) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id
                              ? {
                                  ...item,
                                  teamSeats: Number(event.target.value) || 1
                                }
                              : item
                          )
                        )
                      }
                    />
                  </Field>
                  <Field label="Ordem de exibição">
                    <Input
                      type="number"
                      value={String(plan.displayOrder)}
                      onChange={(event) =>
                        setPlanState((current) =>
                          current.map((item) =>
                            item.id === plan.id
                              ? {
                                  ...item,
                                  displayOrder: Number(event.target.value) || 0
                                }
                              : item
                          )
                        )
                      }
                    />
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <ToggleField
                    label="IA habilitada"
                    checked={plan.aiEnabled}
                    onChange={(checked) =>
                      setPlanState((current) =>
                        current.map((item) =>
                          item.id === plan.id ? { ...item, aiEnabled: checked } : item
                        )
                      )
                    }
                  />
                  <ToggleField
                    label="Exportação"
                    checked={plan.exportEnabled}
                    onChange={(checked) =>
                      setPlanState((current) =>
                        current.map((item) =>
                          item.id === plan.id ? { ...item, exportEnabled: checked } : item
                        )
                      )
                    }
                  />
                  <ToggleField
                    label="Suporte prioritário"
                    checked={plan.prioritySupport}
                    onChange={(checked) =>
                      setPlanState((current) =>
                        current.map((item) =>
                          item.id === plan.id
                            ? { ...item, prioritySupport: checked }
                            : item
                        )
                      )
                    }
                  />
                  <ToggleField
                    label="Plano ativo"
                    checked={plan.isActive}
                    onChange={(checked) =>
                      setPlanState((current) =>
                        current.map((item) =>
                          item.id === plan.id ? { ...item, isActive: checked } : item
                        )
                      )
                    }
                  />
                </div>

                <Button onClick={() => savePlan(plan)} disabled={isPending} className="w-full">
                  {isPending ? "Salvando..." : "Salvar plano"}
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Marketing</p>
          <CardTitle className="mt-2">Conteúdo comercial do site</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <Field label="Título principal">
              <Input
                value={settingsState.marketingHeroTitle}
                onChange={(event) =>
                  setSettingsState((current) => ({
                    ...current,
                    marketingHeroTitle: event.target.value
                  }))
                }
              />
            </Field>
            <Field label="Subtítulo">
              <Textarea
                value={settingsState.marketingHeroSubtitle}
                onChange={(event) =>
                  setSettingsState((current) => ({
                    ...current,
                    marketingHeroSubtitle: event.target.value
                  }))
                }
              />
            </Field>
            <Field label="Rodapé de preços">
              <Textarea
                className="min-h-[110px]"
                value={settingsState.pricingFootnote}
                onChange={(event) =>
                  setSettingsState((current) => ({
                    ...current,
                    pricingFootnote: event.target.value
                  }))
                }
              />
            </Field>
          </div>

          <div className="space-y-4">
            <Field label="Destaques do produto">
              <Textarea
                className="min-h-[260px]"
                value={settingsState.marketingHighlights}
                onChange={(event) =>
                  setSettingsState((current) => ({
                    ...current,
                    marketingHighlights: event.target.value
                  }))
                }
              />
            </Field>
            <p className="text-sm leading-6 text-muted-foreground">
              Use uma linha por destaque. Esses itens alimentam a landing page e a
              seção pública de preços.
            </p>
            <Button onClick={saveSiteSettings} disabled={isPending}>
              {isPending ? "Salvando..." : "Salvar conteúdo comercial"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Acesso</p>
          <CardTitle className="mt-2">Usuários e planos</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-[28px] border border-border/80 bg-white/90">
            <Table>
              <TableHeader className="bg-slate-50/90">
                <TableRow className="hover:bg-slate-50/90">
                  <TableHead>Usuário</TableHead>
                  <TableHead>Papel</TableHead>
                  <TableHead>Plano</TableHead>
                  <TableHead>Análises</TableHead>
                  <TableHead>Período atual</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {userState.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-900">{user.name}</p>
                        <p className="text-xs text-muted-foreground">{user.email}</p>
                        <p className="text-xs text-muted-foreground">
                          Criado em {formatDateTime(user.createdAt)}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="min-w-[180px]">
                      <select
                        className="flex h-11 w-full rounded-[18px] border border-input/90 bg-white/90 px-3 text-sm outline-none focus-visible:border-primary/40"
                        value={user.role}
                        onChange={(event) =>
                          setUserState((current) =>
                            current.map((item) =>
                              item.id === user.id
                                ? {
                                    ...item,
                                    role: event.target.value as "ADMIN" | "CUSTOMER"
                                  }
                                : item
                            )
                          )
                        }
                      >
                        {Object.entries(USER_ROLE_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell className="min-w-[180px]">
                      <select
                        className="flex h-11 w-full rounded-[18px] border border-input/90 bg-white/90 px-3 text-sm outline-none focus-visible:border-primary/40"
                        value={user.planKey}
                        onChange={(event) =>
                          setUserState((current) =>
                            current.map((item) =>
                              item.id === user.id
                                ? {
                                    ...item,
                                    planKey: event.target.value as "STARTER" | "PRO" | "ENTERPRISE"
                                  }
                                : item
                            )
                          )
                        }
                      >
                        {Object.entries(PLAN_KEY_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell className="font-medium text-slate-700">
                      {user.analysesCount}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {user.subscription
                        ? `${user.subscription.status} até ${formatDateTime(
                            user.subscription.currentPeriodEnd
                          )}`
                        : "Sem assinatura ativa"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        onClick={() => saveUser(user.id, user.role, user.planKey)}
                        disabled={isPending}
                      >
                        Salvar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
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

function ToggleField({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between rounded-[18px] border border-border/80 bg-secondary/35 px-3 py-3 text-sm text-slate-700">
      <span>{label}</span>
      <input
        type="checkbox"
        className="h-4 w-4 accent-slate-900"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
