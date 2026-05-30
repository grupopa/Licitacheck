"use client";

import { useState } from "react";
import { EyeOff, Save, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { InternalContentPayload } from "@/server/admin/internal-content-service";

type SectionKey = "onboarding" | "sidebar";

const SECTION_LABELS: Record<SectionKey, string> = {
  onboarding: "Onboarding interno",
  sidebar: "Menu lateral"
};

export function AdminInternalContentConsole({
  initialContent
}: {
  initialContent: InternalContentPayload;
}) {
  const router = useRouter();
  const [content, setContent] = useState(initialContent);
  const [activeSection, setActiveSection] = useState<SectionKey>("onboarding");
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");

  const updateOnboarding = (
    key: keyof InternalContentPayload["onboarding"],
    value: string | boolean
  ) => {
    setContent((current) => ({
      ...current,
      onboarding: {
        ...current.onboarding,
        [key]: value
      }
    }));
  };

  const updateSidebar = (key: keyof InternalContentPayload["sidebar"], value: string | boolean) => {
    setContent((current) => ({
      ...current,
      sidebar: {
        ...current.sidebar,
        [key]: value
      }
    }));
  };

  const save = async () => {
    setIsSaving(true);
    setMessage(null);

    try {
      const response = await fetch("/api/admin/internal-content", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(content)
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            content?: InternalContentPayload;
          }
        | null;

      if (!response.ok || !payload?.content) {
        setMessageTone("error");
        setMessage(payload?.error ?? "Falha ao salvar conteúdo interno.");
        return;
      }

      setContent(payload.content);
      setMessageTone("success");
      setMessage("Conteúdo interno salvo.");
      router.refresh();
    } catch {
      setMessageTone("error");
      setMessage("Falha de comunicação ao salvar conteúdo interno.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="surface-strong">
      <CardHeader>
        <p className="panel-label">Workspace interno</p>
        <CardTitle className="mt-2">Editor sem código das telas internas</CardTitle>
      </CardHeader>
      <CardContent className="admin-page">
        <div className="grid gap-2 md:grid-cols-2">
          {(["onboarding", "sidebar"] as SectionKey[]).map((section) => {
            const isActive = section === activeSection;

            return (
              <button
                key={section}
                type="button"
                onClick={() => setActiveSection(section)}
                className={
                  isActive
                    ? "rounded-xl border border-[#2563EB] bg-blue-50 dark:bg-blue-950/30 px-4 py-3 text-left"
                    : "rounded-xl border border-[#D7DEEA] bg-white px-4 py-3 text-left transition hover:bg-background"
                }
              >
                <p className="text-sm font-semibold text-card-foreground">{SECTION_LABELS[section]}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {section === "onboarding"
                    ? "Cabeçalho, ativação, checklist e próxima ação."
                    : "Nomes dos módulos e bloco de fluxo no menu."}
                </p>
              </button>
            );
          })}
        </div>

        {activeSection === "onboarding" ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="space-y-4 rounded-2xl border border-[#D7DEEA] bg-white p-4">
              <Field
                label="Etiqueta do topo"
                value={content.onboarding.eyebrow}
                onChange={(value) => updateOnboarding("eyebrow", value)}
              />
              <Field
                label="Título principal"
                value={content.onboarding.title}
                onChange={(value) => updateOnboarding("title", value)}
              />
              <Area
                label="Descrição no plano essencial"
                value={content.onboarding.essentialDescription}
                onChange={(value) => updateOnboarding("essentialDescription", value)}
              />
              <Area
                label="Descrição nos planos avançados"
                value={content.onboarding.advancedDescription}
                onChange={(value) => updateOnboarding("advancedDescription", value)}
              />

              <Toggle
                checked={content.onboarding.showActivation}
                label="Mostrar bloco Ativação"
                onChange={(value) => updateOnboarding("showActivation", value)}
              />
              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  label="Título Ativação essencial"
                  value={content.onboarding.activationEssentialTitle}
                  onChange={(value) => updateOnboarding("activationEssentialTitle", value)}
                />
                <Field
                  label="Título Ativação avançado"
                  value={content.onboarding.activationAdvancedTitle}
                  onChange={(value) => updateOnboarding("activationAdvancedTitle", value)}
                />
              </div>
              <Area
                label="Subtítulo Ativação essencial"
                value={content.onboarding.activationEssentialSubtitle}
                onChange={(value) => updateOnboarding("activationEssentialSubtitle", value)}
              />
              <Area
                label="Subtítulo Ativação avançado"
                value={content.onboarding.activationAdvancedSubtitle}
                onChange={(value) => updateOnboarding("activationAdvancedSubtitle", value)}
              />

              <Toggle
                checked={content.onboarding.showChecklist}
                label="Mostrar checklist"
                onChange={(value) => updateOnboarding("showChecklist", value)}
              />
              <Field
                label="Título do checklist"
                value={content.onboarding.checklistTitle}
                onChange={(value) => updateOnboarding("checklistTitle", value)}
              />
              <Area
                label="Subtítulo checklist essencial"
                value={content.onboarding.checklistEssentialSubtitle}
                onChange={(value) => updateOnboarding("checklistEssentialSubtitle", value)}
              />
              <Area
                label="Subtítulo checklist avançado"
                value={content.onboarding.checklistAdvancedSubtitle}
                onChange={(value) => updateOnboarding("checklistAdvancedSubtitle", value)}
              />

              <Toggle
                checked={content.onboarding.showNextAction}
                label="Mostrar próxima ação"
                onChange={(value) => updateOnboarding("showNextAction", value)}
              />
              <Field
                label="Título da próxima ação"
                value={content.onboarding.nextActionTitle}
                onChange={(value) => updateOnboarding("nextActionTitle", value)}
              />
              <Area
                label="Subtítulo da próxima ação"
                value={content.onboarding.nextActionSubtitle}
                onChange={(value) => updateOnboarding("nextActionSubtitle", value)}
              />
              <Field
                label="Rodapé da próxima ação"
                value={content.onboarding.nextActionFooter}
                onChange={(value) => updateOnboarding("nextActionFooter", value)}
              />
            </div>

            <div className="space-y-4 rounded-2xl border border-[#D7DEEA] bg-[#0B1220] p-4 text-foreground">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400 dark:text-blue-300">
                Preview
              </p>
              <div className="rounded-xl border border-[#24324D] bg-[#101827] p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
                  {content.onboarding.eyebrow}
                </p>
                <h3 className="mt-3 text-2xl font-semibold">{content.onboarding.title}</h3>
                <p className="mt-3 text-sm leading-6 text-[#CBD5E1]">
                  {content.onboarding.advancedDescription}
                </p>
              </div>

              {content.onboarding.showActivation ? (
                <PreviewBlock
                  title={content.onboarding.activationAdvancedTitle}
                  subtitle={content.onboarding.activationAdvancedSubtitle}
                />
              ) : (
                <HiddenBlock label="Ativação ocultada" />
              )}

              {content.onboarding.showChecklist ? (
                <PreviewBlock
                  title={content.onboarding.checklistTitle}
                  subtitle={content.onboarding.checklistAdvancedSubtitle}
                />
              ) : (
                <HiddenBlock label="Checklist ocultado" />
              )}

              {content.onboarding.showNextAction ? (
                <PreviewBlock
                  title={content.onboarding.nextActionTitle}
                  subtitle={content.onboarding.nextActionSubtitle}
                />
              ) : (
                <HiddenBlock label="Próxima ação ocultada" />
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="space-y-4 rounded-2xl border border-[#D7DEEA] bg-white p-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  label="Grupo principal"
                  value={content.sidebar.operationLabel}
                  onChange={(value) => updateSidebar("operationLabel", value)}
                />
                <Field
                  label="Grupo conta"
                  value={content.sidebar.accountLabel}
                  onChange={(value) => updateSidebar("accountLabel", value)}
                />
                <Field label="Início" value={content.sidebar.dashboardLabel} onChange={(value) => updateSidebar("dashboardLabel", value)} />
                <Field label="Radar/Licitações" value={content.sidebar.radarLabel} onChange={(value) => updateSidebar("radarLabel", value)} />
                <Field label="Mapa" value={content.sidebar.mapLabel} onChange={(value) => updateSidebar("mapLabel", value)} />
                <Field label="Monitoramento" value={content.sidebar.monitoringLabel} onChange={(value) => updateSidebar("monitoringLabel", value)} />
                <Field label="Concorrente" value={content.sidebar.competitorLabel} onChange={(value) => updateSidebar("competitorLabel", value)} />
                <Field label="Habilitação" value={content.sidebar.qualificationLabel} onChange={(value) => updateSidebar("qualificationLabel", value)} />
                <Field label="Minhas Licitações" value={content.sidebar.pipelineLabel} onChange={(value) => updateSidebar("pipelineLabel", value)} />
                <Field label="Lances" value={content.sidebar.biddingLabel} onChange={(value) => updateSidebar("biddingLabel", value)} />
                <Field label="Relatórios" value={content.sidebar.reportsLabel} onChange={(value) => updateSidebar("reportsLabel", value)} />
                <Field label="Ferramentas" value={content.sidebar.toolsLabel} onChange={(value) => updateSidebar("toolsLabel", value)} />
                <Field label="Admin" value={content.sidebar.adminLabel} onChange={(value) => updateSidebar("adminLabel", value)} />
                <Field label="Privacidade" value={content.sidebar.privacyLabel} onChange={(value) => updateSidebar("privacyLabel", value)} />
                <Field label="Configurações" value={content.sidebar.settingsLabel} onChange={(value) => updateSidebar("settingsLabel", value)} />
                <Field label="Planos" value={content.sidebar.plansLabel} onChange={(value) => updateSidebar("plansLabel", value)} />
              </div>

              <Toggle
                checked={content.sidebar.showFooter}
                label="Mostrar bloco Fluxo no rodapé do menu"
                onChange={(value) => updateSidebar("showFooter", value)}
              />
              <Field
                label="Título do rodapé"
                value={content.sidebar.footerTitle}
                onChange={(value) => updateSidebar("footerTitle", value)}
              />
              <Area
                label="Texto do rodapé"
                value={content.sidebar.footerText}
                onChange={(value) => updateSidebar("footerText", value)}
              />
            </div>

            <div className="rounded-2xl border border-[#D7DEEA] bg-[#0A1324] p-4 text-[#CBD5E1]">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
                {content.sidebar.operationLabel}
              </p>
              <div className="mt-3 space-y-2">
                {[
                  content.sidebar.dashboardLabel,
                  content.sidebar.radarLabel,
                  content.sidebar.monitoringLabel,
                  content.sidebar.pipelineLabel,
                  content.sidebar.toolsLabel
                ].map((label) => (
                  <div key={label} className="rounded-lg bg-[#14213A] px-3 py-2 text-sm">
                    {label}
                  </div>
                ))}
              </div>

              {content.sidebar.showFooter ? (
                <div className="mt-6 rounded-lg border border-[#2B3A55] bg-[#0F172A] px-3 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
                    {content.sidebar.footerTitle}
                  </p>
                  <p className="mt-2 text-xs leading-6">{content.sidebar.footerText}</p>
                </div>
              ) : (
                <HiddenBlock label="Rodapé do menu ocultado" />
              )}
            </div>
          </div>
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
          <Button onClick={save} disabled={isSaving}>
            <Save className="mr-2 h-4 w-4" />
            {isSaving ? "Salvando..." : "Salvar conteúdo interno"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setContent(initialContent);
              setMessage(null);
            }}
          >
            <Undo2 className="mr-2 h-4 w-4" />
            Desfazer alterações locais
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function Area({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-[92px]"
      />
    </div>
  );
}

function Toggle({
  checked,
  label,
  onChange
}: {
  checked: boolean;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 rounded-xl border border-[#D7DEEA] bg-background px-3 py-2 text-sm font-medium text-muted-foreground">
      <input
        type="checkbox"
        className="h-4 w-4 accent-[#2563EB]"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

function PreviewBlock({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="rounded-xl border border-[#24324D] bg-[#101827] p-4">
      <p className="font-semibold">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[#CBD5E1]">{subtitle}</p>
    </div>
  );
}

function HiddenBlock({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-dashed border-[#475569] px-3 py-3 text-sm text-[#94A3B8]">
      <EyeOff className="h-4 w-4" />
      {label}
    </div>
  );
}
