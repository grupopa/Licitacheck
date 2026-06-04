"use client";

import Image from "next/image";
import Link from "next/link";
import type { MutableRefObject } from "react";
import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  ExternalLink,
  Lightbulb,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatCurrencyBRL } from "@/lib/format";
import { normalizeOpportunityObject } from "@/lib/opportunity-object";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { cn } from "@/lib/utils";

type Profile = {
  id?: string;
  legalName: string;
  cnpj: string;
  address: string;
  phone: string;
  email: string;
  responsibleName: string;
  stateRegistration?: string | null;
  responsibleCpf?: string | null;
  responsibleRg?: string | null;
  responsibleRole?: string | null;
  bankDetails?: string | null;
  bankName?: string | null;
  bankCode?: string | null;
  bankAgency?: string | null;
  bankAccount?: string | null;
  pixKey?: string | null;
  simplesNational?: boolean | null;
  icmsHighlight?: boolean | null;
  defaultValidity: string;
  defaultDeliveryDeadline: string;
  defaultWarranty: string;
  defaultPaymentTerms: string;
  logoUrl?: string | null;
};

type SourceItem = {
  id: string;
  source?: "portal" | "pncp" | "assessment";
  itemNumber: string | null;
  description: string;
  unit: string | null;
  quantity: number | null;
  referenceUnitPriceCents: number | null;
  referenceTotalPriceCents: number | null;
  catser?: string | null;
};

type Proposal = {
  id: string;
  proposalNumber: string;
  status: "DRAFT" | "GENERATED" | "SENT";
  variantName?: string | null;
  baseProposalId?: string | null;
  strategyNotes?: string | null;
  editalCompatibilityMode?: boolean;
  template?: "COMPLETE";
  proposalDate?: string | null;
  biddingIdentityLabel?: string | null;
  biddingModality?: string | null;
  buyingUnit?: string | null;
  location?: string | null;
  pncpControlNumber?: string | null;
  administrativeProcess?: string | null;
  proposalDeadline?: string | null;
  disputeMode?: string | null;
  priceRegistration?: boolean | null;
  estimatedValue?: number | null;
  freight?: string | null;
  deliveryLocation?: string | null;
  contractContact?: string | null;
  customDeclarations?: string[];
  simplesNational?: boolean | null;
  icmsHighlight?: boolean | null;
  validity: string;
  deliveryDeadline: string;
  warranty: string;
  paymentTerms: string;
  observations?: string | null;
  totalValue: number;
  pdfUrl?: string | null;
  items: ProposalItem[];
};

type ProposalItem = {
  id?: string;
  sourceItemId?: string | null;
  itemNumber?: string | null;
  description: string;
  originalDescription?: string | null;
  unit?: string | null;
  quantity: number;
  brand?: string | null;
  model?: string | null;
  unitPrice: number;
  totalPrice: number;
  technicalNotes?: string | null;
  technicalComplement?: string | null;
  isService?: boolean;
};

type Suggestion = {
  sourceItemId: string;
  proposalNumber: string;
  brand?: string | null;
  model?: string | null;
  unitPrice?: number | null;
  description?: string | null;
};

type Workspace = {
  profile: Profile | null;
  proposal: Proposal | null;
  opportunity: {
    id: string;
    caseName: string;
    agency: string;
    editalNumber: string;
    sessionDate: string;
    publicBiddingLabel?: string | null;
    publicBiddingModality?: string | null;
    publicBiddingType?: string | null;
    pncpControlNumber?: string | null;
    pncpVisibleTitle?: string | null;
    pncpEstimatedValue?: number | string | null;
    pncpProposalStartAt?: string | null;
    pncpProposalEndAt?: string | null;
    pncpDisputeMode?: string | null;
    pncpPriceRegistration?: boolean | null;
    pncpBuyerName?: string | null;
    pncpBuyerUnit?: string | null;
    pncpLocation?: string | null;
    sourceReferences?: unknown;
    opportunityAssessment?: { procurementObject?: string | null } | null;
  };
  sourceItems: SourceItem[];
  suggestions?: {
    itemSuggestions?: Suggestion[];
    lastConditions?: {
      validity: string;
      warranty: string;
      paymentTerms: string;
      deliveryDeadline: string;
    } | null;
  };
  itemImportDiagnostics?: {
    sourceUsed: string;
    candidatesFound: number;
    accepted: number;
    rejected: number;
    rejectionReasons: Record<string, number>;
    message?: string;
  };
};

type StepId = "empresa" | "itens" | "condicoes" | "previa" | "pdf";
type Conditions = {
  template: "COMPLETE";
  proposalDate: string;
  biddingIdentityLabel: string;
  biddingModality: string;
  buyingUnit: string;
  location: string;
  pncpControlNumber: string;
  administrativeProcess: string;
  proposalDeadline: string;
  disputeMode: string;
  priceRegistration: "sim" | "nao" | "";
  estimatedValue: string;
  freight: string;
  deliveryLocation: string;
  contractContact: string;
  simplesNational: "sim" | "nao" | "";
  icmsHighlight: "sim" | "nao" | "";
  customDeclarations: string;
  validity: string;
  deliveryDeadline: string;
  warranty: string;
  paymentTerms: string;
  observations: string;
  discountPercent: string;
};

type ValidationGroups = {
  company: string[];
  items: string[];
  conditions: string[];
  values: string[];
};

const STEPS: Array<{ id: StepId; label: string }> = [
  { id: "empresa", label: "Empresa" },
  { id: "itens", label: "Itens" },
  { id: "condicoes", label: "Condições" },
  { id: "previa", label: "Prévia" },
  { id: "pdf", label: "PDF" }
];

const EMPTY_PROFILE: Profile = {
  legalName: "",
  cnpj: "",
  address: "",
  phone: "",
  email: "",
  responsibleName: "",
  stateRegistration: "",
  responsibleCpf: "",
  responsibleRg: "",
  responsibleRole: "Responsável legal",
  bankDetails: "",
  bankName: "",
  bankCode: "",
  bankAgency: "",
  bankAccount: "",
  pixKey: "",
  simplesNational: null,
  icmsHighlight: null,
  defaultValidity: "60 dias",
  defaultDeliveryDeadline: "Conforme edital",
  defaultWarranty: "Conforme edital e legislação aplicável",
  defaultPaymentTerms: "Conforme condições previstas no edital",
  logoUrl: ""
};

const VARIANT_OPTIONS = ["Agressiva", "Segura", "Marca alternativa", "Personalizada"];
const DEFAULT_DECLARATIONS = [
  "Declaro que serão atendidas todas as condições comerciais estabelecidas no edital, termo de referência e seus anexos.",
  "Declaro que nos preços propostos encontram-se incluídos todos os tributos, encargos sociais, trabalhistas, previdenciários, fiscais, comerciais e financeiros, taxas, seguros, frete até o destino e quaisquer outros custos que incidam direta ou indiretamente sobre o fornecimento do objeto.",
  "Declaro que esta proposta foi elaborada de forma independente.",
  "Declaro estar ciente e de acordo com todas as normas e condições da licitação.",
  "Declaro que a empresa cumpre as condições de habilitação exigidas no edital, quando aplicável.",
  "Declaro que a empresa não possui impedimentos para contratar com a Administração Pública, nos termos da legislação aplicável."
];

