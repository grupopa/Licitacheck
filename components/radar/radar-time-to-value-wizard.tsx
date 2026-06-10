"use client";

import type { Route } from "next";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Loader2, Sparkles } from "lucide-react";

import type { BrazilState } from "@/lib/brazil-geo";
import { formatCnpj, isValidCnpj, normalizeCnpj } from "@/lib/cnpj";
import { formatCurrencyBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type WizardPreferences = {
  keywords: string;
  ufs: string[];
  modalities: string[];
  city: string;
  daysBack: number;
};

type WizardBusinessProfile = {
  cnpj: string;
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
  locationCity?: string | null;
  locationUf?: string | null;
  warning?: string | null;
} | null;

type OpportunityPreviewItem = {
  numeroControlePncp: string;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  openingAt: string | null;
  estimatedValue: number | null;
  objectSummary?: string | null;
  modality?: string | null;
  profileFitScore?: number | null;
  profileFitTier?: "HIGH" | "MEDIUM" | "LOW" | null;
  profileFitReasons?: string[] | null;
  decisionReasons?: string[] | null;
  aiRelevanceJustification?: string | null;
  distanceFromReferenceKm?: number | null;
  decisionConfidence?: number | null;
  decisionAction?: "PRIORIZAR" | "ANALISAR" | "MONITORAR" | null;
};

type RadarMagicResponse = {
  ok?: boolean;
  error?: string;
  preferences?: Partial<WizardPreferences>;
  businessProfile?: WizardBusinessProfile;
};

type RadarPreferencesSaveResponse = {
  error?: string;
  preferences?: Partial<WizardPreferences>;
};

type RadarPreferencesHydrationResponse = {
  preferences?: Partial<WizardPreferences>;
  businessProfile?: WizardBusinessProfile;
};

type RadarOpportunitiesResponse = {
  error?: string;
  items?: OpportunityPreviewItem[];
  total?: number;
};

type AlertCreateResponse = {
  error?: string;
  alert?: {
    id: string;
  };
};

const defaultModalities = ["Pregao Eletronico", "Dispensa", "Concorrencia"];
const suggestedModalities = [
  "Pregao Eletronico",
  "Dispensa",
  "Concorrencia",
  "Credenciamento",
  "Inexigibilidade"
];
const RADAR_KEYWORDS_MAX_LENGTH = 600;

function normalizePreferences(input: Partial<WizardPreferences> | null | undefined): WizardPreferences {
  return {
    keywords: String(input?.keywords ?? "").trim().slice(0, RADAR_KEYWORDS_MAX_LENGTH),
    ufs: Array.isArray(input?.ufs)
      ? input.ufs.map((value) => value.trim().toUpperCase()).filter(Boolean).slice(0, 27)
      : [],
    modalities: Array.isArray(input?.modalities)
      ? input.modalities.map((value) => value.trim()).filter(Boolean).slice(0, 20)
      : defaultModalities,
    city: String(input?.city ?? "").trim().slice(0, 120),
    daysBack: Math.min(365, Math.max(1, Number(input?.daysBack ?? 7) || 7))
  };
}

function formatOpeningDate(value: string | null | undefined) {
  if (!value) {
    return "Abertura não informada";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Abertura não informada";
  }

  return date.toLocaleDateString("pt-BR");
}

function formatDistanceKm(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "Distância não informada";
  }

  return `${Math.round(value)} km`;
}

function decisionLabel(action: OpportunityPreviewItem["decisionAction"]) {
  if (action === "PRIORIZAR") {
    return "Alta prioridade";
  }

  if (action === "ANALISAR") {
    return "Avaliar restrições";
  }

  if (action === "MONITORAR") {
    return "Monitorar";
  }

  return "Sem recomendação";
}

function decisionTone(action: OpportunityPreviewItem["decisionAction"]) {
  if (action === "PRIORIZAR") {
    return "border-emerald-300 bg-emerald-50 text-emerald-700";
  }

  if (action === "ANALISAR") {
    return "border-amber-300 bg-amber-50 text-amber-700";
  }

  if (action === "MONITORAR") {
    return "border-blue-300 bg-blue-50 text-blue-700";
  }

  return "border-slate-300 bg-slate-50 text-muted-foreground";
}

