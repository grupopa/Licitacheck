"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clipboard,
  Download,
  FileText,
  Plus,
  RotateCcw,
  Save,
  Trash2
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type ProposalOpportunityItem = {
  id: string;
  label: string;
  description: string;
  quantity: number | null;
  unit: string | null;
  suggestedUnitPriceCents: number | null;
};

type ProposalOpportunityOption = {
  analysisId: string;
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: string;
  procurementObject: string | null;
  estimatedTotalValueCents: number | null;
  items: ProposalOpportunityItem[];
};

type ProposalStatus = "RASCUNHO" | "EM_REVISAO" | "PRONTA";

type ProposalLineItem = {
  id: string;
  label: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  brandModel: string;
  notes: string;
};

type ProposalDraft = {
  proposalNumber: string;
  status: ProposalStatus;
  companyLogo: string | null;
  companyName: string;
  companyCnpj: string;
  companyAddress: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
  recipient: string;
  editalNumber: string;
  processNumber: string;
  modality: string;
  object: string;
  validityDays: string;
  deliveryTerm: string;
  paymentTerms: string;
  warranty: string;
  freightTerms: string;
  globalDiscountPercent: string;
  declarations: string;
  notes: string;
  items: ProposalLineItem[];
  updatedAt: string | null;
};

type StoredDrafts = Record<string, ProposalDraft>;

const STORAGE_KEY = "licitacheck:proposal-editor:v1";
const PROPOSAL_TOUR_STORAGE_KEY = "licitacheck:proposal-editor:tour:v1";

type ProposalTourStep = {
  id: string;
  title: string;
  description: string;
};

const PROPOSAL_TOUR_STEPS: ProposalTourStep[] = [
  {
    id: "mode",
    title: "Escolha o tipo de proposta",
    description:
      "Use Livre para começar do zero ou Vinculada para puxar dados de uma licitação analisada."
  },
  {
    id: "general-data",
    title: "Preencha os dados do processo",
    description:
      "Aqui ficam edital, processo, órgão, objeto e condições comerciais da proposta."
  },
  {
    id: "items",
    title: "Monte os itens e preços",
    description:
      "Adicione itens, ajuste quantidade, valor unitário e descrição. O total é calculado automaticamente."
  },
  {
    id: "preview",
    title: "Revise a prévia final",
    description:
      "Confira o texto consolidado antes de salvar e exportar para envio ao cliente/órgão."
  },
  {
    id: "actions",
    title: "Salvar e exportar",
    description:
      "Salve o rascunho para continuar depois e baixe em TXT para uso imediato."
  }
];

const defaultDeclarations = [
  "Declaramos que nos precos propostos estao inclusos todos os custos, tributos, encargos, despesas diretas e indiretas necessarias ao fornecimento.",
  "Declaramos pleno conhecimento e aceite das condições do edital, termo de referência e anexos.",
  "Declaramos que a proposta permanecera valida pelo prazo informado neste documento."
].join("\n");

