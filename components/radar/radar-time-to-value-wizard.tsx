"use client";

import type { Route } from "next";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Sparkles,
  MapPin,
  Tag,
  Building2,
  Search,
  ChevronRight,
  Info,
  AlertCircle,
  Star,
  Zap
} from "lucide-react";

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
  cnaeSegments: string[];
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
  cnaeSegments: string[];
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

type OnboardingPreviewResponse = {
  ok?: boolean;
  error?: string;
  items?: OpportunityPreviewItem[];
  total?: number;
  withinRadius?: number;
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
    cnaeSegments: Array.isArray(input?.cnaeSegments)
      ? input.cnaeSegments.map((value) => String(value).trim().toLowerCase()).filter(Boolean).slice(0, 40)
      : [],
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
  if (!value) return "Abertura não informada";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Abertura não informada";
  return date.toLocaleDateString("pt-BR");
}

function formatDistanceKm(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "Distância não informada";
  return `${Math.round(value)} km`;
}

function decisionLabel(action: OpportunityPreviewItem["decisionAction"]) {
  if (action === "PRIORIZAR") return "Alta prioridade";
  if (action === "ANALISAR") return "Avaliar restrições";
  if (action === "MONITORAR") return "Monitorar";
  return "Sem recomendação";
}

function decisionTone(action: OpportunityPreviewItem["decisionAction"]) {
  if (action === "PRIORIZAR") return "border-emerald-300 bg-emerald-50 text-emerald-700";
  if (action === "ANALISAR") return "border-amber-300 bg-amber-50 text-amber-700";
  if (action === "MONITORAR") return "border-blue-300 bg-blue-50 text-blue-700";
  return "border-border bg-muted text-muted-foreground";
}

function fitTierLabel(tier: OpportunityPreviewItem["profileFitTier"], score: number | null | undefined) {
  if (tier === "HIGH") return "Aderência alta";
  if (tier === "MEDIUM") return "Aderência média";
  if (tier === "LOW") return "Aderência baixa";
  if (typeof score === "number" && Number.isFinite(score)) return `${Math.round(score)}% de aderência`;
  return "Aderência em análise";
}

function buildOpportunityReasons(item: OpportunityPreviewItem) {
  const directReasons = [
    ...(item.decisionReasons ?? []),
    ...(item.profileFitReasons ?? [])
  ].map((reason) => reason.trim()).filter(Boolean);
  const uniqueReasons = Array.from(new Set(directReasons)).slice(0, 3);
  if (uniqueReasons.length > 0) return uniqueReasons;

  const fallbackReasons: string[] = [];
  if (item.decisionAction === "PRIORIZAR") {
    fallbackReasons.push("A oportunidade entrou no grupo prioritário pelo cruzamento de perfil e prazo.");
  } else if (item.decisionAction === "ANALISAR") {
    fallbackReasons.push("Há sinais positivos, mas vale revisar exigências antes de avançar.");
  } else if (item.decisionAction === "MONITORAR") {
    fallbackReasons.push("Pode ser útil acompanhar, mas ainda não virou prioridade operacional.");
  }
  if (item.modality) fallbackReasons.push(`Modalidade ${item.modality} compatível com os filtros salvos.`);
  if (typeof item.distanceFromReferenceKm === "number" && Number.isFinite(item.distanceFromReferenceKm)) {
    fallbackReasons.push(`Distância operacional estimada em ${formatDistanceKm(item.distanceFromReferenceKm)}.`);
  }
  return fallbackReasons.slice(0, 3);
}

type StepStatus = "pending" | "current" | "completed";

interface WizardStep {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  instruction: string;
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
  const [showTooltip, setShowTooltip] = useState<string | null>(null);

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

