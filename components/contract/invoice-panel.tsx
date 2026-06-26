"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, Plus, Check, CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Invoice = {
  id: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  valueCents: number;
  description: string | null;
  status: string;
  nfseNumber: string | null;
  nfeNumber: string | null;
  issuedAt: string | null;
  paidAt: string | null;
  createdAt: string;
};

type InvoicePanelProps = {
  opportunityId: string;
  className?: string;
};

const INVOICE_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  EMITIDA: { label: "Emitida", color: "text-blue-400", bg: "bg-blue-400/10" },
  PAGA: { label: "Paga", color: "text-emerald-400", bg: "bg-emerald-400/10" },
  CANCELADA: { label: "Cancelada", color: "text-red-400", bg: "bg-red-400/10" },
};

function formatCents(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR");
}

export function InvoicePanel({ opportunityId, className }: InvoicePanelProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formNumber, setFormNumber] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formValue, setFormValue] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formNfse, setFormNfse] = useState("");
  const [formNfe, setFormNfe] = useState("");

  const fetchInvoices = useCallback(async () => {
    try {
      const res = await fetch(`/api/contracts/${opportunityId}/invoices`);
      if (!res.ok) throw new Error("Falha ao carregar notas fiscais");
      const data = await res.json();
      setInvoices(data.invoices ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar notas fiscais");
    } finally {
      setLoading(false);
    }
  }, [opportunityId]);

  useEffect(() => {
    void fetchInvoices();
  }, [fetchInvoices]);

  const resetForm = () => {
    setFormNumber("");
    setFormDate("");
    setFormValue("");
    setFormDescription("");
    setFormNfse("");
    setFormNfe("");
    setShowForm(false);
  };

  const handleCreate = async () => {
    if (!formValue || Number(formValue) <= 0) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${opportunityId}/invoices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNumber: formNumber || undefined,
          invoiceDate: formDate || undefined,
          valueCents: Math.round(Number(formValue) * 100),
          description: formDescription || undefined,
          nfseNumber: formNfse || undefined,
          nfeNumber: formNfe || undefined,
        }),
      });
      if (!res.ok) throw new Error("Falha ao criar nota fiscal");
      const data = await res.json();
      setInvoices((prev) => [data.invoice, ...prev]);
      resetForm();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar nota fiscal");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkIssued = async (invoiceId: string) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${opportunityId}/invoices`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId, action: "issue" }),
      });
      if (!res.ok) throw new Error("Falha ao marcar como emitida");
      const data = await res.json();
      setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? data.invoice : inv)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao atualizar nota fiscal");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (invoiceId: string) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/contracts/${opportunityId}/invoices`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId, action: "paid" }),
      });
      if (!res.ok) throw new Error("Falha ao marcar como paga");
      const data = await res.json();
      setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? data.invoice : inv)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao atualizar nota fiscal");
    } finally {
      setSaving(false);
    }
  };

  const totalEmitido = invoices
    .filter((i) => i.status === "EMITIDA" || i.status === "PAGA")
    .reduce((acc, i) => acc + i.valueCents, 0);
  const totalPago = invoices
    .filter((i) => i.status === "PAGA")
    .reduce((acc, i) => acc + i.valueCents, 0);

  if (loading) {
    return (
      <div className={cn("flex items-center justify-center p-6", className)}>
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-violet-400" />
          <p className="text-sm font-semibold text-foreground">Notas Fiscais</p>
          {invoices.length > 0 && (
            <span className="rounded-full bg-violet-400/10 px-2 py-0.5 text-[10px] font-medium text-violet-400">
              {invoices.length}
            </span>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-[11px]"
          onClick={() => setShowForm(!showForm)}
        >
          <Plus className="h-3 w-3" />
          Nova NF
        </Button>
      </div>

      {invoices.length > 0 && (
        <div className="mt-3 flex gap-3 text-[10px] text-muted-foreground">
          <span>
            Emitido: <span className="font-medium text-foreground">{formatCents(totalEmitido)}</span>
          </span>
          <span>
            Recebido: <span className="font-medium text-emerald-400">{formatCents(totalPago)}</span>
          </span>
          {totalEmitido > totalPago && (
            <span>
              Pendente:{" "}
              <span className="font-medium text-amber-400">{formatCents(totalEmitido - totalPago)}</span>
            </span>
          )}
        </div>
      )}

      {showForm && (
        <div className="mt-3 space-y-2 rounded-lg border border-border bg-muted/30 p-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[10px] text-muted-foreground">Nº NF</Label>
              <Input
                value={formNumber}
                onChange={(e) => setFormNumber(e.target.value)}
                placeholder="Ex: 001"
                className="mt-0.5 h-7 text-xs"
              />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground">Data</Label>
              <Input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="mt-0.5 h-7 text-xs"
              />
            </div>
          </div>
          <div>
            <Label className="text-[10px] text-muted-foreground">Valor (R$)</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={formValue}
              onChange={(e) => setFormValue(e.target.value)}
              placeholder="0,00"
              className="mt-0.5 h-7 text-xs"
            />
          </div>
          <div>
            <Label className="text-[10px] text-muted-foreground">Descrição</Label>
            <Input
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Descrição da nota fiscal"
              className="mt-0.5 h-7 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[10px] text-muted-foreground">NFSe Nº</Label>
              <Input
                value={formNfse}
                onChange={(e) => setFormNfse(e.target.value)}
                placeholder="Nº NFSe"
                className="mt-0.5 h-7 text-xs"
              />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground">NF-e Nº</Label>
              <Input
                value={formNfe}
                onChange={(e) => setFormNfe(e.target.value)}
                placeholder="Nº NF-e"
                className="mt-0.5 h-7 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={resetForm}>
              Cancelar
            </Button>
            <Button
              size="sm"
              className="h-7 gap-1 text-[11px]"
              onClick={handleCreate}
              disabled={saving || !formValue}
            >
              {saving && <Loader2 className="h-3 w-3 animate-spin" />}
              Criar
            </Button>
          </div>
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}

      {invoices.length === 0 && !showForm && (
        <p className="mt-3 text-[11px] text-muted-foreground">
          Nenhuma nota fiscal registrada.
        </p>
      )}

      {invoices.length > 0 && (
        <div className="mt-3 space-y-2">
          {invoices.map((inv) => {
            const status = INVOICE_STATUS[inv.status] ?? INVOICE_STATUS.EMITIDA;
            return (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {inv.invoiceNumber ? `NF nº ${inv.invoiceNumber}` : "NF"}
                    </span>
                    <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-medium", status.bg, status.color)}>
                      {status.label}
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {formatCents(inv.valueCents)} · {formatDate(inv.invoiceDate)}
                  </p>
                  {(inv.nfseNumber || inv.nfeNumber) && (
                    <p className="text-[10px] text-muted-foreground">
                      {inv.nfseNumber && `NFSe: ${inv.nfseNumber}`}
                      {inv.nfseNumber && inv.nfeNumber && " · "}
                      {inv.nfeNumber && `NF-e: ${inv.nfeNumber}`}
                    </p>
                  )}
                </div>
                <div className="flex gap-1">
                  {inv.status !== "EMITIDA" && inv.status !== "PAGA" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 gap-1 text-[10px] text-blue-400 hover:text-blue-300"
                      onClick={() => handleMarkIssued(inv.id)}
                      disabled={saving}
                    >
                      <Check className="h-3 w-3" />
                      Emitir
                    </Button>
                  )}
                  {inv.status === "EMITIDA" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 gap-1 text-[10px] text-emerald-400 hover:text-emerald-300"
                      onClick={() => handleMarkPaid(inv.id)}
                      disabled={saving}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Paga
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
