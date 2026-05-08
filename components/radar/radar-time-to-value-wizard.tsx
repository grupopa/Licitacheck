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
    return "Abertura nao informada";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Abertura nao informada";
  }

  return date.toLocaleDateString("pt-BR");
}

function formatDistanceKm(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "Distancia nao informada";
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

  return "border-slate-300 bg-slate-50 text-slate-700";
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
      "Regiao e raio",
      "Licitacoes iniciais"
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
      setError("Informe um CNPJ valido com 14 digitos para continuar.");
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
        setError(payload?.error ?? "Falha ao gerar configuracao automatica por CNPJ.");
        return;
      }

      const normalizedPrefs = normalizePreferences(payload?.preferences);
      setPreferences(normalizedPrefs);
      setBusinessProfile(payload?.businessProfile ?? null);
      setMagicCnpj(formatCnpj(payload?.businessProfile?.cnpj ?? normalized));
      setStepIndex(1);
      setFeedback("CNPJ validado e preferencias iniciais geradas com base no CNAE.");
    } catch {
      setError("Falha de comunicacao ao validar CNPJ.");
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
        setError(savePayload?.error ?? "Falha ao salvar preferencias do onboarding.");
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
        setError(opportunitiesPayload?.error ?? "Falha ao buscar licitacoes para seu perfil.");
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
      setPreviewItems(prioritized.slice(0, 8));
      setStepIndex(3);
      setFeedback("Onboarding concluido. Licitacoes do seu perfil foram priorizadas.");
      router.refresh();
    } catch {
      setError("Falha de comunicacao ao salvar onboarding e buscar licitacoes.");
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <Card className="surface-strong">
      <CardHeader>
        <p className="panel-label">Onboarding 5 minutos</p>
        <CardTitle className="mt-2">Time-to-value imediato</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-xl border border-[#D7DEEA] bg-[#F8FAFC] px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">Progresso</p>
            <p className="text-sm font-semibold text-[#1D4ED8]">{progressPercent}%</p>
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
                      ? "font-semibold text-[#1D4ED8]"
                      : "text-[#64748B]"
                )}
              >
                {index + 1}. {step}
              </p>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4">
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
                placeholder="Ex.: software, terceirizacao, manutencao, notebook, mouse, teclado"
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
              <p className="text-xs text-[#64748B]">
                Edite livremente as palavras-chave. Separe por virgula para orientar melhor o Radar e o digest.
              </p>
              <p className="text-[11px] text-[#94A3B8]">
                {preferences.keywords.length}/{RADAR_KEYWORDS_MAX_LENGTH} caracteres
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="wizard-city">Cidade base (opcional)</Label>
              <Input
                id="wizard-city"
                placeholder="Ex.: Sao Paulo"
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
              <p className="text-xs text-[#64748B]">
                Usado para priorizar licitacoes proximas no preview inicial.
              </p>
            </div>

            <div className="space-y-2">
              <Label>UFs de atuacao</Label>
              <div className="grid max-h-36 grid-cols-6 gap-1 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-2">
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
                          ? "border-[#2563EB]/50 bg-[#DBEAFE] text-[#1E3A8A]"
                          : "border-[#D1D5DB] bg-white text-slate-700 hover:bg-[#F1F5F9]"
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
                          ? "border-[#2563EB]/50 bg-[#DBEAFE] text-[#1E3A8A]"
                          : "border-[#D1D5DB] bg-white text-slate-700 hover:bg-[#F1F5F9]"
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
                Salvar e buscar licitacoes
              </Button>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">
              Preview primeiro acesso
            </p>

            {businessProfile ? (
              <div className="rounded-xl border border-[#D7DEEA] bg-white p-3">
                <p className="text-sm font-semibold text-[#0B0F1A]">
                  {businessProfile.tradeName || businessProfile.companyName || "Empresa vinculada"}
                </p>
                <p className="mt-1 text-xs text-[#475467]">
                  CNAE principal: {businessProfile.primaryCnaeDescription || "Nao identificado"}
                </p>
                <p className="mt-1 text-xs text-[#475467]">
                  CNAEs secundarios: {businessProfile.secondaryCnaeDescriptions.length}
                </p>
                <p className="mt-1 text-xs text-[#475467]">
                  CNPJ: {formatCnpj(businessProfile.cnpj)} · Keywords:{" "}
                  {businessProfile.keywordHints.length}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#D7DEEA] bg-white p-3 text-sm text-[#475467]">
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
              <div className="space-y-2">
                {previewItems.map((item) => {
                  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
                  const confidence =
                    typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence)
                      ? `${Math.round(item.decisionConfidence * 100)}%`
                      : "N/A";

                  return (
                    <div key={item.numeroControlePncp} className="rounded-xl border border-[#D7DEEA] bg-white p-3">
                      <p className="line-clamp-2 text-sm font-semibold text-[#0B0F1A]">{item.caseName}</p>
                      <p className="mt-1 text-xs text-[#475467]">
                        {item.agency} · {item.city || "Cidade nao informada"} / {item.uf || "UF"}
                      </p>
                      <p className="mt-1 text-xs text-[#475467]">
                        Abertura: {formatOpeningDate(item.openingAt)} · Valor:{" "}
                        {typeof item.estimatedValue === "number"
                          ? formatCurrencyBRL(item.estimatedValue)
                          : "Nao informado"}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                            decisionTone(item.decisionAction)
                          )}
                        >
                          {decisionLabel(item.decisionAction)}
                        </span>
                        <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] text-[#475467]">
                          Confianca: {confidence}
                        </span>
                        <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] text-[#475467]">
                          {formatDistanceKm(item.distanceFromReferenceKm)}
                        </span>
                        <Button asChild variant="outline" size="sm" className="ml-auto h-7 text-[11px]">
                          <Link href={detailHref}>Detalhes</Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-[#D7DEEA] bg-white p-3 text-sm text-[#475467]">
                Salve o onboarding para carregar licitacoes priorizadas no primeiro acesso.
              </div>
            )}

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
    <div className="rounded-lg border border-[#D7DEEA] bg-white px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">{label}</p>
      <p className="mt-1 text-sm font-semibold text-[#0B0F1A]">{value}</p>
    </div>
  );
}