export function ProposalBuilder({ initialData, opportunityId }: { initialData: Workspace; opportunityId: string }) {
  const [profile, setProfile] = useState<Profile>(initialData.profile ?? EMPTY_PROFILE);
  const [profileSaved, setProfileSaved] = useState(Boolean(initialData.profile));
  const [proposalId, setProposalId] = useState(initialData.proposal?.id ?? null);
  const [proposalNumber, setProposalNumber] = useState(initialData.proposal?.proposalNumber ?? null);
  const [pdfReady, setPdfReady] = useState(Boolean(initialData.proposal?.pdfUrl));
  const [step, setStep] = useState<StepId>(initialData.profile ? "itens" : "empresa");
  const [variantName, setVariantName] = useState(initialData.proposal?.variantName ?? "Segura");
  const [strategyNotes, setStrategyNotes] = useState(initialData.proposal?.strategyNotes ?? "");
  const [editalCompatibilityMode, setEditalCompatibilityMode] = useState(Boolean(initialData.proposal?.editalCompatibilityMode));
  const [duplicateVariantName, setDuplicateVariantName] = useState("Agressiva");
  const [items, setItems] = useState<ProposalItem[]>(() => buildInitialItems(initialData));
  const [conditions, setConditions] = useState<Conditions>({
    template: "COMPLETE",
    proposalDate: initialData.proposal?.proposalDate?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
    biddingIdentityLabel: initialData.proposal?.biddingIdentityLabel ?? initialData.opportunity.publicBiddingLabel ?? initialData.opportunity.editalNumber ?? "Número público da licitação não identificado",
    biddingModality: initialData.proposal?.biddingModality ?? initialData.opportunity.publicBiddingType ?? initialData.opportunity.publicBiddingModality ?? "",
    buyingUnit: initialData.proposal?.buyingUnit ?? initialData.opportunity.pncpBuyerUnit ?? "",
    location: initialData.proposal?.location ?? initialData.opportunity.pncpLocation ?? "",
    pncpControlNumber: initialData.proposal?.pncpControlNumber ?? initialData.opportunity.pncpControlNumber ?? "",
    administrativeProcess: initialData.proposal?.administrativeProcess ?? "",
    proposalDeadline: initialData.proposal?.proposalDeadline?.slice(0, 16) ?? initialData.opportunity.pncpProposalEndAt?.slice(0, 16) ?? "",
    disputeMode: initialData.proposal?.disputeMode ?? initialData.opportunity.pncpDisputeMode ?? "",
    priceRegistration: booleanToDraft(initialData.proposal?.priceRegistration ?? initialData.opportunity.pncpPriceRegistration),
    estimatedValue: initialData.proposal?.estimatedValue ? formatCurrencyInput(initialData.proposal.estimatedValue) : initialData.opportunity.pncpEstimatedValue ? formatCurrencyInput(Number(initialData.opportunity.pncpEstimatedValue) * 100) : "",
    freight: initialData.proposal?.freight ?? "",
    deliveryLocation: initialData.proposal?.deliveryLocation ?? "",
    contractContact: initialData.proposal?.contractContact ?? "",
    simplesNational: booleanToDraft(initialData.proposal?.simplesNational ?? profile.simplesNational),
    icmsHighlight: booleanToDraft(initialData.proposal?.icmsHighlight ?? profile.icmsHighlight),
    customDeclarations: (initialData.proposal?.customDeclarations ?? DEFAULT_DECLARATIONS).join("\n\n"),
    validity: initialData.proposal?.validity ?? initialData.suggestions?.lastConditions?.validity ?? profile.defaultValidity,
    deliveryDeadline: initialData.proposal?.deliveryDeadline ?? initialData.suggestions?.lastConditions?.deliveryDeadline ?? profile.defaultDeliveryDeadline,
    warranty: initialData.proposal?.warranty ?? initialData.suggestions?.lastConditions?.warranty ?? profile.defaultWarranty,
    paymentTerms: initialData.proposal?.paymentTerms ?? initialData.suggestions?.lastConditions?.paymentTerms ?? profile.defaultPaymentTerms,
    observations: initialData.proposal?.observations ?? "",
    discountPercent: ""
  });
  const [saving, setSaving] = useState<"profile" | "profile-load" | "draft" | "pdf" | "duplicate" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalValue = useMemo(() => computeTotalValue(items), [items]);
  const intelligence = useMemo(() => computePricingIntelligence(items), [items]);
  const validation = useMemo(
    () => validateProposal({ profile: profileSaved ? profile : null, items, conditions, totalValue }),
    [conditions, items, profile, profileSaved, totalValue]
  );
  const isReady = Object.values(validation).every((group) => group.length === 0);
  const opportunityObject = normalizeOpportunityObject(
    initialData.opportunity.opportunityAssessment?.procurementObject ?? initialData.opportunity.caseName
  ).clean;

  const saveProfile = async () => {
    setSaving("profile");
    setMessage(null);
    try {
      const response = await fetch("/api/proposals/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile)
      });
      const payload = await readJson(response);
      setProfile(payload.profile);
      setProfileSaved(true);
      setStep("itens");
      setMessage("Dados da empresa salvos.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao salvar empresa.");
    } finally {
      setSaving(null);
    }
  };

  const loadSavedProfile = async () => {
    setSaving("profile-load");
    setMessage(null);
    try {
      const response = await fetch("/api/proposals/profile", { method: "GET" });
      const payload = (await response.json().catch(() => null)) as { profile?: Profile | null; error?: string } | null;

      if (!response.ok || !payload?.profile) {
        setMessage(payload?.error ?? "Nenhum perfil salvo foi encontrado para esta conta.");
        return;
      }

      setProfile({ ...EMPTY_PROFILE, ...payload.profile });
      setProfileSaved(true);
      setMessage("Dados salvos da empresa carregados. Agora é só revisar e preencher os produtos.");
    } catch {
      setMessage("Falha ao carregar os dados salvos da empresa.");
    } finally {
      setSaving(null);
    }
  };

  const saveDraft = async () => {
    setSaving("draft");
    setMessage(null);
    try {
      const proposal = await persistProposal("PUT");
      adoptProposal(proposal);
      setMessage("Rascunho salvo.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao salvar rascunho.");
    } finally {
      setSaving(null);
    }
  };

  const generatePdf = async () => {
    if (saving === "profile") {
      setMessage("Aguarde o salvamento dos dados da empresa antes de gerar o PDF.");
      return;
    }

    if (!isReady) {
      setStep("previa");
      setMessage("A proposta ainda não pode ser gerada.");
      return;
    }

    setSaving("pdf");
    setMessage(null);
    try {
      const proposal = await persistProposal("POST");
      adoptProposal(proposal);
      setPdfReady(true);
      setStep("pdf");
      setMessage("PDF gerado e vinculado à oportunidade.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao gerar PDF.");
    } finally {
      setSaving(null);
    }
  };

  const duplicateProposal = async () => {
    setSaving("duplicate");
    setMessage(null);
    try {
      const response = await fetch(`/api/opportunities/${opportunityId}/proposal/duplicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proposalId,
          variantName: duplicateVariantName,
          strategyNotes,
          draft: buildProposalPayload(proposalId, conditions, items, variantName, strategyNotes, editalCompatibilityMode)
        })
      });
      const payload = await readJson(response);
      adoptProposal(payload.proposal as Proposal);
      setVariantName(payload.proposal.variantName ?? duplicateVariantName);
      setPdfReady(false);
      setMessage("Versão duplicada como rascunho.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao duplicar proposta.");
    } finally {
      setSaving(null);
    }
  };

  const persistProposal = async (method: "PUT" | "POST") => {
    const endpoint = method === "PUT" ? `/api/opportunities/${opportunityId}/proposal` : `/api/opportunities/${opportunityId}/proposal/generate`;
    const response = await fetch(endpoint, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildProposalPayload(proposalId, conditions, items, variantName, strategyNotes, editalCompatibilityMode))
    });
    const payload = await readJson(response);
    return payload.proposal as Proposal;
  };

  const adoptProposal = (proposal: Proposal) => {
    setProposalId(proposal.id);
    setProposalNumber(proposal.proposalNumber);
    setPdfReady(Boolean(proposal.pdfUrl));
  };

  const downloadPdf = async () => {
    if (!proposalId) return;

    setMessage(null);
    try {
      const response = await fetch(`/api/proposals/download/${proposalId}?v=${Date.now()}`, {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error ?? "Falha ao baixar PDF.");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${proposalNumber ?? "proposta"}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao baixar PDF.");
    }
  };

  return (
    <div className="min-h-[calc(100vh-74px)] bg-[#070B14] px-4 py-5 text-muted-foreground sm:px-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <Header
          opportunity={initialData.opportunity}
          saving={saving}
          onEditCompany={() => setStep("empresa")}
          onSaveDraft={saveDraft}
          onGeneratePdf={generatePdf}
        />

        <nav className="grid gap-2 rounded-2xl border border-white/10 bg-[#0B1220] p-2 sm:grid-cols-5">
          {STEPS.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={cn("flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors", step === item.id ? "bg-blue-600 text-foreground" : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground")}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-xs">{index + 1}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <PncpStatusNotice workspace={initialData} />
        {message ? <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-muted-foreground">{message}</div> : null}

        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
          <main className="min-w-0">
            {step === "empresa" ? <CompanyStep profile={profile} saving={saving === "profile"} loadingSaved={saving === "profile-load"} fileInputRef={fileInputRef} onChange={setProfile} onLogoUpload={(logoUrl) => setProfile((current) => ({ ...current, logoUrl }))} onLoadSaved={loadSavedProfile} onSave={saveProfile} onMessage={setMessage} /> : null}
            {step === "itens" ? <ItemsStep items={items} sourceItems={initialData.sourceItems} importDiagnostics={initialData.itemImportDiagnostics} suggestions={initialData.suggestions?.itemSuggestions ?? []} editalCompatibilityMode={editalCompatibilityMode} onChange={setItems} onMessage={setMessage} /> : null}
            {step === "condicoes" ? <ConditionsStep conditions={conditions} onChange={setConditions} variantName={variantName} strategyNotes={strategyNotes} duplicateVariantName={duplicateVariantName} editalCompatibilityMode={editalCompatibilityMode} savingDuplicate={saving === "duplicate"} onVariantChange={setVariantName} onStrategyNotesChange={setStrategyNotes} onDuplicateVariantChange={setDuplicateVariantName} onDuplicate={duplicateProposal} onCompatibilityChange={setEditalCompatibilityMode} /> : null}
            {step === "previa" ? <PreviewStep profile={profile} opportunityObject={opportunityObject} opportunity={initialData.opportunity} proposalNumber={proposalNumber} variantName={variantName} conditions={conditions} items={items} totalValue={totalValue} validation={validation} editalCompatibilityMode={editalCompatibilityMode} /> : null}
            {step === "pdf" ? <PdfStep proposalNumber={proposalNumber} pdfReady={pdfReady} saving={saving === "pdf"} validation={validation} onGenerate={generatePdf} onDownloadPdf={downloadPdf} onCopyText={() => copyProposalTextToClipboard(proposalNumber, items, conditions, totalValue, variantName)} onDownloadTxt={() => downloadProposalTxt(proposalNumber, items, conditions, totalValue, variantName)} /> : null}
          </main>

          <aside className="min-w-0 space-y-4">
            <StrategySummary proposalNumber={proposalNumber} variantName={variantName} profileSaved={profileSaved} pdfReady={pdfReady} itemCount={items.length} totalValue={totalValue} />
            <ReadinessPanel validation={validation} />
            <PricingIntelligencePanel intelligence={intelligence} />
          </aside>
        </div>
      </div>
    </div>
  );
}

function Header({ opportunity, saving, onEditCompany, onSaveDraft, onGeneratePdf }: { opportunity: Workspace["opportunity"]; saving: "profile" | "profile-load" | "draft" | "pdf" | "duplicate" | null; onEditCompany: () => void; onSaveDraft: () => void; onGeneratePdf: () => void }) {
  const displaySessionDate = resolveOpportunityDisplaySessionDate(opportunity);
  const biddingLabel = opportunity.publicBiddingLabel ?? opportunity.editalNumber ?? "Número público da licitação não identificado";
  const busy = saving !== null;

  return (
    <header className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Assistente estratégico de proposta</h1>
        <p className="mt-1 max-w-4xl text-sm leading-6 text-muted-foreground">
          {opportunity.pncpBuyerName ?? opportunity.agency} | {biddingLabel} | Sessão {displaySessionDate}
        </p>
        {opportunity.pncpControlNumber ? <p className="mt-1 text-xs text-muted-foreground">ID PNCP: {opportunity.pncpControlNumber}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="h-10 rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]">
          <Link href="/opportunities" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </Link>
        </Button>
        <Button type="button" variant="outline" onClick={onEditCompany} className="h-10 rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]">
          <Pencil className="mr-2 h-4 w-4" />
          Editar dados da empresa
        </Button>
        <Button type="button" disabled={busy} onClick={onSaveDraft} className="h-10 rounded-xl bg-slate-700 text-foreground hover:bg-slate-600">
          {saving === "draft" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Salvar como rascunho
        </Button>
        <Button type="button" disabled={busy} onClick={onGeneratePdf} className="h-10 rounded-xl bg-blue-600 text-foreground hover:bg-blue-500">
          {saving === "pdf" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
          Gerar PDF
        </Button>
      </div>
    </header>
  );
}

function CompanyStep({ profile, saving, loadingSaved, fileInputRef, onChange, onLogoUpload, onLoadSaved, onSave, onMessage }: { profile: Profile; saving: boolean; loadingSaved: boolean; fileInputRef: MutableRefObject<HTMLInputElement | null>; onChange: (profile: Profile) => void; onLogoUpload: (logoUrl: string) => void; onLoadSaved: () => void; onSave: () => void; onMessage: (message: string | null) => void }) {
  const setField = (field: keyof Profile, value: string) => onChange({ ...profile, [field]: value });
  return (
    <section className="rounded-2xl border border-white/10 bg-[#0B1220] p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-300">Empresa</p>
          <h2 className="mt-2 text-xl font-semibold text-foreground">Dados para propostas</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={onLoadSaved} disabled={loadingSaved} className="rounded-xl border-blue-300/40 bg-blue-500/10 text-blue-100 hover:bg-blue-500/20">
            {loadingSaved ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            Usar dados salvos
          </Button>
          <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} className="rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]">
            <Upload className="mr-2 h-4 w-4" />
            Logo
          </Button>
        </div>
      </div>
      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const maxSizeBytes = 2 * 1024 * 1024; // 2 MB
        if (file.size > maxSizeBytes) {
          onMessage("A imagem do logo deve ter no máximo 2 MB.");
          event.target.value = "";
          return;
        }
        const reader = new FileReader();
        reader.onload = () => onLogoUpload(String(reader.result ?? ""));
        reader.readAsDataURL(file);
      }} />
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <Field label="Razão social" value={profile.legalName} onChange={(value) => setField("legalName", value)} />
        <Field label="CNPJ" value={profile.cnpj} onChange={(value) => setField("cnpj", value)} />
        <Field label="Inscrição estadual" value={profile.stateRegistration ?? ""} onChange={(value) => setField("stateRegistration", value)} />
        <Field label="Endereço" value={profile.address} onChange={(value) => setField("address", value)} wide />
        <Field label="Telefone" value={profile.phone} onChange={(value) => setField("phone", value)} />
        <Field label="E-mail" value={profile.email} onChange={(value) => setField("email", value)} />
        <Field label="Responsável" value={profile.responsibleName} onChange={(value) => setField("responsibleName", value)} />
        <Field label="CPF do responsável" value={profile.responsibleCpf ?? ""} onChange={(value) => setField("responsibleCpf", value)} />
        <Field label="RG do responsável" value={profile.responsibleRg ?? ""} onChange={(value) => setField("responsibleRg", value)} />
        <Field label="Cargo/função" value={profile.responsibleRole ?? ""} onChange={(value) => setField("responsibleRole", value)} />
        <Field label="Validade padrão" value={profile.defaultValidity} onChange={(value) => setField("defaultValidity", value)} />
        <Field label="Prazo de entrega padrão" value={profile.defaultDeliveryDeadline} onChange={(value) => setField("defaultDeliveryDeadline", value)} />
        <Field label="Garantia padrão" value={profile.defaultWarranty} onChange={(value) => setField("defaultWarranty", value)} />
        <Field label="Condições de pagamento padrão" value={profile.defaultPaymentTerms} onChange={(value) => setField("defaultPaymentTerms", value)} />
        <Field label="Dados bancários" value={profile.bankDetails ?? ""} onChange={(value) => setField("bankDetails", value)} wide textarea />
        <Field label="Banco" value={profile.bankName ?? ""} onChange={(value) => setField("bankName", value)} />
        <Field label="Código do banco" value={profile.bankCode ?? ""} onChange={(value) => setField("bankCode", value)} />
        <Field label="Agência" value={profile.bankAgency ?? ""} onChange={(value) => setField("bankAgency", value)} />
        <Field label="Conta corrente" value={profile.bankAccount ?? ""} onChange={(value) => setField("bankAccount", value)} />
        <Field label="Chave Pix" value={profile.pixKey ?? ""} onChange={(value) => setField("pixKey", value)} />
      </div>
      <div className="mt-5 flex justify-end">
        <Button type="button" disabled={saving} onClick={onSave} className="rounded-xl bg-blue-600 text-foreground hover:bg-blue-500">
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
          Salvar empresa
        </Button>
      </div>
    </section>
  );
}

function ItemsStep({ items, sourceItems, importDiagnostics, suggestions, editalCompatibilityMode, onChange, onMessage }: { items: ProposalItem[]; sourceItems: SourceItem[]; importDiagnostics?: Workspace["itemImportDiagnostics"]; suggestions: Suggestion[]; editalCompatibilityMode: boolean; onChange: (items: ProposalItem[]) => void; onMessage: (message: string | null) => void }) {
  const updateItem = (index: number, patch: Partial<ProposalItem>) => {
    onChange(items.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const next = { ...item, ...patch };
      return { ...next, totalPrice: computeTotal(next.quantity, next.unitPrice) };
    }));
  };
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-700 dark:text-blue-300">Itens</p>
          <h2 className="mt-2 text-xl font-semibold text-foreground">Itens, marcas e preços</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {sourceItems.length > 0 ? (
            <Button type="button" onClick={() => onChange(buildItemsFromSourceItems(sourceItems))} className="rounded-xl border border-blue-300 bg-blue-100 text-blue-900 hover:bg-blue-200 dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-100 dark:hover:bg-blue-500/20">
              <FileText className="mr-2 h-4 w-4" />
              Usar itens do PNCP
            </Button>
          ) : null}
          <Button type="button" onClick={() => onChange([...items, { itemNumber: String(items.length + 1), description: "", originalDescription: "", unit: "UN", quantity: 1, brand: "", model: "", unitPrice: 0, totalPrice: 0, technicalNotes: "", technicalComplement: "", isService: false }])} className="rounded-xl bg-blue-600 text-foreground hover:bg-blue-500">
            <Plus className="mr-2 h-4 w-4" />
            Adicionar item
          </Button>
        </div>
      </div>
      {editalCompatibilityMode ? (
        <div className="rounded-2xl border border-blue-300 bg-blue-100 px-4 py-3 text-sm leading-6 text-blue-900 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-100">
          A descrição do edital será preservada para reduzir risco de divergência na proposta.
        </div>
      ) : null}
      {importDiagnostics?.message ? (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-sm leading-6 text-amber-100">
          {importDiagnostics.message}
        </div>
      ) : null}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#0B1220] p-8 text-center text-sm text-muted-foreground">
          {sourceItems.length > 0 ? "Itens estruturados do PNCP encontrados. Clique em Usar itens do PNCP para preencher a proposta." : importDiagnostics?.message ?? "Nenhum item estruturado foi encontrado no PNCP. Adicione manualmente os itens da proposta."}
        </div>
      ) : null}
      {items.map((item, index) => {
        const suggestion = suggestions.find((candidate) => candidate.sourceItemId === item.sourceItemId);
        const participation = computeTotalValue(items) > 0 ? Math.round((computeTotal(item.quantity, item.unitPrice) / computeTotalValue(items)) * 100) : 0;
        return (
          <div key={`${item.sourceItemId ?? "manual"}-${index}`} className="rounded-2xl border border-white/10 bg-[#0B1220] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded-full bg-white/10 px-2 py-1">Participação {participation}%</span>
                {item.isService ? <span className="rounded-full bg-emerald-500/15 px-2 py-1 text-emerald-200">Serviço</span> : <span className="rounded-full bg-blue-100 px-2 py-1 text-blue-900 dark:bg-blue-500/15 dark:text-blue-200">Produto</span>}
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <input type="checkbox" checked={Boolean(item.isService)} onChange={(event) => updateItem(index, { isService: event.target.checked })} />
                Item de serviço
              </label>
            </div>
            {suggestion ? <SuggestionBox suggestion={suggestion} onApply={() => updateItem(index, { brand: suggestion.brand ?? "", model: suggestion.model ?? "", unitPrice: suggestion.unitPrice ?? item.unitPrice })} /> : null}
            <div className="grid gap-3 md:grid-cols-[72px_minmax(200px,1.8fr)_72px_88px_minmax(100px,1fr)_minmax(100px,1fr)_minmax(110px,1fr)_minmax(120px,1fr)_40px]">
              <Field label="Item" value={item.itemNumber ?? ""} onChange={(value) => updateItem(index, { itemNumber: value })} />
              <Field label={editalCompatibilityMode ? "Descrição protegida" : "Descrição / serviço"} value={editalCompatibilityMode ? item.originalDescription || item.description : item.description} onChange={(value) => updateItem(index, { description: value, originalDescription: item.originalDescription || value })} disabled={editalCompatibilityMode && Boolean(item.originalDescription || item.description)} icon={editalCompatibilityMode ? Lock : undefined} textarea />
              <Field label="Un." value={item.unit ?? ""} onChange={(value) => updateItem(index, { unit: value })} />
              <NumberField label="Qtd." value={item.quantity} onChange={(value) => updateItem(index, { quantity: value })} />
              <Field label="Marca" value={item.brand ?? ""} onChange={(value) => updateItem(index, { brand: value })} />
              <Field label="Modelo" value={item.model ?? ""} onChange={(value) => updateItem(index, { model: value })} />
              <MoneyField label="Unitário" value={item.unitPrice} onChange={(value) => updateItem(index, { unitPrice: value })} />
              <div>
                <p className="mb-2 text-xs font-semibold text-muted-foreground">Total</p>
                <div className="flex h-10 items-center rounded-xl border border-white/10 bg-black/20 px-3 text-sm font-semibold text-foreground">{formatCurrencyBRL(computeTotal(item.quantity, item.unitPrice))}</div>
              </div>
              <button type="button" onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))} className="mt-7 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-200" aria-label="Remover item">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <ItemAlerts item={item} participation={participation} />
          </div>
        );
      })}
    </section>
  );
}

function SuggestionBox({ suggestion, onApply }: { suggestion: Suggestion; onApply: () => void }) {
  return (
    <div className="mb-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-sm text-emerald-50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">Sugestão baseada em proposta anterior</p>
          <p className="mt-1 text-xs text-emerald-100/80">
            {suggestion.proposalNumber} | Marca: {suggestion.brand ?? "-"} | Modelo: {suggestion.model ?? "-"} | Unitário: {formatCurrencyBRL(suggestion.unitPrice ?? 0)}
          </p>
        </div>
        <Button type="button" onClick={onApply} className="h-9 rounded-xl bg-emerald-600 text-foreground hover:bg-emerald-500">Aplicar sugestão</Button>
      </div>
    </div>
  );
}

function ConditionsStep(props: {
  conditions: Conditions;
  onChange: (conditions: Conditions) => void;
  variantName: string;
  strategyNotes: string;
  duplicateVariantName: string;
  editalCompatibilityMode: boolean;
  savingDuplicate: boolean;
  onVariantChange: (value: string) => void;
  onStrategyNotesChange: (value: string) => void;
  onDuplicateVariantChange: (value: string) => void;
  onDuplicate: () => void;
  onCompatibilityChange: (value: boolean) => void;
}) {
  const setField = (field: keyof Conditions, value: string) => props.onChange({ ...props.conditions, [field]: value });
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-white/10 bg-[#0B1220] p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-300">Estratégia da proposta</p>
        <h2 className="mt-2 text-xl font-semibold text-foreground">Versões e posicionamento</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label>
            <span className="mb-2 block text-xs font-semibold text-muted-foreground">Nome da versão</span>
            <select value={props.variantName} onChange={(event) => props.onVariantChange(event.target.value)} className="h-10 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-foreground outline-none focus:border-blue-400/60">
              {VARIANT_OPTIONS.map((option) => <option key={option} value={option} className="bg-[#0B1220]">{option}</option>)}
            </select>
          </label>
          <label>
            <span className="mb-2 block text-xs font-semibold text-muted-foreground">Duplicar como</span>
            <select value={props.duplicateVariantName} onChange={(event) => props.onDuplicateVariantChange(event.target.value)} className="h-10 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-foreground outline-none focus:border-blue-400/60">
              {VARIANT_OPTIONS.map((option) => <option key={option} value={option} className="bg-[#0B1220]">{option}</option>)}
            </select>
          </label>
          <Field label="Observações estratégicas" value={props.strategyNotes} onChange={props.onStrategyNotesChange} wide textarea placeholder="Ex.: Versão segura com margem preservada." />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/20 p-3">
          <label className="flex items-center gap-3 text-sm font-semibold text-foreground">
            <input type="checkbox" checked={props.editalCompatibilityMode} onChange={(event) => props.onCompatibilityChange(event.target.checked)} />
            Usar descrição conforme edital
          </label>
          <Button type="button" disabled={props.savingDuplicate} onClick={props.onDuplicate} className="rounded-xl bg-slate-700 text-foreground hover:bg-slate-600">
            {props.savingDuplicate ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Copy className="mr-2 h-4 w-4" />}
            Duplicar proposta
          </Button>
        </div>
      </div>
      <div className="rounded-2xl border border-white/10 bg-[#0B1220] p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-300">Condições comerciais</p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">
            <span className="block text-xs font-semibold text-muted-foreground">Modelo da proposta</span>
            <p className="mt-1 text-sm font-semibold text-foreground">Completo/Padrão Licitação</p>
          </div>
          <Field label="Data da proposta" value={props.conditions.proposalDate} onChange={(value) => setField("proposalDate", value)} />
          <Field label="Licitação" value={props.conditions.biddingIdentityLabel} onChange={(value) => setField("biddingIdentityLabel", value)} />
          <Field label="Modalidade" value={props.conditions.biddingModality} onChange={(value) => setField("biddingModality", value)} />
          <Field label="Validade" value={props.conditions.validity} onChange={(value) => setField("validity", value)} />
          <Field label="Prazo de entrega" value={props.conditions.deliveryDeadline} onChange={(value) => setField("deliveryDeadline", value)} />
          <Field label="Garantia" value={props.conditions.warranty} onChange={(value) => setField("warranty", value)} />
          <Field label="Pagamento" value={props.conditions.paymentTerms} onChange={(value) => setField("paymentTerms", value)} />
          <Field label="Desconto global (%)" value={props.conditions.discountPercent} onChange={(value) => setField("discountPercent", value)} placeholder="5" />
          <Field label="Frete" value={props.conditions.freight} onChange={(value) => setField("freight", value)} />
          <Field label="Local de entrega/execução" value={props.conditions.deliveryLocation} onChange={(value) => setField("deliveryLocation", value)} />
          <Field label="Observações públicas" value={props.conditions.observations} onChange={(value) => setField("observations", value)} wide textarea />
        </div>
        <div className="mt-6 grid gap-4 border-t border-white/10 pt-5 md:grid-cols-2">
          <Field label="Unidade compradora" value={props.conditions.buyingUnit} onChange={(value) => setField("buyingUnit", value)} />
          <Field label="Local" value={props.conditions.location} onChange={(value) => setField("location", value)} />
          <Field label="ID PNCP" value={props.conditions.pncpControlNumber} onChange={(value) => setField("pncpControlNumber", value)} />
          <Field label="Processo administrativo" value={props.conditions.administrativeProcess} onChange={(value) => setField("administrativeProcess", value)} />
          <Field label="Data final de propostas" value={props.conditions.proposalDeadline} onChange={(value) => setField("proposalDeadline", value)} />
          <Field label="Modo de disputa" value={props.conditions.disputeMode} onChange={(value) => setField("disputeMode", value)} />
          <Field label="Valor estimado da compra" value={props.conditions.estimatedValue} onChange={(value) => setField("estimatedValue", value)} />
          <Field label="Contato para contrato/assinatura" value={props.conditions.contractContact} onChange={(value) => setField("contractContact", value)} />
          <TriStateField label="Registro de preço" value={props.conditions.priceRegistration} onChange={(value) => setField("priceRegistration", value)} />
          <TriStateField label="Optante pelo Simples Nacional" value={props.conditions.simplesNational} onChange={(value) => setField("simplesNational", value)} />
          <TriStateField label="Destaque de ICMS" value={props.conditions.icmsHighlight} onChange={(value) => setField("icmsHighlight", value)} />
          <Field label="Declarações" value={props.conditions.customDeclarations} onChange={(value) => setField("customDeclarations", value)} wide textarea />
        </div>
      </div>
    </section>
  );
}

function PreviewStep(props: { profile: Profile; opportunityObject: string; opportunity: Workspace["opportunity"]; proposalNumber: string | null; variantName: string; conditions: Conditions; items: ProposalItem[]; totalValue: number; validation: ValidationGroups; editalCompatibilityMode: boolean }) {
  return (
    <section className="space-y-4">
      <ReadinessPanel validation={props.validation} />
      <div className="rounded-2xl border border-white/10 bg-[#0B1220] p-4">
        <div className="rounded-xl bg-white p-6 text-foreground">
          <div className="flex items-start justify-between gap-5 border-b border-slate-200 pb-5">
            <div className="flex items-start gap-4">
              {props.profile.logoUrl ? (
                <Image
                  src={props.profile.logoUrl}
                  alt=""
                  width={96}
                  height={56}
                  className="h-14 w-24 rounded object-contain"
                  unoptimized
                />
              ) : <div className="flex h-14 w-24 items-center justify-center rounded bg-slate-100 text-muted-foreground"><Building2 className="h-6 w-6" /></div>}
              <div>
                <h2 className="text-lg font-bold">{props.profile.legalName || "Empresa"}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{props.profile.cnpj}</p>
                <p className="text-sm text-muted-foreground">{props.profile.address}</p>
              </div>
            </div>
            <div className="text-right text-sm text-muted-foreground">
              <p className="font-semibold text-card-foreground">{props.proposalNumber ?? "Rascunho"}</p>
              <p>{props.variantName}</p>
              <p>Modelo Completo/Padrão Licitação</p>
            </div>
          </div>
          <h1 className="mt-6 text-xl font-bold">Proposta comercial</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{props.conditions.biddingIdentityLabel || props.opportunity.publicBiddingLabel || "Número público não identificado"} | {props.opportunity.pncpBuyerName ?? props.opportunity.agency}</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{props.opportunityObject}</p>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead><tr className="bg-slate-900 text-left text-foreground">{["Item", "Descrição", "Qtd.", "Un.", "Marca", "Modelo", "Unitário", "Total"].map((label) => <th key={label} className="px-3 py-2 font-semibold">{label}</th>)}</tr></thead>
              <tbody>
                {props.items.map((item, index) => (
                  <tr key={index} className="border-b border-slate-200 align-top">
                    <td className="px-3 py-2">{item.itemNumber}</td>
                    <td className="px-3 py-2">
                      <p>{props.editalCompatibilityMode ? item.originalDescription || item.description : item.description}</p>
                      {item.technicalComplement ? <p className="mt-1 text-xs text-muted-foreground">{item.technicalComplement}</p> : null}
                    </td>
                    <td className="px-3 py-2">{item.quantity}</td>
                    <td className="px-3 py-2">{item.unit}</td>
                    <td className="px-3 py-2">{item.brand || "-"}</td>
                    <td className="px-3 py-2">{item.model || "-"}</td>
                    <td className="px-3 py-2">{formatCurrencyBRL(item.unitPrice)}</td>
                    <td className="px-3 py-2 font-semibold">{formatCurrencyBRL(computeTotal(item.quantity, item.unitPrice))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 text-right text-xl font-bold">{formatCurrencyBRL(props.totalValue)}</div>
        </div>
      </div>
    </section>
  );
}

function PdfStep({ proposalNumber, pdfReady, saving, validation, onGenerate, onDownloadPdf, onCopyText, onDownloadTxt }: { proposalNumber: string | null; pdfReady: boolean; saving: boolean; validation: ValidationGroups; onGenerate: () => void; onDownloadPdf: () => void; onCopyText: () => void; onDownloadTxt: () => void }) {
  const ready = Object.values(validation).every((group) => group.length === 0);
  return (
    <section className="space-y-4">
      <ReadinessPanel validation={validation} />
      <div className="rounded-2xl border border-white/10 bg-[#0B1220] p-8 text-center">
        <FileText className="mx-auto h-10 w-10 text-blue-300" />
        <h2 className="mt-4 text-xl font-semibold text-foreground">{pdfReady ? "PDF pronto" : "PDF ainda não gerado"}</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground">{pdfReady ? `A proposta ${proposalNumber ?? ""} foi salva e pode ser baixada novamente a qualquer momento.` : "Gere o PDF profissional somente depois que a proposta estiver pronta."}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button type="button" disabled={saving || !ready} onClick={onGenerate} className="rounded-xl bg-blue-600 text-foreground hover:bg-blue-500 disabled:opacity-50">
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
            Gerar PDF
          </Button>
          {pdfReady ? <Button type="button" variant="outline" className="rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]" onClick={onDownloadPdf}><Download className="mr-2 h-4 w-4" />Baixar PDF</Button> : null}
          {pdfReady ? <Button type="button" variant="outline" className="rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]" onClick={onDownloadPdf}><Download className="mr-2 h-4 w-4" />Baixar para assinar no Adobe</Button> : null}
          {pdfReady ? <Button asChild variant="outline" className="rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]"><a href="https://assinador.iti.br/" target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Assinar no Gov.br</a></Button> : null}
          <Button type="button" variant="outline" className="rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]" onClick={onCopyText}><Copy className="mr-2 h-4 w-4" />Copiar texto</Button>
          <Button type="button" variant="outline" className="rounded-xl border-white/10 bg-white/[0.03] text-muted-foreground hover:bg-white/[0.08]" onClick={onDownloadTxt}><FileDown className="mr-2 h-4 w-4" />Baixar TXT</Button>
        </div>
      </div>
    </section>
  );
}

function StrategySummary({ proposalNumber, variantName, profileSaved, pdfReady, itemCount, totalValue }: { proposalNumber: string | null; variantName: string; profileSaved: boolean; pdfReady: boolean; itemCount: number; totalValue: number }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-[#0B1220] p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-300">Resumo</p>
      <h2 className="mt-2 text-lg font-semibold text-foreground">{proposalNumber ?? "Nova proposta"}</h2>
      <div className="mt-4 space-y-3 text-sm">
        <SummaryLine label="Versão" value={variantName || "Sem versão"} />
        <SummaryLine label="Itens" value={String(itemCount)} />
        <SummaryLine label="Total" value={formatCurrencyBRL(totalValue)} />
        <SummaryLine label="Empresa" value={profileSaved ? "Cadastro salvo" : "Cadastro pendente"} />
        <SummaryLine label="PDF" value={pdfReady ? "Gerado" : "Pendente"} />
      </div>
    </section>
  );
}

function ReadinessPanel({ validation }: { validation: ValidationGroups }) {
  const ready = Object.values(validation).every((group) => group.length === 0);
  const groups = [
    ["Dados da empresa", validation.company],
    ["Itens", validation.items],
    ["Condições comerciais", validation.conditions],
    ["Valores", validation.values]
  ] as const;
  return (
    <section className={cn("rounded-2xl border p-4", ready ? "border-emerald-400/25 bg-emerald-500/10" : "border-amber-400/25 bg-amber-500/10")}>
      <div className="flex items-center gap-2">
        {ready ? <ShieldCheck className="h-5 w-5 text-emerald-300" /> : <AlertCircle className="h-5 w-5 text-amber-300" />}
        <h3 className="font-semibold text-foreground">{ready ? "Pronto para gerar PDF" : "Corrija antes de gerar"}</h3>
      </div>
      {!ready ? <p className="mt-2 text-sm text-amber-100">A proposta ainda não pode ser gerada.</p> : null}
      {!ready ? (
        <div className="mt-4 space-y-3">
          {groups.filter(([, issues]) => issues.length > 0).map(([label, issues]) => (
            <div key={label}>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</p>
              <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                {issues.map((issue) => <li key={issue}>- {issue}</li>)}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function PricingIntelligencePanel({ intelligence }: { intelligence: ReturnType<typeof computePricingIntelligence> }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-[#0B1220] p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-300">Inteligência interna</p>
      <div className="mt-4 grid gap-2">
        <Metric label="Valor total" value={formatCurrencyBRL(intelligence.total)} />
        <Metric label="Maior item" value={intelligence.highest ? formatCurrencyBRL(intelligence.highest.total) : "-"} />
        <Metric label="Itens sem marca" value={String(intelligence.withoutBrand)} />
        <Metric label="Itens sem modelo" value={String(intelligence.withoutModel)} />
        <Metric label="Média por item" value={formatCurrencyBRL(intelligence.average)} />
      </div>
      {intelligence.alerts.length > 0 ? (
        <div className="mt-4 space-y-2">
          {intelligence.alerts.map((alert) => <div key={alert} className="rounded-xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">{alert}</div>)}
        </div>
      ) : null}
    </section>
  );
}

function ItemAlerts({ item, participation }: { item: ProposalItem; participation: number }) {
  const alerts = [];
  if (participation > 50) alerts.push("Este item representa mais de 50% do valor total da proposta.");
  if (alerts.length === 0) return null;
  return <div className="mt-3 flex flex-wrap gap-2">{alerts.map((alert) => <span key={alert} className="rounded-full border border-amber-400/20 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-100">{alert}</span>)}</div>;
}

function Field({ label, value, onChange, wide = false, textarea = false, disabled = false, icon: Icon, placeholder }: { label: string; value: string; onChange: (value: string) => void; wide?: boolean; textarea?: boolean; disabled?: boolean; icon?: typeof Lock; placeholder?: string }) {
  return (
    <label className={cn("block", wide && "md:col-span-2")}>
      <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">{Icon ? <Icon className="h-3.5 w-3.5" /> : null}{label}</span>
      {textarea ? <textarea value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} placeholder={placeholder} rows={3} className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-blue-400/60 disabled:cursor-not-allowed disabled:opacity-70" /> : <input value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} placeholder={placeholder} className="h-10 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-blue-400/60 disabled:cursor-not-allowed disabled:opacity-70" />}
    </label>
  );
}

function PncpStatusNotice({ workspace }: { workspace: Workspace }) {
  const hasPncpItems = workspace.sourceItems.some((item) => item.source === "pncp" || item.source === "portal");
  const modality = workspace.opportunity.publicBiddingType ?? workspace.opportunity.publicBiddingModality;
  return (
    <div className="rounded-2xl border border-blue-300 bg-blue-100 px-4 py-3 text-sm leading-6 text-blue-900 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-50">
      {hasPncpItems
        ? "Itens e dados da licitação carregados automaticamente do PNCP. Revise os valores ofertados, marca e modelo antes de gerar a proposta."
        : "Não encontramos itens estruturados no PNCP para esta contratação. Você pode preencher manualmente ou tentar importar dos anexos."}
      {!workspace.opportunity.publicBiddingLabel ? (
        <span className="block text-blue-800 dark:text-blue-100/80">Número público da licitação não identificado. O ID PNCP foi mantido como referência.</span>
      ) : null}
      {modality ? <span className="block text-blue-800 dark:text-blue-100/80">Modalidade identificada: {modality}</span> : null}
    </div>
  );
}

function TriStateField({ label, value, onChange }: { label: string; value: "sim" | "nao" | ""; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-semibold text-muted-foreground">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-foreground outline-none focus:border-blue-400/60">
        <option value="" className="bg-[#0B1220]">Não informado</option>
        <option value="sim" className="bg-[#0B1220]">Sim</option>
        <option value="nao" className="bg-[#0B1220]">Não</option>
      </select>
    </label>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="block"><span className="mb-2 block text-xs font-semibold text-muted-foreground">{label}</span><input type="number" min="0" step="0.01" value={value} onChange={(event) => onChange(Number(event.target.value))} className="h-10 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-foreground outline-none focus:border-blue-400/60" /></label>;
}

function MoneyField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState(formatCurrencyInput(value));
  const [focused, setFocused] = useState(false);
  const displayValue = focused ? draft : formatCurrencyInput(value);

  return (
    <label className="block">
      <span className="mb-2 block text-xs font-semibold text-muted-foreground">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={displayValue}
        onFocus={() => {
          setFocused(true);
          setDraft(formatDecimalInput(value));
        }}
        onBlur={() => {
          setFocused(false);
          setDraft(formatCurrencyInput(parseCurrencyInput(draft)));
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          onChange(parseCurrencyInput(event.target.value));
        }}
        placeholder="0,00"
        className="h-10 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-foreground outline-none focus:border-blue-400/60"
      />
    </label>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">{label}</span><span className="text-right font-semibold text-foreground">{value}</span></div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"><span className="text-muted-foreground">{label}</span><span className="font-semibold text-foreground">{value}</span></div>;
}

function buildInitialItems(initialData: Workspace) {
  if (initialData.proposal?.items?.length) return initialData.proposal.items;
  return buildItemsFromSourceItems(initialData.sourceItems);
}

function buildItemsFromSourceItems(sourceItems: SourceItem[]): ProposalItem[] {
  return sourceItems.map((item, index) => ({
    sourceItemId: item.id,
    itemNumber: item.itemNumber ?? String(index + 1),
    description: item.description,
    originalDescription: item.description,
    unit: item.unit ?? "UN",
    quantity: item.quantity ?? 1,
    brand: "",
    model: "",
    unitPrice: item.referenceUnitPriceCents ?? 0,
    totalPrice: item.referenceTotalPriceCents ?? computeTotal(item.quantity ?? 1, item.referenceUnitPriceCents ?? 0),
    technicalNotes: "",
    technicalComplement: "",
    isService: Boolean(item.catser)
  }));
}

function parseCurrencyInput(value: string) {
  const compact = value.replace(/[^\d,.-]/g, "");
  if (!compact) return 0;
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized =
    decimalIndex >= 0
      ? `${compact.slice(0, decimalIndex).replace(/[^\d-]/g, "") || "0"}.${compact.slice(decimalIndex + 1).replace(/[^\d]/g, "").slice(0, 2)}`
      : compact.replace(/[^\d-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed * 100)) : 0;
}

function formatCurrencyInput(cents: number) {
  return (Math.max(0, cents) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDecimalInput(cents: number) {
  return cents > 0 ? formatCurrencyInput(cents) : "";
}

function booleanToDraft(value: boolean | null | undefined): "sim" | "nao" | "" {
  if (value === true) return "sim";
  if (value === false) return "nao";
  return "";
}

function draftToBoolean(value: "sim" | "nao" | "" | string): boolean | null {
  if (value === "sim") return true;
  if (value === "nao") return false;
  return null;
}

function validateProposal({ profile, items, conditions, totalValue }: { profile: Profile | null; items: ProposalItem[]; conditions: Conditions; totalValue: number }): ValidationGroups {
  const groups: ValidationGroups = { company: [], items: [], conditions: [], values: [] };
  if (!profile) groups.company.push("Cadastre os dados da empresa.");
  if (!profile?.legalName?.trim()) groups.company.push("Informe a razão social da empresa.");
  if (!profile?.cnpj?.trim()) groups.company.push("Informe o CNPJ da empresa.");
  if (items.length === 0) groups.items.push("Adicione ao menos um item à proposta.");
  items.forEach((item, index) => {
    const label = item.itemNumber || String(index + 1);
    const normalizedDescription = (item.description ?? item.originalDescription ?? "").trim();
    if (!normalizedDescription) groups.items.push(`O item ${label} está sem descrição.`);
    if (normalizedDescription.length > 0 && normalizedDescription.length < 2) groups.items.push(`A descrição do item ${label} precisa ter pelo menos 2 caracteres.`);
    if (item.quantity <= 0) groups.items.push(`O item ${label} está sem quantidade válida.`);
    if (item.unitPrice <= 0) groups.items.push(`O item ${label} está sem preço unitário.`);
  });
  if (!conditions.validity.trim()) groups.conditions.push("Informe a validade da proposta.");
  if (!conditions.biddingModality.trim()) groups.conditions.push("Informe a modalidade da licitação.");
  if (!conditions.deliveryDeadline.trim()) groups.conditions.push("Informe o prazo de entrega.");
  if (!conditions.warranty.trim()) groups.conditions.push("Informe a garantia.");
  if (!conditions.paymentTerms.trim()) groups.conditions.push("Informe as condições de pagamento.");
  if (totalValue <= 0) groups.values.push("O valor total da proposta deve ser maior que zero.");
  return groups;
}

function computePricingIntelligence(items: ProposalItem[]) {
  const rows = items.map((item) => ({ item, total: computeTotal(item.quantity, item.unitPrice) }));
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const highest = rows.length ? rows.reduce((best, row) => row.total > best.total ? row : best, rows[0]) : null;
  const lowest = rows.length ? rows.reduce((best, row) => row.total < best.total ? row : best, rows[0]) : null;
  const alerts = rows.flatMap(({ item, total: itemTotal }) => {
    const itemAlerts = [];
    if (!item.isService && !item.brand?.trim()) itemAlerts.push("Item sem marca.");
    if (item.unitPrice <= 0) itemAlerts.push("Preço unitário zerado.");
    if (total > 0 && itemTotal / total > 0.5) itemAlerts.push("Este item representa mais de 50% do valor total da proposta.");
    return itemAlerts;
  });
  if (items.length === 1) alerts.push("Proposta com apenas um item. Revise margem e entrega.");
  return {
    subtotal: total,
    total,
    highest,
    lowest,
    withoutBrand: items.filter((item) => !item.isService && !item.brand?.trim()).length,
    withoutModel: items.filter((item) => !item.isService && !item.model?.trim()).length,
    average: items.length ? Math.round(total / items.length) : 0,
    alerts: [...new Set(alerts)].slice(0, 5)
  };
}

function buildProposalPayload(proposalId: string | null, conditions: Conditions, items: ProposalItem[], variantName: string, strategyNotes: string, editalCompatibilityMode: boolean) {
  const sanitizeText = (value: string | null | undefined, max: number) =>
    String(value ?? "").trim().slice(0, max);

  return {
    proposalId,
    variantName: sanitizeText(variantName, 80),
    strategyNotes: sanitizeText(strategyNotes, 2000),
    editalCompatibilityMode,
    ...conditions,
    template: "COMPLETE",
    proposalDate: conditions.proposalDate,
    biddingIdentityLabel: conditions.biddingIdentityLabel,
    biddingModality: conditions.biddingModality,
    buyingUnit: conditions.buyingUnit,
    location: conditions.location,
    pncpControlNumber: conditions.pncpControlNumber,
    administrativeProcess: conditions.administrativeProcess,
    proposalDeadline: conditions.proposalDeadline,
    disputeMode: conditions.disputeMode,
    priceRegistration: draftToBoolean(conditions.priceRegistration),
    estimatedValue: parseCurrencyInput(conditions.estimatedValue),
    freight: conditions.freight,
    deliveryLocation: conditions.deliveryLocation,
    contractContact: conditions.contractContact,
    customDeclarations: conditions.customDeclarations.split(/\n{2,}|\n-/).map((item) => item.replace(/^-\s*/, "").trim()).filter(Boolean),
    simplesNational: draftToBoolean(conditions.simplesNational),
    icmsHighlight: draftToBoolean(conditions.icmsHighlight),
    items: items.map((item, index) => {
      const normalizedDescription = sanitizeText(
        editalCompatibilityMode ? item.originalDescription || item.description : item.description,
        10000
      );

      return ({
      ...item,
      itemNumber: sanitizeText(item.itemNumber || String(index + 1), 120),
      description: normalizedDescription,
      originalDescription: sanitizeText(item.originalDescription || item.description, 10000),
      unit: sanitizeText(item.unit, 120),
      brand: sanitizeText(item.brand, 120),
      model: sanitizeText(item.model, 160),
      technicalNotes: sanitizeText(item.technicalNotes, 10000),
      technicalComplement: sanitizeText(item.technicalComplement, 10000),
      totalPrice: computeTotal(item.quantity, item.unitPrice)
      });
    })
  };
}

async function readJson<T = Record<string, any>>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null) as {
    error?: string;
    code?: string;
    details?: {
      formErrors?: string[];
      fieldErrors?: Record<string, string[] | undefined>;
    } | string;
    [key: string]: unknown;
  } | null;

  if (!response.ok || !payload) {
    if (payload?.code === "VALIDATION_ERROR" && payload.details && typeof payload.details === "object") {
      const formErrors = Array.isArray(payload.details.formErrors) ? payload.details.formErrors : [];
      const fieldErrors = payload.details.fieldErrors ?? {};
      const firstFieldError = Object.values(fieldErrors).find((issues) => Array.isArray(issues) && issues.length > 0)?.[0];
      const firstMessage = formErrors[0] ?? firstFieldError;
      throw new Error(firstMessage ?? payload.error ?? "Os dados enviados nao passaram na validacao.");
    }

    throw new Error(payload?.error ?? "Falha de comunicação.");
  }

  return payload as T;
}

function computeTotalValue(items: ProposalItem[]) {
  return items.reduce((sum, item) => sum + computeTotal(item.quantity, item.unitPrice), 0);
}

function buildProposalText(proposalNumber: string | null, items: ProposalItem[], conditions: Conditions, totalValue: number, variantName: string) {
  const discount = parseFloat(conditions.discountPercent) || 0;
  const discountAmount = discount > 0 ? Math.round(totalValue * (discount / 100)) : 0;
  const finalValue = discount > 0 ? totalValue - discountAmount : totalValue;

  return [
    `PROPOSTA COMERCIAL — ${proposalNumber ?? "Nova proposta"}`,
    `Versão: ${variantName || "Padrão"}`,
    "",
    `Licitação: ${conditions.biddingIdentityLabel}`,
    `Modalidade: ${conditions.biddingModality || "Não informada"}`,
    `Data: ${conditions.proposalDate}`,
    "",
    "ITENS:",
    ...items.map((item, i) =>
      `${i + 1}. ${item.description} — ${item.quantity} ${item.unit || "un"} x ${formatCurrencyInput(item.unitPrice)} = ${formatCurrencyInput(computeTotal(item.quantity, item.unitPrice))}${item.brand ? ` (Marca: ${item.brand}${item.model ? `, Modelo: ${item.model}` : ""})` : ""}`
    ),
    "",
    `VALOR TOTAL: ${formatCurrencyInput(totalValue)}`,
    discount > 0 ? `DESCONTO: ${discount}% (-${formatCurrencyInput(discountAmount)})` : "",
    discount > 0 ? `VALOR FINAL: ${formatCurrencyInput(finalValue)}` : "",
    "",
    "CONDIÇÕES COMERCIAIS:",
    `Validade: ${conditions.validity}`,
    `Prazo de entrega: ${conditions.deliveryDeadline}`,
    `Garantia: ${conditions.warranty}`,
    `Pagamento: ${conditions.paymentTerms}`,
    conditions.freight ? `Frete: ${conditions.freight}` : "",
    conditions.deliveryLocation ? `Local de entrega: ${conditions.deliveryLocation}` : "",
    "",
    conditions.customDeclarations ? `DECLARAÇÕES:\n${conditions.customDeclarations}` : "",
    conditions.observations ? `OBSERVAÇÕES:\n${conditions.observations}` : "",
  ].filter(Boolean).join("\n");
}

function downloadProposalTxt(proposalNumber: string | null, items: ProposalItem[], conditions: Conditions, totalValue: number, variantName: string) {
  const text = buildProposalText(proposalNumber, items, conditions, totalValue, variantName);
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `proposta-${proposalNumber ?? "nova"}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

async function copyProposalTextToClipboard(proposalNumber: string | null, items: ProposalItem[], conditions: Conditions, totalValue: number, variantName: string) {
  const text = buildProposalText(proposalNumber, items, conditions, totalValue, variantName);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
  }
}

function computeTotal(quantity: number, unitPrice: number) {
  return Math.round((Number.isFinite(quantity) ? quantity : 0) * (Number.isFinite(unitPrice) ? unitPrice : 0));
}