        if (!response.ok || cancelled) return;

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
    return () => { cancelled = true; };
  }, [initialBusinessProfile]);

  const steps: WizardStep[] = useMemo(() => [
    {
      id: "cnpj",
      title: "Sua Empresa",
      description: "CNPJ e CNAE",
      icon: <Building2 className="h-5 w-5" />,
      instruction: "Digite o CNPJ da sua empresa para identificarmos automaticamente seu CNAE e gerarmos palavras-chave relevantes."
    },
    {
      id: "keywords",
      title: "Segmentos",
      description: "Palavras-chave",
      icon: <Tag className="h-5 w-5" />,
      instruction: "Personalize os segmentos de mercado. Palavras separadas por vírgula ajudam o Radar a encontrar licitações do seu interesse."
    },
    {
      id: "region",
      title: "Região",
      description: "UF e cidade",
      icon: <MapPin className="h-5 w-5" />,
      instruction: "Selecione os estados onde você atua e defina sua cidade base para priorizarmos oportunidades na sua região."
    },
    {
      id: "results",
      title: "Resultados",
      description: "Licitações",
      icon: <Search className="h-5 w-5" />,
      instruction: "Visualize as primeiras oportunidades identificadas para você e ative alertas para receber novidades automaticamente."
    }
  ], []);

  const progressPercent = Math.round(((stepIndex + 1) / steps.length) * 100);

  function getStepStatus(index: number): StepStatus {
    if (index < stepIndex) return "completed";
    if (index === stepIndex) return "current";
    return "pending";
  }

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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cnpj: normalized,
          apply: true,
          daysBack: requestPreferences.daysBack
        })
      });
      const payload = (await response.json().catch(() => null)) as RadarMagicResponse | null;

      if (!response.ok) {
        const errorMsg = payload?.error ?? "Falha ao gerar configuração automática por CNPJ.";
        // Show specific error for trial expired
        if (response.status === 403 && errorMsg.includes("expirou")) {
          setError("Seu teste gratuito expirou. Redirecionando...");
          setTimeout(() => {
            window.location.href = "/pricing";
          }, 2000);
          return;
        }
        setError(errorMsg);
        return;
      }

      const normalizedPrefs = normalizePreferences(payload?.preferences);
      setPreferences(normalizedPrefs);
      setBusinessProfile(payload?.businessProfile ?? null);
      setMagicCnpj(formatCnpj(payload?.businessProfile?.cnpj ?? normalized));
      setStepIndex(1);
      setFeedback("CNPJ validado! Geramos palavras-chave e preferências automaticamente. Clique em 'Próximo' para continuar.");
    } catch {
      setError("Falha de comunicação ao validar CNPJ.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSaveAndFinish() {
    setIsSearching(true);
    setError(null);
    setFeedback(null);

    try {
      const requestPreferences = normalizePreferences(preferences);

      const saveResponse = await fetch("/api/radar/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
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
        const errorMsg = savePayload?.error ?? "Falha ao salvar preferências.";
        // Show specific error for trial expired
        if (saveResponse.status === 403 && errorMsg.includes("expirou")) {
          setError("Seu teste gratuito expirou. Redirecionando...");
          setTimeout(() => {
            window.location.href = "/pricing";
          }, 2000);
          return;
        }
        setError(errorMsg);
        return;
      }

      // Redirect to home page
      router.push("/inicio" as Route);
    } catch {
      setError("Falha de comunicação ao salvar preferências.");
    } finally {
      setIsSearching(false);
    }
  }

  async function handleSaveAndSearch() {
    setIsSearching(true);
    setError(null);
    setFeedback(null);

    try {
      const requestPreferences = normalizePreferences(preferences);

      // First save preferences
      const saveResponse = await fetch("/api/radar/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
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
        const errorMsg = savePayload?.error ?? "Falha ao salvar preferências do onboarding.";
        // Show specific error for trial expired
        if (saveResponse.status === 403 && errorMsg.includes("expirou")) {
          setError("Seu teste gratuito expirou. Redirecionando...");
          setTimeout(() => {
            window.location.href = "/pricing";
          }, 2000);
          return;
        }
        setError(errorMsg);
        return;
      }

      const savedPreferences = normalizePreferences(savePayload?.preferences ?? requestPreferences);
      setPreferences(savedPreferences);

      // Use AI Lab as the primary source for opportunities
      const searchParams = new URLSearchParams();
      // Don't filter by daysBack on onboarding - show all available opportunities
      searchParams.set("daysBack", "365");
      searchParams.set("page", "1");
      searchParams.set("pageSize", "10");
      searchParams.set("somenteAbertas", "true");
      if (savedPreferences.keywords.trim()) searchParams.set("query", savedPreferences.keywords.trim());
      if (savedPreferences.city.trim()) searchParams.set("city", savedPreferences.city.trim());
      for (const uf of savedPreferences.ufs) searchParams.append("uf", uf);
      for (const modality of savedPreferences.modalities) searchParams.append("modality", modality);
      // Segmentos derivados dos CNAEs do perfil. Filtro upstream no /api/radar/opportunities.
      for (const segment of businessProfile?.cnaeSegments ?? []) {
        searchParams.append("cnaeSegments", segment);
      }

      const previewResponse = await fetch(`/api/radar/opportunities?${searchParams.toString()}`, {
        method: "GET"
      });
      const previewPayload = (await previewResponse.json().catch(() => null)) as
        | OnboardingPreviewResponse
        | null;

      if (!previewResponse.ok) {
        setError(previewPayload?.error ?? "Falha ao buscar licitações para seu perfil.");
        return;
      }

      const allItems = previewPayload?.items ?? [];
      const prioritized = [...allItems].sort((left, right) => {
        const leftPriority = left.decisionAction === "PRIORIZAR" ? 2 : left.decisionAction === "ANALISAR" ? 1 : 0;
        const rightPriority = right.decisionAction === "PRIORIZAR" ? 2 : right.decisionAction === "ANALISAR" ? 1 : 0;
        if (rightPriority !== leftPriority) return rightPriority - leftPriority;
        const leftConfidence = typeof left.decisionConfidence === "number" ? left.decisionConfidence : 0;
        const rightConfidence = typeof right.decisionConfidence === "number" ? right.decisionConfidence : 0;
        return rightConfidence - leftConfidence;
      });

      setPreviewTotal(typeof previewPayload?.total === "number" ? previewPayload.total : allItems.length);
      setPreviewWithinRadius(typeof previewPayload?.withinRadius === "number" ? previewPayload.withinRadius : allItems.length);
      setPreviewItems(prioritized.slice(0, 3));
      setStepIndex(3);

      const totalFound = typeof previewPayload?.total === "number" ? previewPayload.total : allItems.length;
      if (totalFound === 0) {
        setFeedback("Preferências salvas! Não encontramos licitações com os filtros atuais. Tente ampliar as palavras-chave ou estados.");
      } else {
        setFeedback(`Pronto! Encontramos ${totalFound} oportunidades para você. Configure alertas para receber novidades.`);
      }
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
        headers: { "Content-Type": "application/json" },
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
      setFeedback("Alerta semanal ativado! Você receberá um e-mail toda semana com novas oportunidades.");
    } catch {
      setError("Falha de comunicação ao criar alerta recorrente.");
    } finally {
      setIsCreatingAlert(false);
    }
  }

  return (
    <Card className="surface-strong border-2 border-blue-100">
      <CardHeader className="bg-primary/5 rounded-t-lg">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg">
            <Zap className="h-6 w-6" />
          </div>
          <div>
            <p className="text-sm font-semibold text-blue-600">Configuração Rápida</p>
            <CardTitle className="text-xl">Configure seu Radar em 4 passos</CardTitle>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 pt-6">
        {/* Interactive Stepper */}
        <div className="relative">
          <div className="absolute left-6 top-0 h-full w-0.5 bg-gray-200" />
          <div className="relative space-y-4">
            {steps.map((step, index) => {
              const status = getStepStatus(index);
              const isClickable = status === "completed" || (status === "pending" && index === 0);
              return (
                <button
                  key={step.id}
                  type="button"
                  disabled={!isClickable}
                  onClick={() => isClickable && setStepIndex(index)}
                  className={cn(
                    "relative flex w-full items-start gap-4 rounded-xl p-4 text-left transition-all duration-300",
                    status === "current" && "bg-blue-50 ring-2 ring-blue-500 ring-offset-2",
                    status === "completed" && "bg-emerald-50 hover:bg-emerald-100 cursor-pointer",
                    status === "pending" && isClickable && "bg-gray-50 hover:bg-gray-100 cursor-pointer",
                    status === "pending" && !isClickable && "opacity-50"
                  )}
                >
                  <div className={cn(
                    "relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-all duration-300",
                    status === "current" && "bg-blue-600 text-white shadow-lg shadow-blue-500/30 scale-110",
                    status === "completed" && "bg-emerald-500 text-white shadow-lg shadow-emerald-500/30",
                    status === "pending" && "bg-gray-200 text-gray-500"
                  )}>
                    {status === "completed" ? (
                      <CheckCircle2 className="h-6 w-6" />
                    ) : (
                      step.icon
                    )}
                  </div>
                  <div className="flex-1 pt-1">
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-sm font-bold",
                        status === "current" && "text-blue-700",
                        status === "completed" && "text-emerald-700",
                        status === "pending" && "text-gray-600"
                      )}>
                        {index + 1}. {step.title}
                      </span>
                      {status === "completed" && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          Concluído
                        </span>
                      )}
                      {status === "current" && (
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">
                          Em progresso
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-gray-500">
                      {step.description}
                    </p>
                  </div>
                  {status === "completed" && (
                    <ChevronRight className="h-5 w-5 text-emerald-500" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Current Step Content */}
        <div className="rounded-xl border border-border bg-background p-6">
          <div className="mb-4 flex items-start gap-3 rounded-lg bg-blue-50 p-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
            <p className="text-sm text-blue-700">
              {steps[stepIndex]?.instruction}
            </p>
          </div>

          {/* Step 0: CNPJ */}
          {stepIndex === 0 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="wizard-cnpj" className="text-base font-semibold">
                    CNPJ da Empresa
                  </Label>
                  <button
                    type="button"
                    onMouseEnter={() => setShowTooltip("cnpj")}
                    onMouseLeave={() => setShowTooltip(null)}
                    className="rounded-md p-1 text-gray-400 hover:bg-muted hover:text-gray-600"
                  >
                    <Info className="h-4 w-4" />
                  </button>
                </div>
                {showTooltip === "cnpj" && (
                  <div className="rounded-lg bg-gray-100 p-3 text-sm">
                    O CNPJ é usado para identificar sua empresa e extrair automaticamente seus CNAEs (atividades econômicas).
                  </div>
                )}
                <Input
                  id="wizard-cnpj"
                  placeholder="00.000.000/0000-00"
                  value={magicCnpj}
                  onChange={(event) => setMagicCnpj(event.target.value)}
                  disabled={isGenerating || isSearching}
                  className="h-12 text-lg font-mono"
                />
                <Button
                  type="button"
                  className="w-full h-12 text-base font-semibold"
                  disabled={isGenerating || isSearching || !magicCnpj.trim()}
                  onClick={handleGenerateFromCnpj}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Buscando dados da empresa...
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-2 h-5 w-5" />
                      Validar CNPJ e gerar CNAE automaticamente
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Step 1: Segmentos derivados do CNAE */}
          {stepIndex === 1 && (
            <div className="space-y-4">
              {businessProfile && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <span className="font-semibold text-emerald-700">
                      {businessProfile.tradeName || businessProfile.companyName || "Empresa vinculada"}
                    </span>
                  </div>
                  <div className="grid gap-2 text-sm text-emerald-600">
                    <p>📋 CNAE Principal: {businessProfile.primaryCnaeDescription || "Não identificado"}</p>
                    <p>📋 CNAEs Secundários: {businessProfile.secondaryCnaeDescriptions.length} encontrados</p>
                    {businessProfile.locationCity && businessProfile.locationUf && (
                      <p>📍 Localização: {businessProfile.locationCity} - {businessProfile.locationUf}</p>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-base font-semibold">
                    Segmentos de atuação
                  </Label>
                  <span className="text-xs text-gray-500">
                    {preferences.cnaeSegments.length} ativos
                  </span>
                </div>
                <p className="text-sm text-gray-500">
                  Derivados dos CNAEs (principal + secundários). Ative os
                  segmentos que sua empresa atende — o Radar filtra e ranqueia
                  licitações compatíveis com base neles.
                </p>
                <div className="flex flex-wrap gap-2">
                  {(businessProfile?.cnaeSegments ?? []).map((segment) => {
                    const normalized = segment.toLowerCase();
                    const active = preferences.cnaeSegments.includes(normalized);
                    return (
                      <button
                        key={segment}
                        type="button"
                        onClick={() => {
                          setPreferences((current) => {
                            const exists = current.cnaeSegments.includes(normalized);
                            return {
                              ...current,
                              cnaeSegments: exists
                                ? current.cnaeSegments.filter((s) => s !== normalized)
                                : [...current.cnaeSegments, normalized]
                            };
                          });
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-sm transition",
                          active
                            ? "border-emerald-500 bg-emerald-100 text-emerald-800"
                            : "border-gray-300 bg-white text-gray-600 hover:border-emerald-300"
                        )}
                      >
                        {active ? "✓ " : ""}
                        {segment.replace(/_/g, " ")}
                      </button>
                    );
                  })}
                  {(businessProfile?.cnaeSegments ?? []).length === 0 && (
                    <p className="text-sm text-gray-500">
                      Nenhum segmento identificado pros CNAEs cadastrados.
                    </p>
                  )}
                </div>
                <details className="text-xs text-gray-500">
                  <summary className="cursor-pointer">
                    💡 Quer palavras-chave livres também?
                  </summary>
                  <div className="mt-2 space-y-1">
                    <Textarea
                      id="wizard-keywords"
                      placeholder="engenharia, mineracao, pocos, ..."
                      value={preferences.keywords}
                      onChange={(event) =>
                        setPreferences((current) => ({
                          ...current,
                          keywords: event.target.value
                        }))
                      }
                      rows={2}
                      maxLength={RADAR_KEYWORDS_MAX_LENGTH}
                      className="text-sm font-mono"
                    />
                    <div className="flex items-center justify-between">
                      <span>Separe por vírgula</span>
                      <span>{preferences.keywords.length}/{RADAR_KEYWORDS_MAX_LENGTH}</span>
                    </div>
                  </div>
                </details>
              </div>
            </div>
          )}

          {/* Step 2: Region */}
          {stepIndex === 2 && (
            <div className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="wizard-city" className="text-base font-semibold">
                  Cidade base (opcional)
                </Label>
                <Input
                  id="wizard-city"
                  placeholder="Ex.: São Paulo, Belo Horizonte"
                  value={preferences.city}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      city: event.target.value
                    }))
                  }
                  disabled={stepIndex < 1 || isSearching}
                  className="h-12 text-base"
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-base font-semibold">Estados de atuação</Label>
                  <span className="text-sm text-gray-500">
                    {preferences.ufs.length} selecionado(s)
                  </span>
                </div>
                <div className="grid max-h-48 grid-cols-4 gap-2 overflow-y-auto rounded-xl border border-border bg-muted p-3 sm:grid-cols-6 lg:grid-cols-9">
                  {states.map((state) => {
                    const selected = preferences.ufs.includes(state.uf);
                    return (
                      <button
                        key={state.uf}
                        type="button"
                        disabled={stepIndex < 1 || isSearching}
                        className={cn(
                          "rounded-lg border px-3 py-2 text-sm font-medium transition-all",
                          selected
                            ? "border-blue-500 bg-blue-100 text-blue-700 shadow-sm"
                            : "border-gray-200 bg-background text-gray-600 hover:bg-gray-50"
                        )}
                        onClick={() => toggleUf(state.uf)}
                      >
                        {state.uf}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <Label className="text-base font-semibold">Modalidades de interesse</Label>
                <div className="flex flex-wrap gap-2">
                  {suggestedModalities.map((modality) => {
                    const selected = preferences.modalities.includes(modality);
                    return (
                      <button
                        key={modality}
                        type="button"
                        disabled={stepIndex < 1 || isSearching}
                        className={cn(
                          "rounded-full border px-4 py-2 text-sm font-medium transition-all",
                          selected
                            ? "border-blue-500 bg-blue-100 text-blue-700"
                            : "border-gray-200 bg-background text-gray-600 hover:bg-gray-50"
                        )}
                        onClick={() => toggleModality(modality)}
                      >
                        {modality}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Step 3: Results */}
          {stepIndex === 3 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-center">
                  <p className="text-3xl font-bold text-blue-700">{previewTotal}</p>
                  <p className="text-sm text-blue-600">Total de oportunidades</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                  <p className="text-3xl font-bold text-emerald-700">{previewWithinRadius}</p>
                  <p className="text-sm text-emerald-600">No seu raio</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
                  <p className="text-3xl font-bold text-amber-700">
                    {previewItems.filter((item) => item.decisionAction === "PRIORIZAR").length}
                  </p>
                  <p className="text-sm text-amber-600">Prioritárias</p>
                </div>
              </div>

              {previewItems.length > 0 ? (
                <div className="space-y-3">
                  <h4 className="font-semibold text-gray-700">
                    🎯 Melhores oportunidades para começar
                  </h4>
                  {previewItems.map((item, index) => {
                    const reasons = buildOpportunityReasons(item);
                    return (
                      <div
                        key={item.numeroControlePncp}
                        className="rounded-xl border border-border bg-muted p-4"
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-foreground">
                            {index + 1}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-gray-900">{item.caseName}</p>
                            <p className="mt-1 text-sm text-gray-500">
                              {item.agency} · {item.city || "Cidade não informada"} / {item.uf}
                            </p>
                            <p className="mt-1 text-sm">
                              <span className={cn(
                                "inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
                                decisionTone(item.decisionAction)
                              )}>
                                {decisionLabel(item.decisionAction)}
                              </span>
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button asChild size="sm" className="h-8 text-xs">
                            <Link href={`/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route}>
                              Analisar
                            </Link>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">
                  <Search className="mx-auto mb-2 h-8 w-8 opacity-50" />
                  <p>Salve suas preferências para ver as primeiras oportunidades</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Navigation Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            {stepIndex > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStepIndex(stepIndex - 1)}
                disabled={isGenerating || isSearching}
              >
                ← Voltar
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {stepIndex < 2 && (
              <Button
                type="button"
                onClick={() => setStepIndex(stepIndex + 1)}
                disabled={isGenerating || isSearching}
              >
                Próximo →
              </Button>
            )}
            {stepIndex === 2 && (
              <>
                <Button
                  type="button"
                  onClick={handleSaveAndFinish}
                  disabled={isSearching || isGenerating}
                  variant="outline"
                >
                  {isSearching ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                      Salvar e Finalizar
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveAndSearch}
                  disabled={isSearching || isGenerating}
                  className="bg-primary hover:bg-primary/90"
                >
                  {isSearching ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Buscando...
                    </>
                  ) : (
                    <>
                      <Search className="mr-2 h-4 w-4" />
                      Ver minhas oportunidades
                    </>
                  )}
                </Button>
              </>
            )}
            {stepIndex === 3 && (
              <Button
                type="button"
                variant={alertCreated ? "outline" : "default"}
                onClick={handleCreateRecurringAlert}
                disabled={isCreatingAlert || alertCreated}
                className={!alertCreated ? "bg-emerald-600 hover:bg-emerald-700" : ""}
              >
                {isCreatingAlert ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Ativando...
                  </>
                ) : alertCreated ? (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Alerta ativado
                  </>
                ) : (
                  <>
                    <Star className="mr-2 h-4 w-4" />
                    Ativar alerta semanal
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        {/* Feedback Messages */}
        {feedback && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              <p className="text-sm font-medium text-emerald-700">{feedback}</p>
            </div>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-6 w-6 shrink-0 text-rose-600" />
              <p className="text-sm font-medium text-rose-700">{error}</p>
            </div>
          </div>
        )}

        {/* CTA to Radar */}
        {stepIndex === 3 && (
          <div className="rounded-xl border border-2 border-blue-200 bg-primary/5 p-6 text-center">
            <h3 className="text-lg font-bold text-gray-900">
              {previewItems.length > 0 ? "🎉 Seu Radar está configurado!" : "✅ Preferências salvas!"}
            </h3>
            <p className="mt-2 text-sm text-gray-600">
              {previewItems.length > 0 
                ? "Explore todas as oportunidades personalizadas no Radar completo."
                : "Continue no Radar para ver todas as oportunidades disponíveis."
              }
            </p>
            <Button asChild size="lg" className="mt-4 bg-primary hover:bg-primary/90">
              <Link href={"/radar" as Route} className="gap-2">
                {previewItems.length > 0 ? "Abrir Radar Personalizado" : "Ir para o Radar"}
                <ArrowRight className="h-5 w-5" />
              </Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