function fitTierLabel(tier: OpportunityPreviewItem["profileFitTier"], score: number | null | undefined) {
  if (tier === "HIGH") {
    return "Aderência alta";
  }

  if (tier === "MEDIUM") {
    return "Aderência média";
  }

  if (tier === "LOW") {
    return "Aderência baixa";
  }

  if (typeof score === "number" && Number.isFinite(score)) {
    return `${Math.round(score)}% de aderência`;
  }

  return "Aderência em análise";
}

function buildOpportunityReasons(item: OpportunityPreviewItem) {
  const directReasons = [
    ...(item.decisionReasons ?? []),
    ...(item.profileFitReasons ?? [])
  ]
    .map((reason) => reason.trim())
    .filter(Boolean);
  const uniqueReasons = Array.from(new Set(directReasons)).slice(0, 3);

  if (uniqueReasons.length > 0) {
    return uniqueReasons;
  }

  const fallbackReasons: string[] = [];
  if (item.decisionAction === "PRIORIZAR") {
    fallbackReasons.push("A oportunidade entrou no grupo prioritário pelo cruzamento de perfil e prazo.");
  } else if (item.decisionAction === "ANALISAR") {
    fallbackReasons.push("Há sinais positivos, mas vale revisar exigências antes de avançar.");
  } else if (item.decisionAction === "MONITORAR") {
    fallbackReasons.push("Pode ser útil acompanhar, mas ainda não virou prioridade operacional.");
  }

  if (item.modality) {
    fallbackReasons.push(`Modalidade ${item.modality} compatível com os filtros salvos.`);
  }

  if (typeof item.distanceFromReferenceKm === "number" && Number.isFinite(item.distanceFromReferenceKm)) {
    fallbackReasons.push(`Distância operacional estimada em ${formatDistanceKm(item.distanceFromReferenceKm)}.`);
  }

  return fallbackReasons.slice(0, 3);
}

