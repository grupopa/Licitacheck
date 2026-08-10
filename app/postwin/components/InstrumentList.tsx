"use client";

import { useState } from "react";
import {
  FileText,
  Plus,
  X,
  Calendar,
  Building2,
  Scale,
  CreditCard,
  FileSignature,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/workspace/ops-components";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { toast } from "sonner";

interface Instrument {
  id: string;
  type: string;
  number: string;
  valueCents: number | null;
  status: string;
  description?: string | null;
  issueDate?: string | null;
  effectiveDate?: string | null;
  expirationDate?: string | null;
}

interface InstrumentListProps {
  postWinCaseId: string;
  instruments: Instrument[];
}

const INSTRUMENT_TYPE_LABELS: Record<string, string> = {
  CONTRACT: "Contrato",
  PRICE_REGISTRATION: "ARP",
  COMMITMENT: "Empenho",
  SUPPLY_AUTHORIZATION: "Ordem de Fornecimento",
  OTHER: "Outro",
};

const INSTRUMENT_TYPE_ICONS: Record<string, typeof FileText> = {
  CONTRACT: FileSignature,
  PRICE_REGISTRATION: Scale,
  COMMITMENT: CreditCard,
  SUPPLY_AUTHORIZATION: FileText,
  OTHER: FileText,
};

export function InstrumentList({ postWinCaseId, instruments }: InstrumentListProps) {
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    type: "CONTRACT",
    number: "",
    description: "",
    issueDate: new Date().toISOString().split("T")[0],
    effectiveDate: "",
    expirationDate: "",
    valueCents: "",
  });

  function formatCurrency(cents: number | null | undefined): string {
    if (!cents) return "-";
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(cents / 100);
  }

  function formatDate(dateStr: string | null | undefined): string {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleDateString("pt-BR");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formData.number.trim()) {
      toast.error("Número do instrumento é obrigatório");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/postwin?action=instrument", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postWinCaseId,
          type: formData.type,
          number: formData.number,
          description: formData.description || undefined,
          issueDate: new Date(formData.issueDate).toISOString(),
          effectiveDate: formData.effectiveDate
            ? new Date(formData.effectiveDate).toISOString()
            : undefined,
          expirationDate: formData.expirationDate
            ? new Date(formData.expirationDate).toISOString()
            : undefined,
          valueCents: formData.valueCents
            ? Math.round(parseFloat(formData.valueCents) * 100)
            : undefined,
        }),
      });

      if (res.ok) {
        toast.success("Instrumento criado com sucesso");
        setShowForm(false);
        setFormData({
          type: "CONTRACT",
          number: "",
          description: "",
          issueDate: new Date().toISOString().split("T")[0],
          effectiveDate: "",
          expirationDate: "",
          valueCents: "",
        });
        // Refresh page to show new instrument
        window.location.reload();
      } else {
        const error = await res.json();
        toast.error(error.error || "Erro ao criar instrumento");
      }
    } catch (error) {
      toast.error("Erro ao criar instrumento");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <SectionCard
        title="Instrumentos"
        subtitle={`${instruments.length} documento(s)`}
        actions={
          <Button size="sm" variant="outline" onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" />
            Novo
          </Button>
        }
      >
        {instruments.length === 0 ? (
          <div className="py-6 text-center">
            <FileText className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <p className="mt-2 text-sm text-muted-foreground">
              Nenhum instrumento
            </p>
            <p className="text-xs text-muted-foreground/70">
              Contratos, ARPs, Empenhos...
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {instruments.map((instrument) => {
              const Icon =
                INSTRUMENT_TYPE_ICONS[instrument.type] || FileText;
              const typeLabel = INSTRUMENT_TYPE_LABELS[instrument.type] || instrument.type;

              return (
                <div
                  key={instrument.id}
                  className="flex items-start gap-3 rounded-lg border border-border/50 bg-muted/30 p-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <Icon className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-foreground truncate">
                        {instrument.number}
                      </p>
                      <Badge variant="neutral" className="text-[10px] shrink-0">
                        {typeLabel}
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      {instrument.valueCents && (
                        <span className="text-success font-medium tabular-nums">
                          {formatCurrency(instrument.valueCents)}
                        </span>
                      )}
                      {instrument.issueDate && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatDate(instrument.issueDate)}
                        </span>
                      )}
                    </div>
                  </div>
                  <Badge
                    variant={
                      instrument.status === "ACTIVE"
                        ? "success"
                        : instrument.status === "DRAFT"
                          ? "neutral"
                          : "warning"
                    }
                    className="shrink-0"
                  >
                    {instrument.status === "ACTIVE"
                      ? "Ativo"
                      : instrument.status === "DRAFT"
                        ? "Rascunho"
                        : instrument.status}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* Dialog para criar instrumento */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo Instrumento</DialogTitle>
            <DialogDescription>
              Cadastre um contrato, ARP, Empenho ou outro instrumento.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="type">Tipo</Label>
              <Select
                value={formData.type}
                onValueChange={(value) =>
                  setFormData({ ...formData, type: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CONTRACT">Contrato</SelectItem>
                  <SelectItem value="PRICE_REGISTRATION">
                    Ata de Registro de Preços (ARP)
                  </SelectItem>
                  <SelectItem value="COMMITMENT">Empenho</SelectItem>
                  <SelectItem value="SUPPLY_AUTHORIZATION">
                    Ordem de Fornecimento
                  </SelectItem>
                  <SelectItem value="OTHER">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="number">Número *</Label>
              <Input
                id="number"
                value={formData.number}
                onChange={(e) =>
                  setFormData({ ...formData, number: e.target.value })
                }
                placeholder="Ex: 001/2024"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Descrição</Label>
              <Input
                id="description"
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                placeholder="Descrição opcional"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="issueDate">Data de emissão</Label>
                <Input
                  id="issueDate"
                  type="date"
                  value={formData.issueDate}
                  onChange={(e) =>
                    setFormData({ ...formData, issueDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="valueCents">Valor (R$)</Label>
                <Input
                  id="valueCents"
                  type="number"
                  step="0.01"
                  value={formData.valueCents}
                  onChange={(e) =>
                    setFormData({ ...formData, valueCents: e.target.value })
                  }
                  placeholder="0,00"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="effectiveDate">Data início</Label>
                <Input
                  id="effectiveDate"
                  type="date"
                  value={formData.effectiveDate}
                  onChange={(e) =>
                    setFormData({ ...formData, effectiveDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="expirationDate">Data validade</Label>
                <Input
                  id="expirationDate"
                  type="date"
                  value={formData.expirationDate}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      expirationDate: e.target.value,
                    })
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowForm(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
