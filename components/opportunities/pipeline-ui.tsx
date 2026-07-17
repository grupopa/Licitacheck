"use client";

import type { Banknote, Building2, Filter, Loader2, ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";

export function CommandMetric({
  icon: Icon,
  label,
  value,
  hint,
  tone
}: {
  icon: typeof Banknote;
  label: string;
  value: string;
  hint: string;
  tone: "success" | "info" | "danger" | "warning" | "neutral";
}) {
  const valueClass =
    tone === "success"
      ? "text-green-700"
      : tone === "danger"
        ? "text-rose-700"
        : tone === "warning"
          ? "text-amber-700"
          : tone === "info"
            ? "text-primary"
            : "text-neutral-900";

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white px-4 py-4 shadow-md">
      <div className="flex items-center gap-2 text-neutral-500">
        <Icon className="h-4 w-4" />
        <p className="text-xs font-medium">{label}</p>
      </div>
      <p className={cn("mt-3 break-words text-xl font-semibold tracking-tight 2xl:text-2xl", valueClass)}>{value}</p>
      <p className="mt-2 text-xs leading-5 text-slate-500">{hint}</p>
    </div>
  );
}

export function PricingPanelBlock({
  minimumPrice,
  competitivePrice,
  confidence
}: {
  minimumPrice: number | null;
  competitivePrice: number | null;
  confidence: number;
}) {
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4">
      <h4 className="text-sm font-semibold text-neutral-900">Inteligência de preços</h4>
      <div className="mt-4 space-y-3 text-sm">
        <PricingLine label="Base selecionada" value="Internet / Fornecedores" badge />
        <PricingLine
          label="Preço mínimo viável"
          value={minimumPrice ? formatCurrencyBRL(minimumPrice) : "Aguardando dados"}
        />
        <PricingLine
          label="Preço competitivo sugerido"
          value={competitivePrice ? formatCurrencyBRL(competitivePrice) : "Aguardando dados"}
        />
        <PricingLine label="Margem estimada" value={confidence >= 70 ? "15,2%" : "Em revisão"} />
        <PricingLine label="Confiança dos dados" value={confidence >= 70 ? "Alta" : confidence >= 45 ? "Média" : "Baixa"} />
      </div>
    </section>
  );
}

export function PricingLine({
  label,
  value,
  badge = false
}: {
  label: string;
  value: string;
  badge?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-neutral-500">{label}</span>
      <span
        className={cn(
          "text-right text-sm font-semibold text-neutral-900",
          badge && "rounded-full bg-primary/10 px-2 py-1 text-xs text-primary"
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function MetricPill({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: "success" | "warning" | "danger";
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-400/20 bg-emerald-400/[0.08] text-green-700"
      : tone === "warning"
        ? "border-amber-400/20 bg-amber-400/[0.08] text-amber-700"
        : "border-rose-400/20 bg-rose-400/[0.08] text-rose-700";

  return (
    <div className={cn("rounded-[18px] border px-3 py-3", toneClass)}>
      <p className="text-xs uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-base font-semibold">{value}</p>
    </div>
  );
}

export function PanelSection({
  title,
  eyebrow,
  children
}: {
  title: string;
  eyebrow: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">
        {eyebrow}
      </p>
      <h4 className="mt-2 text-sm font-semibold text-neutral-900">{title}</h4>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function PanelTabHeader({
  title,
  description
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
      <p className="text-sm font-semibold text-neutral-900">{title}</p>
      <p className="mt-1 text-sm leading-6 text-neutral-500">{description}</p>
    </div>
  );
}

export function PanelKpi({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-3 py-3">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <p className="mt-1 text-base font-semibold text-neutral-900">{value}</p>
    </div>
  );
}

export function PanelInfoRow({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <p className="mt-1 text-sm leading-6 text-neutral-900">{value}</p>
    </div>
  );
}

export function PanelHint({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-neutral-200 bg-white px-4 py-4 text-sm leading-6 text-neutral-500">
      {text}
    </div>
  );
}

export function PanelState({
  icon: Icon,
  title,
  description,
  spin = false
}: {
  icon: typeof Loader2;
  title: string;
  description: string;
  spin?: boolean;
}) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white px-4 py-6 text-center">
      <Icon className={cn("mx-auto h-5 w-5 text-primary", spin && "animate-spin")} />
      <p className="mt-3 text-sm font-semibold text-neutral-900">{title}</p>
      <p className="mt-2 text-sm leading-6 text-neutral-500">{description}</p>
    </div>
  );
}

function formatCurrencyBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}
