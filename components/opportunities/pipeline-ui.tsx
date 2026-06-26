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
      ? "text-[text-green-300 dark:text-green-200]"
      : tone === "danger"
        ? "text-[text-rose-300 dark:text-rose-200]"
        : tone === "warning"
          ? "text-[text-amber-300 dark:text-amber-200]"
          : tone === "info"
            ? "text-[text-blue-300 dark:text-blue-200]"
            : "text-white";

  return (
    <div className="rounded-2xl border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/80 px-4 py-4 shadow-[0_18px_55px_-45px_rgba(0,0,0,0.9)]">
      <div className="flex items-center gap-2 text-slate-400">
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
    <section className="rounded-2xl border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/75 p-4">
      <h4 className="text-sm font-semibold text-white">Inteligência de preços</h4>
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
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          "text-right text-sm font-semibold text-white",
          badge && "rounded-full bg-blue-500/15 px-2 py-1 text-xs text-blue-200"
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
      ? "border-emerald-400/20 bg-emerald-400/[0.08] text-[text-green-300 dark:text-green-200]"
      : tone === "warning"
        ? "border-amber-400/20 bg-amber-400/[0.08] text-[text-amber-300 dark:text-amber-200]"
        : "border-rose-400/20 bg-rose-400/[0.08] text-[text-rose-300 dark:text-rose-200]";

  return (
    <div className={cn("rounded-[18px] border px-3 py-3", toneClass)}>
      <p className="text-[11px] uppercase tracking-[0.18em] text-[text-slate-500 dark:text-slate-400]">{label}</p>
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
    <section className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[text-blue-300 dark:text-blue-200]">
        {eyebrow}
      </p>
      <h4 className="mt-2 text-sm font-semibold text-white">{title}</h4>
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
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-4 py-3">
      <p className="text-sm font-semibold text-white">{title}</p>
      <p className="mt-1 text-sm leading-6 text-slate-400">{description}</p>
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
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-3 py-3">
      <p className="text-[11px] font-medium text-slate-400">{label}</p>
      <p className="mt-1 text-base font-semibold text-white">{value}</p>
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
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-4 py-3">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className="mt-1 text-sm leading-6 text-[text-slate-200 dark:text-slate-100]">{value}</p>
    </div>
  );
}

export function PanelHint({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/60 px-4 py-4 text-sm leading-6 text-[text-slate-400 dark:text-slate-400]">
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
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-4 py-6 text-center">
      <Icon className={cn("mx-auto h-5 w-5 text-[text-blue-300 dark:text-blue-200]", spin && "animate-spin")} />
      <p className="mt-3 text-sm font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[text-slate-400 dark:text-slate-400]">{description}</p>
    </div>
  );
}

function formatCurrencyBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}