export function ToolProposalModel({
  opportunities
}: {
  opportunities: ProposalOpportunityOption[];
}) {
  const initialAnalysisId = opportunities[0]?.analysisId ?? "";
  const [analysisId, setAnalysisId] = useState(initialAnalysisId);
  const [mode, setMode] = useState<"bound" | "free">(opportunities.length > 0 ? "bound" : "free");
  const [importingOpportunity, setImportingOpportunity] = useState(false);
  const selected = useMemo(
    () => opportunities.find((item) => item.analysisId === analysisId) ?? null,
    [analysisId, opportunities]
  );
  const [draft, setDraft] = useState<ProposalDraft>(() =>
    selected ? buildDefaultDraft(selected) : buildEmptyDraft()
  );
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [tourHighlightRect, setTourHighlightRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const initialSelectionRef = useRef({
    analysisId: initialAnalysisId,
    opportunities
  });

  const activeTourStep = PROPOSAL_TOUR_STEPS[tourStepIndex] ?? null;

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const initialSelection = initialSelectionRef.current;
      const initialSelected =
        initialSelection.opportunities.find(
          (item) => item.analysisId === initialSelection.analysisId
        ) ?? null;

      if (!initialSelected) {
        setDraft(buildEmptyDraft());
        return;
      }

      setDraft(loadStoredDraft(initialSelected.analysisId) ?? buildDefaultDraft(initialSelected));
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const alreadyViewed = window.localStorage.getItem(PROPOSAL_TOUR_STORAGE_KEY) === "done";
    if (!alreadyViewed) {
      setTourOpen(true);
      setTourStepIndex(0);
    }
  }, []);

  useEffect(() => {
    if (!tourOpen || !activeTourStep) {
      setTourHighlightRect(null);
      return;
    }

    const updateRect = () => {
      const element = document.querySelector<HTMLElement>(
        `[data-proposal-tour="${activeTourStep.id}"]`
      );

      if (!element) {
        setTourHighlightRect(null);
        return;
      }

      const rect = element.getBoundingClientRect();
      setTourHighlightRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height
      });
    };

    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);

    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [tourOpen, activeTourStep]);

  const totals = useMemo(() => calculateTotals(draft), [draft]);
  const preview = useMemo(
    () =>
      selected
        ? buildProposalText({
            draft,
            selected,
            totals
          })
        : "",
    [draft, selected, totals]
  );

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  function completeTour() {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(PROPOSAL_TOUR_STORAGE_KEY, "done");
    }
    setTourOpen(false);
    setTourStepIndex(0);
  }

  function restartTour() {
    setTourOpen(true);
    setTourStepIndex(0);
  }

  function goToNextTourStep() {
    if (tourStepIndex >= PROPOSAL_TOUR_STEPS.length - 1) {
      completeTour();
      return;
    }

    setTourStepIndex((current) => current + 1);
  }

  function updateDraft<K extends keyof ProposalDraft>(key: K, value: ProposalDraft[K]) {
    setDraft((current) => ({
      ...current,
      [key]: value
    }));
  }

  function selectOpportunity(nextAnalysisId: string) {
    setAnalysisId(nextAnalysisId);
    const nextSelected =
      opportunities.find((item) => item.analysisId === nextAnalysisId) ?? null;
    setDraft(
      nextSelected
        ? loadStoredDraft(nextSelected.analysisId) ?? buildDefaultDraft(nextSelected)
        : buildEmptyDraft()
    );
    setMessage(null);
  }

  function updateItem(itemId: string, patch: Partial<ProposalLineItem>) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              ...patch
            }
          : item
      )
    }));
  }

  function addItem() {
    setDraft((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          id: `manual-${Date.now()}`,
          label: `Item ${current.items.length + 1}`,
          description: "",
          quantity: "1",
          unit: "un",
          unitPrice: "",
          brandModel: "",
          notes: ""
        }
      ]
    }));
  }

  function removeItem(itemId: string) {
    setDraft((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== itemId)
    }));
  }

  function saveDraft() {
    const storageKey = mode === "bound" && selected ? selected.analysisId : "free";

    const nextDraft = {
      ...draft,
      updatedAt: new Date().toISOString()
    };
    const stored = readStoredDrafts();
    stored[storageKey] = nextDraft;
    writeStoredDrafts(stored);
    setDraft(nextDraft);
    feedback("success", "Proposta salva.");
  }

  function resetFromOpportunity() {
    if (!selected) {
      return;
    }

    setDraft(buildDefaultDraft(selected));
    feedback("success", "Campos restaurados com os dados da licitação.");
  }

  async function copyPreview() {
    if (!preview) {
      feedback("error", "Não há proposta para copiar.");
      return;
    }

    try {
      await navigator.clipboard.writeText(preview);
      feedback("success", "Texto da proposta copiado.");
    } catch {
      feedback("error", "Não foi possível copiar o texto da proposta.");
    }
  }

  function importOpportunityData(opportunity: ProposalOpportunityOption) {
    setDraft(buildDefaultDraft(opportunity));
    setImportingOpportunity(false);
    feedback("success", "Dados da licitação importados.");
  }

  function downloadTextFile() {
    if (!preview) {
      feedback("error", "Não há proposta para baixar.");
      return;
    }

    const nameBase = selected?.caseName || draft.proposalNumber || "proposta";
    const blob = new Blob([preview], {
      type: "text/plain;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${toFileSlug(draft.proposalNumber || selected?.caseName || "proposta")}.txt`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    feedback("success", "Arquivo de proposta gerado.");
  }

  function handleLogoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.match('image.*')) {
      feedback("error", "Por favor, selecione uma imagem PNG ou JPEG.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setLogoUrl(result);
      updateDraft("companyLogo", result);
      feedback("success", "Logo adicionado com sucesso.");
    };
    reader.readAsDataURL(file);
  }

  async function generatePdf() {
    if (!preview) {
      feedback("error", "Não há proposta para gerar PDF.");
      return;
    }

    try {
      const response = await fetch('/api/proposals/generate-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          proposalNumber: draft.proposalNumber || `PROP-${Date.now()}`,
          companyName: draft.companyName,
          companyCnpj: draft.companyCnpj,
          companyAddress: draft.companyAddress,
          contactName: draft.contactName,
          contactRole: draft.contactRole,
          contactEmail: draft.contactEmail,
          contactPhone: draft.contactPhone,
          recipient: draft.recipient,
          editalNumber: draft.editalNumber,
          processNumber: draft.processNumber,
          modality: draft.modality,
          object: draft.object,
          validityDays: draft.validityDays,
          deliveryTerm: draft.deliveryTerm,
          paymentTerms: draft.paymentTerms,
          warranty: draft.warranty,
          freightTerms: draft.freightTerms,
          globalDiscountPercent: draft.globalDiscountPercent,
          declarations: draft.declarations,
          notes: draft.notes,
          logoUrl: logoUrl,
          items: draft.items.map(item => ({
            label: item.label,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            brandModel: item.brandModel,
            notes: item.notes
          }))
        })
      });

      if (!response.ok) {
        throw new Error('Falha ao gerar PDF');
      }

      const data = await response.json();

      // Baixar o PDF
      const blob = new Blob([Buffer.from(data.pdfUrl.split(',')[1], 'base64')], {
        type: 'application/pdf'
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${toFileSlug(draft.proposalNumber || selected?.caseName || 'proposta')}.pdf`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      feedback("success", "PDF gerado com sucesso!");
    } catch (error) {
      feedback("error", "Não foi possível gerar o PDF.");
    }
  }

  return (
    <div className="space-y-5">
      <section className="surface-strong px-6 py-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="panel-label">Editor de propostas</p>
            <h2 className="mt-2 text-xl font-semibold text-foreground">
              Campos comerciais da proposta
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={restartTour}>
              Tour guiado
            </Button>
            {mode === "bound" && selected ? (
              <Button type="button" variant="outline" onClick={resetFromOpportunity}>
                <RotateCcw className="h-4 w-4" />
                Restaurar edital
              </Button>
            ) : null}
            {mode === "free" && opportunities.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                disabled={importingOpportunity}
                onClick={() => {
                  if (opportunities.length === 1) {
                    importOpportunityData(opportunities[0]);
                  } else {
                    setImportingOpportunity(true);
                  }
                }}
              >
                <Download className="h-4 w-4" />
                {importingOpportunity ? "Importando..." : "Importar dados de licitação"}
              </Button>
            ) : null}
            <Button type="button" onClick={saveDraft}>
              <Save className="h-4 w-4" />
              Salvar proposta
            </Button>
          </div>
        </div>

        <div
          className="mt-5 flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3"
          data-proposal-tour="mode"
        >
          <span className="text-xs font-semibold text-muted-foreground">Tipo de proposta:</span>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input
              type="radio"
              name="proposalMode"
              value="free"
              checked={mode === "free"}
              onChange={() => {
                setMode("free");
                setDraft(buildEmptyDraft());
              }}
              className="accent-blue-500"
            />
            Livre
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input
              type="radio"
              name="proposalMode"
              value="bound"
              checked={mode === "bound"}
              disabled={opportunities.length === 0}
              onChange={() => {
                setMode("bound");
                if (selected) setDraft(buildDefaultDraft(selected));
                else setDraft(buildEmptyDraft());
              }}
              className="accent-blue-500"
            />
            Vinculada
          </label>
        </div>

        {importingOpportunity && mode === "free" ? (
          <div className="mt-4 rounded-xl border border-white/10 bg-[#0B1220] p-4">
            <p className="mb-3 text-xs font-semibold text-muted-foreground">Selecione a licitação para importar dados:</p>
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {opportunities.map((item) => (
                <button
                  key={item.analysisId}
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-white/[0.06]"
                  onClick={() => importOpportunityData(item)}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{item.caseName}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.agency}</p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mt-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setImportingOpportunity(false)}
            >
              Cancelar
            </button>
          </div>
        ) : null}

        {mode === "bound" ? (
        <>
        <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(220px,0.5fr)]">
          <Field label="Licitação">
            <select
              value={analysisId}
              onChange={(event) => selectOpportunity(event.target.value)}
              className="h-11 w-full rounded-xl border border-input/90 bg-card px-3.5 text-sm shadow-sm dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              {opportunities.map((item) => (
                <option key={item.analysisId} value={item.analysisId}>
                  {item.caseName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select
              value={draft.status}
              onChange={(event) => updateDraft("status", event.target.value as ProposalStatus)}
              className="h-11 w-full rounded-xl border border-input/90 bg-card px-3.5 text-sm shadow-sm dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              <option value="RASCUNHO">Rascunho</option>
              <option value="EM_REVISAO">Em revisao</option>
              <option value="PRONTA">Pronta</option>
            </select>
          </Field>
        </div>

        {selected ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{selected.agency}</span>
            <span className="h-1 w-1 rounded-full bg-muted-foreground/50" />
            <span>Edital/Pregão: {selected.editalNumber || "Não identificado"}</span>
            <span className="h-1 w-1 rounded-full bg-muted-foreground/50" />
            <span>{formatDateLabel(selected.sessionDate)}</span>
          </div>
        ) : null}
        </>
        ) : null}
      </section>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <MiniStat label="Itens" value={String(draft.items.length)} />
        <MiniStat label="Subtotal" value={formatCurrency(totals.subtotal)} />
        <MiniStat label="Desconto" value={formatCurrency(totals.discount)} />
        <MiniStat label="Total proposta" value={formatCurrency(totals.total)} tone="primary" />
      </div>

      <section className="surface" data-proposal-tour="general-data">
        <EditorSectionHeader
          title="Dados gerais"
          subtitle="Identificação do edital, objeto e condições comerciais."
        />
        <div className="grid gap-3 px-6 py-5 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Numero da proposta">
            <Input
              value={draft.proposalNumber}
              onChange={(event) => updateDraft("proposalNumber", event.target.value)}
            />
          </Field>
          <Field label="Edital/Pregão">
            <Input
              value={draft.editalNumber}
              onChange={(event) => updateDraft("editalNumber", event.target.value)}
            />
          </Field>
          <Field label="Processo">
            <Input
              value={draft.processNumber}
              onChange={(event) => updateDraft("processNumber", event.target.value)}
            />
          </Field>
          <Field label="Modalidade">
            <Input
              value={draft.modality}
              onChange={(event) => updateDraft("modality", event.target.value)}
            />
          </Field>
          <Field label="Órgão destinatário" className="md:col-span-2">
            <Input
              value={draft.recipient}
              onChange={(event) => updateDraft("recipient", event.target.value)}
            />
          </Field>
          <Field label="Validade da proposta">
            <Input
              inputMode="numeric"
              value={draft.validityDays}
              onChange={(event) => updateDraft("validityDays", event.target.value)}
            />
          </Field>
          <Field label="Desconto global (%)">
            <Input
              inputMode="decimal"
              value={draft.globalDiscountPercent}
              onChange={(event) => updateDraft("globalDiscountPercent", event.target.value)}
            />
          </Field>
          <Field label="Objeto" className="md:col-span-2 xl:col-span-4">
            <Textarea
              className="min-h-[96px]"
              value={draft.object}
              onChange={(event) => updateDraft("object", event.target.value)}
            />
          </Field>
          <Field label="Prazo de entrega">
            <Input
              value={draft.deliveryTerm}
              onChange={(event) => updateDraft("deliveryTerm", event.target.value)}
            />
          </Field>
          <Field label="Pagamento">
            <Input
              value={draft.paymentTerms}
              onChange={(event) => updateDraft("paymentTerms", event.target.value)}
            />
          </Field>
          <Field label="Garantia">
            <Input
              value={draft.warranty}
              onChange={(event) => updateDraft("warranty", event.target.value)}
            />
          </Field>
          <Field label="Frete">
            <Input
              value={draft.freightTerms}
              onChange={(event) => updateDraft("freightTerms", event.target.value)}
            />
          </Field>
        </div>
      </section>

      <section className="surface">
        <EditorSectionHeader
          title="Empresa e logo"
          subtitle="Dados que fecham o papel timbrado e a assinatura da proposta."
        />
        <div className="grid gap-3 px-6 py-5 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Razão social" className="md:col-span-2">
            <Input
              value={draft.companyName}
              onChange={(event) => updateDraft("companyName", event.target.value)}
            />
          </Field>
          <Field label="CNPJ">
            <Input
              value={draft.companyCnpj}
              onChange={(event) => updateDraft("companyCnpj", event.target.value)}
            />
          </Field>
          <Field label="Representante">
            <Input
              value={draft.contactName}
              onChange={(event) => updateDraft("contactName", event.target.value)}
            />
          </Field>
          <Field label="Endereco" className="md:col-span-2">
            <Input
              value={draft.companyAddress}
              onChange={(event) => updateDraft("companyAddress", event.target.value)}
            />
          </Field>
          <Field label="Cargo">
            <Input
              value={draft.contactRole}
              onChange={(event) => updateDraft("contactRole", event.target.value)}
            />
          </Field>
          <Field label="Telefone">
            <Input
              value={draft.contactPhone}
              onChange={(event) => updateDraft("contactPhone", event.target.value)}
            />
          </Field>
          <Field label="Email" className="md:col-span-2">
            <Input
              type="email"
              value={draft.contactEmail}
              onChange={(event) => updateDraft("contactEmail", event.target.value)}
            />
          </Field>
          <Field label="Logo da empresa">
            <div className="flex flex-col gap-2">
              <Input
                type="file"
                accept="image/png,image/jpeg,image/jpg"
                onChange={handleLogoUpload}
                disabled={logoUrl ? true : false}
              />
              {logoUrl && (
                <div className="flex items-center gap-2">
                  <img src={logoUrl} alt="Logo" className="h-10 w-20 object-contain" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setLogoUrl(null);
                      updateDraft("companyLogo", null);
                    }}
                  >
                    Remover
                  </Button>
                </div>
              )}
            </div>
          </Field>
        </div>
      </section>

      <section className="surface" data-proposal-tour="items">
        <EditorSectionHeader
          title="Itens da proposta"
          subtitle="Descrição, marca, quantidade e preço por item."
          actions={
            <Button type="button" variant="outline" size="sm" onClick={addItem}>
              <Plus className="h-4 w-4" />
              Adicionar item
            </Button>
          }
        />
        <div className="space-y-3 px-6 py-5">
          {draft.items.length === 0 ? (
            <div className="workspace-note">Nenhum item na proposta.</div>
          ) : (
            draft.items.map((item, index) => {
              const lineTotal = parseDecimal(item.quantity) * parseCurrencyInput(item.unitPrice);

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-border/75 bg-card px-4 py-4 dark:border-border dark:bg-[#111C31]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {item.label || `Item ${index + 1}`}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Total do item: {formatCurrency(lineTotal)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => removeItem(item.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                      Remover
                    </Button>
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <Field label="Codigo / lote">
                      <Input
                        value={item.label}
                        onChange={(event) => updateItem(item.id, { label: event.target.value })}
                      />
                    </Field>
                    <Field label="Quantidade">
                      <Input
                        inputMode="decimal"
                        value={item.quantity}
                        onChange={(event) =>
                          updateItem(item.id, { quantity: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Unidade">
                      <Input
                        value={item.unit}
                        onChange={(event) => updateItem(item.id, { unit: event.target.value })}
                      />
                    </Field>
                    <Field label="Valor unitario">
                      <Input
                        inputMode="decimal"
                        value={item.unitPrice}
                        onChange={(event) =>
                          updateItem(item.id, { unitPrice: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Marca / modelo" className="md:col-span-2">
                      <Input
                        value={item.brandModel}
                        onChange={(event) =>
                          updateItem(item.id, { brandModel: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Descrição" className="md:col-span-2 xl:col-span-4">
                      <Textarea
                        className="min-h-[92px]"
                        value={item.description}
                        onChange={(event) =>
                          updateItem(item.id, { description: event.target.value })
                        }
                      />
                    </Field>
                    <Field label="Observações do item" className="md:col-span-2">
                      <Textarea
                        className="min-h-[92px]"
                        value={item.notes}
                        onChange={(event) => updateItem(item.id, { notes: event.target.value })}
                      />
                    </Field>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>

      <section className="surface">
        <EditorSectionHeader
          title="Declarações e observações"
          subtitle="Texto final que acompanha a proposta."
        />
        <div className="grid gap-3 px-6 py-5 lg:grid-cols-2">
          <Field label="Declarações">
            <Textarea
              className="min-h-[180px]"
              value={draft.declarations}
              onChange={(event) => updateDraft("declarations", event.target.value)}
            />
          </Field>
          <Field label="Observações internas">
            <Textarea
              className="min-h-[180px]"
              value={draft.notes}
              onChange={(event) => updateDraft("notes", event.target.value)}
            />
          </Field>
        </div>
      </section>

      <section className="surface" data-proposal-tour="preview">
        <EditorSectionHeader
          title="Previa da proposta"
          subtitle="Texto consolidado com os campos editados."
          actions={
            <div className="flex flex-wrap gap-2" data-proposal-tour="actions">
              <Button type="button" variant="outline" size="sm" onClick={copyPreview}>
                <Clipboard className="h-4 w-4" />
                Copiar
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={downloadTextFile}>
                <Download className="h-4 w-4" />
                Baixar TXT
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={generatePdf}>
                <FileText className="h-4 w-4" />
                Gerar PDF
              </Button>
              {analysisId ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/opportunities/${analysisId}`} className="gap-2">
                    Abrir licitacao
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : null}
            </div>
          }
        />
        <div className="px-6 py-5">
          <pre className="max-h-[520px] overflow-auto whitespace-pre-wrap rounded-2xl border border-border/75 bg-muted/45 p-4 text-sm leading-7 text-foreground dark:border-border dark:bg-[#111C31]">
            {preview || "Selecione uma licitação para visualizar a proposta."}
          </pre>
        </div>
      </section>

      {message ? (
        <div
          className={
            messageTone === "success"
              ? "flex items-center gap-2 rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
              : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
          }
        >
          {messageTone === "success" ? <CheckCircle2 className="h-4 w-4" /> : null}
          {message}
        </div>
      ) : null}

      {tourOpen && activeTourStep ? (
        <div className="pointer-events-none fixed inset-0 z-[120]">
          <div className="absolute inset-0 bg-slate-950/75" />
          {tourHighlightRect ? (
            <div
              className="absolute rounded-xl border-2 border-blue-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.72)] transition-all"
              style={{
                top: Math.max(tourHighlightRect.top - 6, 0),
                left: Math.max(tourHighlightRect.left - 6, 0),
                width: tourHighlightRect.width + 12,
                height: tourHighlightRect.height + 12
              }}
            />
          ) : null}
          <aside className="pointer-events-auto absolute bottom-4 right-4 w-[min(420px,calc(100vw-2rem))] rounded-2xl border border-blue-300/30 bg-[#0B1728] p-4 shadow-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-200">
              Tour do editor de propostas
            </p>
            <h3 className="mt-2 text-base font-semibold text-foreground">{activeTourStep.title}</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{activeTourStep.description}</p>
            <div className="mt-4 flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                Etapa {tourStepIndex + 1} de {PROPOSAL_TOUR_STEPS.length}
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={completeTour}>
                  Pular
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={tourStepIndex === 0}
                  onClick={() => setTourStepIndex((current) => Math.max(current - 1, 0))}
                >
                  Voltar
                </Button>
                <Button type="button" size="sm" onClick={goToNextTourStep}>
                  {tourStepIndex === PROPOSAL_TOUR_STEPS.length - 1 ? "Concluir" : "Próximo"}
                </Button>
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function buildEmptyDraft(): ProposalDraft {
  return {
    proposalNumber: "",
    status: "RASCUNHO",
    companyLogo: null,
    companyName: "",
    companyCnpj: "",
    companyAddress: "",
    contactName: "",
    contactRole: "",
    contactEmail: "",
    contactPhone: "",
    recipient: "",
    editalNumber: "",
    processNumber: "",
    modality: "",
    object: "",
    validityDays: "60",
    deliveryTerm: "",
    paymentTerms: "",
    warranty: "",
    freightTerms: "",
    globalDiscountPercent: "0",
    declarations: defaultDeclarations,
    notes: "",
    items: [],
    updatedAt: null
  };
}

function buildDefaultDraft(opportunity: ProposalOpportunityOption): ProposalDraft {
  const base = buildEmptyDraft();
  const items = opportunity.items.length > 0 ? opportunity.items : [fallbackItem(opportunity)];
  const onlyItemEstimatedUnitPrice =
    items.length === 1 && opportunity.estimatedTotalValueCents != null
      ? opportunity.estimatedTotalValueCents / 100 / Math.max(items[0].quantity ?? 1, 1)
      : null;

  return {
    ...base,
    proposalNumber: `PROP-${sanitizeShortCode(opportunity.editalNumber || opportunity.caseName)}`,
    recipient: opportunity.agency,
    editalNumber: opportunity.editalNumber,
    object: opportunity.procurementObject ?? opportunity.caseName,
    items: items.map((item, index) => {
      const unitPrice =
        item.suggestedUnitPriceCents != null
          ? item.suggestedUnitPriceCents / 100
          : index === 0
            ? onlyItemEstimatedUnitPrice
            : null;

      return {
        id: item.id || `item-${index + 1}`,
        label: item.label || `Item ${index + 1}`,
        description: item.description,
        quantity: item.quantity != null ? String(item.quantity) : "1",
        unit: item.unit ?? "un",
        unitPrice: unitPrice != null ? formatInputMoney(unitPrice) : "",
        brandModel: "",
        notes: ""
      };
    })
  };
}

function fallbackItem(opportunity: ProposalOpportunityOption): ProposalOpportunityItem {
  return {
    id: "item-1",
    label: "Item 1",
    description: opportunity.procurementObject ?? opportunity.caseName,
    quantity: 1,
    unit: "un",
    suggestedUnitPriceCents: opportunity.estimatedTotalValueCents
  };
}

function loadStoredDraft(analysisId: string) {
  return readStoredDrafts()[analysisId] ?? null;
}

function readStoredDrafts(): StoredDrafts {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as StoredDrafts;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredDrafts(drafts: StoredDrafts) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
}

function calculateTotals(draft: ProposalDraft) {
  const subtotal = draft.items.reduce((sum, item) => {
    return sum + parseDecimal(item.quantity) * parseCurrencyInput(item.unitPrice);
  }, 0);
  const discountRate = Math.min(Math.max(parseDecimal(draft.globalDiscountPercent), 0), 100) / 100;
  const discount = subtotal * discountRate;

  return {
    subtotal,
    discount,
    total: subtotal - discount
  };
}

function buildProposalText(input: {
  draft: ProposalDraft;
  selected: ProposalOpportunityOption;
  totals: ReturnType<typeof calculateTotals>;
}) {
  const { draft, selected, totals } = input;
  const itemLines =
    draft.items.length === 0
      ? ["Sem itens informados."]
      : draft.items.map((item, index) => {
          const quantity = parseDecimal(item.quantity);
          const unitPrice = parseCurrencyInput(item.unitPrice);
          const total = quantity * unitPrice;
          const detailLines = [
            `${index + 1}. ${item.label || `Item ${index + 1}`}`,
            `Descrição: ${item.description || "Não informado"}`,
            `Marca/modelo: ${item.brandModel || "Não informado"}`,
            `Quantidade: ${item.quantity || "0"} ${item.unit || "un"}`,
            `Valor unitario: ${formatCurrency(unitPrice)}`,
            `Valor total: ${formatCurrency(total)}`
          ];

          if (item.notes.trim()) {
            detailLines.push(`Observações: ${item.notes.trim()}`);
          }

          return detailLines.join("\n");
        });

  return [
    "PROPOSTA COMERCIAL",
    "",
    `Número: ${draft.proposalNumber || "Não informado"}`,
    `Status: ${statusLabel(draft.status)}`,
    `Órgão: ${draft.recipient || selected.agency}`,
    `Edital/Pregão: ${draft.editalNumber || selected.editalNumber || "Não identificado"}`,
    `Processo: ${draft.processNumber || "Não informado"}`,
    `Modalidade: ${draft.modality || "Não informado"}`,
    `Sessão: ${formatDateLabel(selected.sessionDate)}`,
    "",
    "PROPONENTE",
    `Razão social: ${draft.companyName || "Não informado"}`,
    `CNPJ: ${draft.companyCnpj || "Não informado"}`,
    `Endereço: ${draft.companyAddress || "Não informado"}`,
    `Representante: ${draft.contactName || "Não informado"}`,
    `Cargo: ${draft.contactRole || "Não informado"}`,
    `Telefone: ${draft.contactPhone || "Não informado"}`,
    `Email: ${draft.contactEmail || "Não informado"}`,
    "",
    "OBJETO",
    draft.object || selected.procurementObject || selected.caseName,
    "",
    "ITENS",
    itemLines.join("\n\n"),
    "",
    "RESUMO FINANCEIRO",
    `Subtotal: ${formatCurrency(totals.subtotal)}`,
    `Desconto global: ${draft.globalDiscountPercent || "0"}% (${formatCurrency(totals.discount)})`,
    `Total da proposta: ${formatCurrency(totals.total)}`,
    "",
    "CONDIÇÕES COMERCIAIS",
    `Validade: ${draft.validityDays || "Não informado"} dias`,
    `Prazo de entrega: ${draft.deliveryTerm || "Não informado"}`,
    `Pagamento: ${draft.paymentTerms || "Não informado"}`,
    `Garantia: ${draft.warranty || "Não informado"}`,
    `Frete: ${draft.freightTerms || "Não informado"}`,
    "",
    "DECLARAÇÕES",
    draft.declarations || "Não informado",
    "",
    "OBSERVAÇÕES",
    draft.notes || "Sem observações adicionais.",
    "",
    "ASSINATURA",
    draft.contactName || "Responsável pela proposta",
    draft.contactRole || ""
  ]
    .filter((line) => line !== null)
    .join("\n");
}

function Field({
  label,
  children,
  className
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`space-y-1 ${className ?? ""}`}>
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground dark:text-[#94A3B8]">
        {label}
      </span>
      {children}
    </label>
  );
}

function EditorSectionHeader({
  title,
  subtitle,
  actions
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 border-b border-border/70 px-6 py-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

function MiniStat({
  label,
  value,
  tone = "default"
}: {
  label: string;
  value: string;
  tone?: "default" | "primary";
}) {
  return (
    <div className="surface px-4 py-3">
      <p className="panel-label">{label}</p>
      <p
        className={`mt-2 text-lg font-semibold ${
          tone === "primary" ? "text-primary" : "text-foreground"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function parseDecimal(value: string) {
  const normalized = value.replace(",", ".").trim();
  if (!normalized) {
    return 0;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function parseCurrencyInput(value: string) {
  const clean = value.replace(/[^\d,.-]/g, "").trim();
  if (!clean) {
    return 0;
  }

  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatInputMoney(value: number) {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatDateLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Data não informada";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function sanitizeShortCode(value: string) {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);

  return slug || "RASCUNHO";
}

function toFileSlug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "proposta";
}

function statusLabel(status: ProposalStatus) {
  if (status === "EM_REVISAO") {
    return "Em revisão";
  }

  if (status === "PRONTA") {
    return "Pronta";
  }

  return "Rascunho";
}
