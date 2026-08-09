"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import type { RuntimeAiProvider } from "@/server/services/ai/ai-provider-config";

type PersistedSettingRow = {
  id: string;
  key: string;
  value: unknown;
  updatedAt: string;
};

type SiteSettingsForm = {
  marketingHeroTitle: string;
  marketingHeroSubtitle: string;
  pricingFootnote: string;
  marketingHighlights: string[];
  aiProvider: RuntimeAiProvider;
};

function stringifySetting(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function fromMultiline(raw: string) {
  return raw
    .split(/\n|,/g)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function AdminSiteSettingsManager({
  initialSettings,
  settingsRows
}: {
  initialSettings: SiteSettingsForm;
  settingsRows: PersistedSettingRow[];
}) {
  const [form, setForm] = useState<SiteSettingsForm>(initialSettings);
  const [highlightsText, setHighlightsText] = useState(initialSettings.marketingHighlights.join("\n"));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [filter, setFilter] = useState("");

  const filteredRows = useMemo(() => {
    const normalized = filter.trim().toLowerCase();
    if (!normalized) {
      return settingsRows;
    }

    return settingsRows.filter((row) => row.key.toLowerCase().includes(normalized));
  }, [filter, settingsRows]);

  function setFeedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveSettings() {
    setSaving(true);
    setMessage(null);
    try {
      const payload = {
        ...form,
        marketingHighlights: fromMultiline(highlightsText)
      };

      const response = await fetch("/api/admin/site-settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setFeedback("error", body?.error ?? "Falha ao salvar configurações.");
        return;
      }

      setForm((current) => ({
        ...current,
        marketingHighlights: payload.marketingHighlights
      }));
      setFeedback("success", "Configurações atualizadas com sucesso.");
    } catch {
      setFeedback("error", "Falha de comunicação ao salvar configurações.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-panel">
        <p className="panel-label">Parâmetros editáveis</p>
        <h2 className="mt-2 text-xl font-semibold text-foreground">Configuração comercial e IA</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Atualize copy da landing, destaque comercial e provedor padrão sem editar código.
        </p>

        <div className="mt-4 grid gap-3">
          <Field label="Título principal (Hero)">
            <Input
              value={form.marketingHeroTitle}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  marketingHeroTitle: event.target.value
                }))
              }
            />
          </Field>

          <TextAreaField
            label="Subtítulo principal"
            value={form.marketingHeroSubtitle}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                marketingHeroSubtitle: value
              }))
            }
          />

          <TextAreaField
            label="Rodapé de pricing"
            value={form.pricingFootnote}
            onChange={(value) =>
              setForm((current) => ({
                ...current,
                pricingFootnote: value
              }))
            }
          />

          <TextAreaField
            label="Highlights (1 por linha)"
            value={highlightsText}
            onChange={setHighlightsText}
          />

          <Field label="Provedor IA padrão">
            <select
              className="h-10 rounded-xl border border-input/90 bg-background px-3 text-sm"
              value={form.aiProvider}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  aiProvider: event.target.value as RuntimeAiProvider
                }))
              }
            >
              <option value="openai">OpenRouter/OpenAI-compatible</option>
              <option value="deepseek">DeepSeek</option>
              <option value="groq">Groq</option>
              <option value="gemini">Gemini</option>
              <option value="ollama">Ollama</option>
            </select>
          </Field>
        </div>

        <Button className="mt-4" disabled={saving} onClick={saveSettings}>
          {saving ? "Salvando..." : "Salvar configurações"}
        </Button>

        {message ? (
          <div
            className={
              messageTone === "success"
                ? "mt-3 rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
                : "mt-3 rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            }
          >
            {message}
          </div>
        ) : null}
      </div>

      <div className="admin-panel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{settingsRows.length} parâmetros persistidos.</p>
          <Input
            className="w-full max-w-sm"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filtrar por chave"
          />
        </div>

        <div className="mt-3 max-h-[520px] overflow-auto rounded-xl border border-border">
          <table className="w-full border-collapse">
            <thead className="bg-muted/90">
              <tr className="text-left text-xs uppercase tracking-[0.14em] text-muted-foreground">
                <th className="px-4 py-3">Chave</th>
                <th className="px-4 py-3">Valor</th>
                <th className="px-4 py-3">Atualizado</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-sm text-muted-foreground">
                    Nenhum parâmetro encontrado.
                  </td>
                </tr>
              ) : (
                filteredRows.map((setting) => (
                  <tr key={setting.id} className="border-t border-border">
                    <td className="px-4 py-3 text-sm font-semibold text-card-foreground">{setting.key}</td>
                    <td className="max-w-[620px] truncate px-4 py-3 text-sm text-muted-foreground">
                      {stringifySetting(setting.value)}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {formatDateTime(setting.updatedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="space-y-1">
      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function TextAreaField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
}) {
  return (
    <label className="space-y-1">
      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      <textarea
        className="min-h-[96px] w-full rounded-xl border border-input/90 bg-background/90 px-3 py-2 text-sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