export function RadarTimeToValueWizard({
  states,
  initialBusinessProfile,
  initialPreferences
}: {
  states: BrazilState[];
  initialBusinessProfile: WizardBusinessProfile;
  initialPreferences: Partial<WizardPreferences> | null;
}) {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(initialBusinessProfile?.cnpj ? 1 : 0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [magicCnpj, setMagicCnpj] = useState(
    initialBusinessProfile?.cnpj ? formatCnpj(initialBusinessProfile.cnpj) : ""
  );
  const [businessProfile, setBusinessProfile] = useState<WizardBusinessProfile>(initialBusinessProfile);
  const [preferences, setPreferences] = useState<WizardPreferences>(
    normalizePreferences(initialPreferences)
  );
  const [radiusKm, setRadiusKm] = useState(600);
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewWithinRadius, setPreviewWithinRadius] = useState(0);
  const [previewItems, setPreviewItems] = useState<OpportunityPreviewItem[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCreatingAlert, setIsCreatingAlert] = useState(false);
  const [alertCreated, setAlertCreated] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function hydrateSavedPreferences() {
      try {
        const response = await fetch("/api/radar/preferences", {
          method: "GET",
          cache: "no-store"
        });
        const payload = (await response.json().catch(() => null)) as
          | RadarPreferencesHydrationResponse
          | null;

        if (!response.ok || cancelled) {
          return;
        }

        const normalized = normalizePreferences(payload?.preferences);
        setPreferences(normalized);
        setBusinessProfile(payload?.businessProfile ?? initialBusinessProfile);

        if (payload?.businessProfile?.cnpj) {
          setMagicCnpj(formatCnpj(payload.businessProfile.cnpj));
          setStepIndex((current) => (current < 1 ? 1 : current));
        }
      } catch {
        // Keep server-provided initial values when client hydration fails.
      }
    }

    void hydrateSavedPreferences();

    return () => {
      cancelled = true;
    };
  }, [initialBusinessProfile]);

  const steps = useMemo(
    () => [
      "CNPJ e CNAE",
      "Palavras-chave",
      "Região e raio",
      "Licitações iniciais"
    ],
    []
  );

  const progressPercent = Math.round(((stepIndex + 1) / steps.length) * 100);

  function toggleUf(uf: string) {
    setPreferences((current) => {
      const exists = current.ufs.includes(uf);
      return {
        ...current,
        ufs: exists ? current.ufs.filter((value) => value !== uf) : [...current.ufs, uf]
      };
    });
  }

  function toggleModality(modality: string) {
    setPreferences((current) => {
      const exists = current.modalities.includes(modality);
      return {
        ...current,
        modalities: exists
          ? current.modalities.filter((value) => value !== modality)
          : [...current.modalities, modality]
      };
    });
  }

  async function handleGenerateFromCnpj() {
    const normalized = normalizeCnpj(magicCnpj);
    if (normalized.length !== 14 || !isValidCnpj(normalized)) {
      setError("Informe um CNPJ válido com 14 dígitos para continuar.");
      return;
    }

    setIsGenerating(true);
    setError(null);
    setFeedback(null);

    try {
      const requestPreferences = normalizePreferences(preferences);
      const response = await fetch("/api/radar/preferences/magic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          cnpj: normalized,
          apply: true,
          daysBack: requestPreferences.daysBack
        })
      });
      const payload = (await response.json().catch(() => null)) as RadarMagicResponse | null;

      if (!response.ok) {
        setError(payload?.error ?? "Falha ao gerar configuração automática por CNPJ.");
        return;
      }

      const normalizedPrefs = normalizePreferences(payload?.preferences);
      setPreferences(normalizedPrefs);
      setBusinessProfile(payload?.businessProfile ?? null);
      setMagicCnpj(formatCnpj(payload?.businessProfile?.cnpj ?? normalized));
      setStepIndex(1);
      setFeedback("CNPJ validado e preferências iniciais geradas com base no CNAE.");
    } catch {
      setError("Falha de comunicação ao validar CNPJ.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSaveAndSearch() {
    setIsSearching(true);
    setError(null);
    setFeedback(null);

    try {
      const requestPreferences = normalizePreferences(preferences);
      const saveResponse = await fetch("/api/radar/preferences", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          keywords: requestPreferences.keywords,
          ufs: requestPreferences.ufs,
          modalities: requestPreferences.modalities,
          city: requestPreferences.city,
          daysBack: requestPreferences.daysBack
        })
      });
      const savePayload = (await saveResponse.json().catch(() => null)) as
        | RadarPreferencesSaveResponse
        | null;

      if (!saveResponse.ok) {
        setError(savePayload?.error ?? "Falha ao salvar preferências do onboarding.");
        return;
      }

      const savedPreferences = normalizePreferences(savePayload?.preferences ?? requestPreferences);
      setPreferences(savedPreferences);

      const queryParams = new URLSearchParams();
      queryParams.set("somenteAbertas", "1");
      queryParams.set("daysBack", String(savedPreferences.daysBack));
      queryParams.set("page", "1");
      queryParams.set("pageSize", "30");
      if (savedPreferences.keywords.trim()) {
        queryParams.set("query", savedPreferences.keywords.trim());
      }

      if (savedPreferences.city.trim()) {
        queryParams.set("city", savedPreferences.city.trim());
      }
      for (const uf of savedPreferences.ufs) {
        queryParams.append("uf", uf);
      }
      for (const modality of savedPreferences.modalities) {
        queryParams.append("modality", modality);
      }

      const opportunitiesResponse = await fetch(`/api/radar/opportunities?${queryParams.toString()}`, {
        method: "GET",
        cache: "no-store"
      });
      const opportunitiesPayload =
        (await opportunitiesResponse.json().catch(() => null)) as RadarOpportunitiesResponse | null;

      if (!opportunitiesResponse.ok) {
        setError(opportunitiesPayload?.error ?? "Falha ao buscar licitações para seu perfil.");
        return;
      }

      const allItems = opportunitiesPayload?.items ?? [];
      const radiusFiltered = allItems.filter((item) => {
        if (typeof item.distanceFromReferenceKm !== "number" || !Number.isFinite(item.distanceFromReferenceKm)) {
          return true;
        }
        return item.distanceFromReferenceKm <= radiusKm;
      });
      const prioritized = [...radiusFiltered].sort((left, right) => {
        const leftPriority = left.decisionAction === "PRIORIZAR" ? 2 : left.decisionAction === "ANALISAR" ? 1 : 0;
        const rightPriority = right.decisionAction === "PRIORIZAR" ? 2 : right.decisionAction === "ANALISAR" ? 1 : 0;
        if (rightPriority !== leftPriority) {
          return rightPriority - leftPriority;
        }

        const leftConfidence =
          typeof left.decisionConfidence === "number" && Number.isFinite(left.decisionConfidence)
            ? left.decisionConfidence
            : 0;
        const rightConfidence =
          typeof right.decisionConfidence === "number" && Number.isFinite(right.decisionConfidence)
            ? right.decisionConfidence
            : 0;
        return rightConfidence - leftConfidence;
      });

      setPreviewTotal(typeof opportunitiesPayload?.total === "number" ? opportunitiesPayload.total : allItems.length);
      setPreviewWithinRadius(radiusFiltered.length);
      setPreviewItems(prioritized.slice(0, 3));
      setStepIndex(3);
      setFeedback("Primeiro valor entregue: perfil salvo, Radar personalizado e oportunidades iniciais priorizadas.");
      router.refresh();
    } catch {
      setError("Falha de comunicação ao salvar onboarding e buscar licitações.");
    } finally {
      setIsSearching(false);
    }
  }

  async function handleCreateRecurringAlert() {
    const requestPreferences = normalizePreferences(preferences);
    if (!requestPreferences.keywords.trim() && requestPreferences.ufs.length === 0 && !requestPreferences.city.trim()) {
      setError("Defina pelo menos palavras-chave, UF ou cidade antes de ativar o alerta.");
      return;
    }

    setIsCreatingAlert(true);
    setError(null);
    setFeedback(null);

    try {
      const response = await fetch("/api/alerts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: "Radar inicial personalizado",
          filters: {
            q: requestPreferences.keywords.trim() || undefined,
            ufs: requestPreferences.ufs,
            city: requestPreferences.city.trim() || undefined,
            modalities: requestPreferences.modalities,
            daysBack: String(requestPreferences.daysBack),
            filterMode: "perfil"
          },
          frequency: "WEEKLY",
          channel: "EMAIL"
        })
      });
      const payload = (await response.json().catch(() => null)) as AlertCreateResponse | null;

      if (!response.ok) {
        setError(payload?.error ?? "Falha ao criar alerta recorrente.");
        return;
      }

      setAlertCreated(true);
      setFeedback("Alerta semanal ativado. O Radar vai reaproveitar estes filtros para novas oportunidades.");
    } catch {
      setError("Falha de comunicação ao criar alerta recorrente.");
    } finally {
      setIsCreatingAlert(false);
    }
  }

  return (
    <Card className="surface-strong">
      <CardHeader>
        <p className="panel-label">Onboarding 5 minutos</p>
        <CardTitle className="mt-2">Time-to-value imediato</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-xl border border-[#D7DEEA] bg-background px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Progresso</p>
            <p className="text-sm font-semibold text-blue-600 dark:text-blue-400">{progressPercent}%</p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#22C55E] via-[#2563EB] to-[#0EA5E9] transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="mt-3 grid gap-1 sm:grid-cols-2">
            {steps.map((step, index) => (
              <p
                key={step}
                className={cn(
                  "text-xs",
                  index < stepIndex
                    ? "font-semibold text-emerald-700"
                    : index === stepIndex
                      ? "font-semibold text-blue-600 dark:text-blue-400"
                      : "text-muted-foreground"
                )}
              >
                {index + 1}. {step}
              </p>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <div className="space-y-2">
              <Label htmlFor="wizard-cnpj">CNPJ</Label>
              <Input
                id="wizard-cnpj"
                placeholder="00.000.000/0000-00"
                value={magicCnpj}
                onChange={(event) => setMagicCnpj(event.target.value)}
                disabled={isGenerating || isSearching}
              />
              <Button
                type="button"
                className="w-full"
                disabled={isGenerating || isSearching}
                onClick={handleGenerateFromCnpj}
              >
                {isGenerating ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="mr-2 h-4 w-4" />
                )}
                Validar CNPJ e gerar CNAE
              </Button>
            </div>

            <div className="space-y-2">
              <Label htmlFor="wizard-keywords">Palavras-chave do perfil</Label>
              <Textarea
                id="wizard-keywords"
                placeholder="Ex.: software, terceirização, manutenção, notebook, mouse, teclado"
                value={preferences.keywords}
                onChange={(event) =>
                  setPreferences((current) => ({
                    ...current,
                    keywords: event.target.value
                  }))
                }
                disabled={stepIndex < 1 || isSearching}
                rows={4}
                maxLength={RADAR_KEYWORDS_MAX_LENGTH}
              />
              <p className="text-xs text-muted-foreground">
                Edite livremente as palavras-chave. Separe por vírgula para orientar melhor o Radar e o digest.
              </p>
              <p className="text-[11px] text-muted-foreground">
                {preferences.keywords.length}/{RADAR_KEYWORDS_MAX_LENGTH} caracteres
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="wizard-city">Cidade base (opcional)</Label>
              <Input
                id="wizard-city"
                placeholder="Ex.: São Paulo"
                value={preferences.city}
                onChange={(event) =>
                  setPreferences((current) => ({
                    ...current,
                    city: event.target.value
                  }))
                }
                disabled={stepIndex < 1 || isSearching}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="wizard-radius">Raio operacional ({radiusKm} km)</Label>
              <input
                id="wizard-radius"
                type="range"
                min={50}
                max={2000}
                step={50}
                value={radiusKm}
                onChange={(event) => setRadiusKm(Number(event.target.value))}
                disabled={stepIndex < 1 || isSearching}
                className="w-full accent-[#2563EB]"
              />
              <p className="text-xs text-muted-foreground">
                Usado para ordenar licitações próximas no preview inicial.
              </p>
            </div>

            <div className="space-y-2">
              <Label>UFs de atuação</Label>
              <div className="grid max-h-36 grid-cols-6 gap-1 overflow-y-auto rounded-xl border border-border bg-background p-2">
                {states.map((state) => {
                  const selected = preferences.ufs.includes(state.uf);
                  return (
                    <button
                      key={state.uf}
                      type="button"
                      disabled={stepIndex < 1 || isSearching}
                      className={cn(
                        "rounded-md border px-2 py-1 text-xs transition",
                        selected
                          ? "border-[#2563EB]/50 bg-[#DBEAFE] text-[#1E3A8A] dark:bg-[#1D4ED8]/25 dark:text-[#BFDBFE]"
                          : "border-[#D1D5DB] bg-white text-muted-foreground hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-300 dark:hover:bg-[#1E293B]"
                      )}
                      onClick={() => toggleUf(state.uf)}
                    >
                      {state.uf}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Modalidades foco</Label>
              <div className="flex flex-wrap gap-2">
                {suggestedModalities.map((modality) => {
                  const selected = preferences.modalities.includes(modality);
                  return (
                    <button
                      key={modality}
                      type="button"
                      disabled={stepIndex < 1 || isSearching}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs transition",
                        selected
                          ? "border-[#2563EB]/50 bg-[#DBEAFE] text-[#1E3A8A] dark:bg-[#1D4ED8]/25 dark:text-[#BFDBFE]"
                          : "border-[#D1D5DB] bg-white text-muted-foreground hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-300 dark:hover:bg-[#1E293B]"
                      )}
                      onClick={() => toggleModality(modality)}
                    >
                      {modality}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={stepIndex < 1 || isSearching}
                onClick={() => setStepIndex(2)}
              >
                Revisar filtros
              </Button>
              <Button type="button" disabled={stepIndex < 1 || isSearching} onClick={handleSaveAndSearch}>
                {isSearching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Salvar e buscar licitações
              </Button>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-border bg-background p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Primeiras recomendações
            </p>

            {businessProfile ? (
              <div className="rounded-xl border border-[#D7DEEA] bg-white p-3 dark:border-[#334155] dark:bg-[#0B1220]">
                <p className="text-sm font-semibold text-foreground">
                  {businessProfile.tradeName || businessProfile.companyName || "Empresa vinculada"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  CNAE principal: {businessProfile.primaryCnaeDescription || "Não identificado"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  CNAEs secundários: {businessProfile.secondaryCnaeDescriptions.length}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  CNPJ: {formatCnpj(businessProfile.cnpj)} · Keywords:{" "}
                  {businessProfile.keywordHints.length}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#D7DEEA] bg-white p-3 text-sm text-muted-foreground dark:border-[#334155] dark:bg-[#0B1220]">
                Valide o CNPJ para montar o perfil automaticamente.
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-3">
              <MiniMetric label="Base total" value={String(previewTotal)} />
              <MiniMetric label="No raio" value={String(previewWithinRadius)} />
              <MiniMetric
                label="Priorizadas"
                value={String(previewItems.filter((item) => item.decisionAction === "PRIORIZAR").length)}
              />
            </div>

            {previewItems.length > 0 ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                  Estas são as 3 melhores oportunidades para começar agora. O restante fica salvo no Radar personalizado.
                </div>
                {previewItems.map((item, index) => {
                  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
                  const confidence =
                    typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence)
                      ? `${Math.round(item.decisionConfidence * 100)}%`
                      : "N/A";
                  const fitScore =
                    typeof item.profileFitScore === "number" && Number.isFinite(item.profileFitScore)
                      ? item.profileFitScore
                      : null;
                  const reasons = buildOpportunityReasons(item);

                  return (
                    <div
                      key={item.numeroControlePncp}
                      className="rounded-xl border border-[#D7DEEA] bg-white p-3 dark:border-[#334155] dark:bg-[#0B1220]"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-300 bg-emerald-50 text-xs font-bold text-emerald-700">
                          {index + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-semibold text-foreground">{item.caseName}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {item.agency} · {item.city || "Cidade não informada"} / {item.uf || "UF"}
                          </p>
                        </div>
                      </div>

                      <p className="mt-1 text-xs text-muted-foreground">
                        Abertura: {formatOpeningDate(item.openingAt)} ·{" "}
                        {item.modality ? `${item.modality} · ` : ""}
                        Valor:{" "}
                        {typeof item.estimatedValue === "number"
                          ? formatCurrencyBRL(item.estimatedValue)
                          : "Não informado"}
                      </p>
                      {item.objectSummary ? (
                        <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                          {item.objectSummary}
                        </p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                            decisionTone(item.decisionAction)
                          )}
                        >
                          {decisionLabel(item.decisionAction)}
                        </span>
                        <span className="rounded-full border border-[#CBD5E1] bg-background px-2 py-0.5 text-[11px] text-muted-foreground dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-300">
                          Confiança: {confidence}
                        </span>
                        <span className="rounded-full border border-[#CBD5E1] bg-background px-2 py-0.5 text-[11px] text-muted-foreground dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-300">
                          {fitTierLabel(item.profileFitTier, fitScore)}
                        </span>
                        <span className="rounded-full border border-[#CBD5E1] bg-background px-2 py-0.5 text-[11px] text-muted-foreground dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-300">
                          {formatDistanceKm(item.distanceFromReferenceKm)}
                        </span>
                      </div>
                      {reasons.length > 0 ? (
                        <ul className="mt-3 space-y-1">
                          {reasons.map((reason) => (
                            <li key={reason} className="flex gap-2 text-xs text-muted-foreground">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              <span>{reason}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button asChild size="sm" className="h-8 text-xs">
                          <Link href={detailHref}>Analisar agora</Link>
                        </Button>
                        <Button asChild variant="outline" size="sm" className="h-8 text-xs">
                          <Link href={"/radar" as Route}>Ver similares</Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-[#D7DEEA] bg-white p-3 text-sm text-muted-foreground dark:border-[#334155] dark:bg-[#0B1220]">
                Salve o onboarding para carregar licitações priorizadas no primeiro acesso.
              </div>
            )}

            {previewItems.length > 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                O Radar ficou configurado para reutilizar estes filtros em buscas futuras e digests de oportunidade.
              </div>
            ) : null}

            {previewItems.length > 0 ? (
              <Button
                type="button"
                variant={alertCreated ? "outline" : "default"}
                className="w-full"
                disabled={isCreatingAlert || alertCreated}
                onClick={handleCreateRecurringAlert}
              >
                {isCreatingAlert ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {alertCreated ? "Alerta semanal ativado" : "Ativar alerta semanal"}
              </Button>
            ) : null}

            <Button asChild className="w-full">
              <Link href={"/radar" as Route} className="gap-2">
                Abrir Radar Personalizado
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>

        {feedback ? (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              {feedback}
            </div>
          </div>
        ) : null}
        {error ? (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#D7DEEA] bg-white px-3 py-2 dark:border-[#334155] dark:bg-[#0B1220]">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}
