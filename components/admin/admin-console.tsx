"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PLAN_KEY_LABELS, USER_ROLE_LABELS } from "@/lib/constants";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";

type AdminPlan = {
  id: string;
  key: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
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
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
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
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [isSavingSiteSettings, setIsSavingSiteSettings] = useState(false);
  const [planState, setPlanState] = useState(plans);
  const [userState, setUserState] = useState(
    users.map((user) => ({
      ...user,
      planKey: user.subscription?.planKey ?? "FREE_TRIAL"
    }))
  );
  const [settingsState, setSettingsState] = useState({
    marketingHeroTitle: siteSettings.marketingHeroTitle ?? "",
    marketingHeroSubtitle: siteSettings.marketingHeroSubtitle ?? "",
    pricingFootnote: siteSettings.pricingFootnote ?? "",
    marketingHighlights: (siteSettings.marketingHighlights ?? []).join("\n")
  });

  const metrics = useMemo(() => {
    const activePlans = planState.filter((plan) => plan.isActive).length;
    const aiPlans = planState.filter((plan) => plan.aiEnabled).length;
    const admins = userState.filter((user) => user.role === "ADMIN").length;
    const subscribed = userState.filter((user) => user.subscription).length;

    return { activePlans, aiPlans, admins, subscribed };
  }, [planState, userState]);

  const showMessage = (text: string, tone: "success" | "error") => {
    setMessage(text);
    setMessageTone(tone);
  };

  const savePlan = async (plan: AdminPlan) => {
    setSavingPlanId(plan.id);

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
    } finally {
      setSavingPlanId((current) => (current === plan.id ? null : current));
    }
  };

  const saveSiteSettings = async () => {
    setIsSavingSiteSettings(true);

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
    } finally {
      setIsSavingSiteSettings(false);
    }
  };

  const saveUser = (
    userId: string,
    role: "ADMIN" | "CUSTOMER",
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE"
  ) => {
    setSavingUserId(userId);

    (async () => {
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
      } finally {
        setSavingUserId((current) => (current === userId ? null : current));
      }
    })();
  };

  return (
    <div className="space-y-5">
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

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MiniMetric label="Planos ativos" value={String(metrics.activePlans)} />
        <MiniMetric label="Planos com IA" value={String(metrics.aiPlans)} />
        <MiniMetric label="Admins" value={String(metrics.admins)} />
        <MiniMetric label="Usuários com plano" value={String(metrics.subscribed)} />
      </div>

      <Tabs defaultValue="plans" className="space-y-5">
        <TabsList>
          <TabsTrigger value="plans">Planos</TabsTrigger>
          <TabsTrigger value="site">Conteúdo público</TabsTrigger>
          <TabsTrigger value="users">Usuários</TabsTrigger>
        </TabsList>

        <TabsContent value="plans" className="space-y-5">
          <SectionIntro
            eyebrow="Monetização"
            title="Planos e preços"
            description="Mantenha a política comercial organizada sem concentrar todos os formulários da administração em uma única tela longa."
          />

          <div className="grid gap-5 xl:grid-cols-3">
            {planState.map((plan) => (
              <Card key={plan.id} className="surface-strong">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="panel-label">{plan.key}</p>
                      <CardTitle className="mt-2">{plan.name}</CardTitle>
                      <p className="mt-2 text-sm text-muted-foreground">
                        Valor atual {formatCurrencyBRL(plan.priceMonthlyCents)}
                      </p>
                    </div>
                    <span className="admin-chip">
                      {plan.isActive ? "Ativo" : "Inativo"}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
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
                      className="min-h-[120px]"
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

                  <Button
                    onClick={() => savePlan(plan)}
                    disabled={savingPlanId === plan.id}
                    className="w-full"
                  >
                    {savingPlanId === plan.id ? "Salvando..." : "Salvar plano"}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="site" className="space-y-5">
          <SectionIntro
            eyebrow="Site público"
            title="Conteúdo da landing e preços"
            description="Concentre título, subtítulo, destaques e rodapé comercial em uma área dedicada, com prévia textual ao lado."
          />

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Editor comercial</p>
                <CardTitle className="mt-2">Textos públicos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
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
                    className="min-h-[120px]"
                    value={settingsState.pricingFootnote}
                    onChange={(event) =>
                      setSettingsState((current) => ({
                        ...current,
                        pricingFootnote: event.target.value
                      }))
                    }
                  />
                </Field>

                <Field label="Destaques do produto">
                  <Textarea
                    className="min-h-[240px]"
                    value={settingsState.marketingHighlights}
                    onChange={(event) =>
                      setSettingsState((current) => ({
                        ...current,
                        marketingHighlights: event.target.value
                      }))
                    }
                  />
                </Field>

                <Button onClick={saveSiteSettings} disabled={isSavingSiteSettings}>
                  {isSavingSiteSettings ? "Salvando..." : "Salvar conteúdo comercial"}
                </Button>
              </CardContent>
            </Card>

            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Prévia textual</p>
                <CardTitle className="mt-2">Como o site está sendo comunicado</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="workspace-note">
                  <p className="panel-label">Headline</p>
                  <p className="mt-2 text-base font-semibold text-slate-900">
                    {settingsState.marketingHeroTitle || "Sem título definido"}
                  </p>
                </div>

                <div className="workspace-note">
                  <p className="panel-label">Subtítulo</p>
                  <p className="mt-2">
                    {settingsState.marketingHeroSubtitle || "Sem subtítulo definido"}
                  </p>
                </div>

                <div className="workspace-note">
                  <p className="panel-label">Destaques</p>
                  <ul className="mt-3 space-y-2">
                    {settingsState.marketingHighlights
                      .split("\n")
                      .map((item) => item.trim())
                      .filter(Boolean)
                      .map((item) => (
                        <li
                          key={item}
                          className="rounded-[18px] bg-white px-3 py-2 text-sm leading-6"
                        >
                          {item}
                        </li>
                      ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="users" className="space-y-5">
          <SectionIntro
            eyebrow="Acesso"
            title="Usuários e planos"
            description="Mantenha a base organizada por papel e assinatura, com uma tabela mais limpa e focada em ação."
          />

          <Card className="surface-strong">
            <CardHeader>
              <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="panel-label">Base de acesso</p>
                  <CardTitle className="mt-2">Usuários cadastrados</CardTitle>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="admin-chip">{userState.length} usuários</span>
                  <span className="admin-chip">{metrics.admins} administradores</span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-[28px] border border-border/70 bg-white/90">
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
                                        planKey: event.target.value as
                                          | "FREE_TRIAL"
                                          | "STARTER"
                                          | "PRO"
                                          | "ENTERPRISE"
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
                            disabled={savingUserId === user.id}
                          >
                            {savingUserId === user.id ? "Salvando..." : "Salvar"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SectionIntro({
  eyebrow,
  title,
  description
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <section className="workspace-intro">
      <p className="panel-label">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-semibold md:text-[32px]">{title}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">{description}</p>
    </section>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-stat-card">
      <p className="panel-label">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
    </div>
  );
}

function Field({
  label,
  children
}: {
  label: string;
  children: ReactNode;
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

