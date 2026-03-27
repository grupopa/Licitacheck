import { format } from "date-fns";

import { formatCnpj } from "@/lib/cnpj";

export function formatDate(value: Date | string) {
  return format(new Date(value), "dd/MM/yyyy");
}

export function formatDateTime(value: Date | string) {
  return format(new Date(value), "dd/MM/yyyy 'às' HH:mm");
}

export function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

export function formatCurrencyBRL(valueInCents: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(valueInCents / 100);
}

export function formatCompanyIdentifier(cnpj: string | null | undefined) {
  if (!cnpj) {
    return "Não aplicável";
  }

  return formatCnpj(cnpj);
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
