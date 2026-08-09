"use client";

import { useCallback, useEffect, useState } from "react";
import { DollarSign, Percent, TrendingUp, Save } from "lucide-react";

import { MetricCard, WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { PRICE_SOURCE_GROUP_LABELS } from "@/types/cost-profile";
import type { CostProfileOutput } from "@/types/cost-profile";
import type { PriceSourceGroup } from "@prisma/client";

export function SettingsPage() {
  const [profile, setProfile] = useState<CostProfileOutput | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [freight, setFreight] = useState("0");
  const [tax, setTax] = useState("0");
  const [operational, setOperational] = useState("0");
  const [minMargin, setMinMargin] = useState("8");
  const [targetMargin, setTargetMargin] = useState("18");
  const [sourceGroup, setSourceGroup] = useState<PriceSourceGroup | "">("");

  const fetchProfile = useCallback(() => {
    setLoading(true);
    fetch("/api/pricing/cost-profile")
      .then((r) => r.json())
      .then((data) => {
        if (data.profile) {
          setProfile(data.profile);
          setFreight((data.profile.defaultFreightCents / 100).toFixed(2));
          setTax(data.profile.defaultTaxPercent.toFixed(2));
          setOperational(data.profile.defaultOperationalPercent.toFixed(2));
          setMinMargin(data.profile.minimumMarginPercent.toFixed(2));
          setTargetMargin(data.profile.targetMarginPercent.toFixed(2));
          setSourceGroup(data.profile.preferredSourceGroup ?? "");
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const freightNum = parseFloat(freight);
      const taxNum = parseFloat(tax);
      const operationalNum = parseFloat(operational);
      const minMarginNum = parseFloat(minMargin);
      const targetMarginNum = parseFloat(targetMargin);

      if ([freightNum, taxNum, operationalNum, minMarginNum, targetMarginNum].some((v) => !Number.isFinite(v))) {
        setSaveError("Preencha todos os campos numéricos corretamente.");
        return;
      }

      const res = await fetch("/api/pricing/cost-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultFreightCents: Math.round(freightNum * 100),
          defaultTaxPercent: taxNum,
          defaultOperationalPercent: operationalNum,
          minimumMarginPercent: minMarginNum,
          targetMarginPercent: targetMarginNum,
          preferredSourceGroup: sourceGroup || null
        })
      });

      if (res.ok) {
        const data = await res.json();
        setProfile(data.profile);
      } else {
        setSaveError("Falha ao salvar. Tente novamente.");
      }
    } catch {
      setSaveError("Erro de conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL"
    }).format(cents / 100);
  };

  const calculatedMargin = profile
    ? profile.targetMarginPercent - profile.minimumMarginPercent
    : 0;

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Configurações"
        title="Perfil Financeiro"
        description="Configure seus parâmetros padrão para precificação e análise de margens."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Frete Padrão"
          value={profile ? formatCurrency(profile.defaultFreightCents) : "R$ 0,00"}
        />
        <MetricCard
          label="Taxa de Impostos"
          value={profile ? `${profile.defaultTaxPercent}%` : "0%"}
        />
        <MetricCard
          label="Operacional"
          value={profile ? `${profile.defaultOperationalPercent}%` : "0%"}
        />
        <MetricCard
          label="Margem Alvo"
          value={profile ? `${profile.targetMarginPercent}%` : "18%"}
          tone="success"
        />
      </div>

      <div className="rounded-xl border border-border bg-background p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-foreground">Parâmetros de Custo</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Esses valores serão usados como padrão em todas as suas precificações.
        </p>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="freight">Frete Padrão (R$)</Label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="freight"
                type="number"
                step="0.01"
                value={freight}
                onChange={(e) => setFreight(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="tax">Taxa de Impostos (%)</Label>
            <div className="relative">
              <Percent className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="tax"
                type="number"
                step="0.01"
                value={tax}
                onChange={(e) => setTax(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="operational">Custo Operacional (%)</Label>
            <div className="relative">
              <Percent className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="operational"
                type="number"
                step="0.01"
                value={operational}
                onChange={(e) => setOperational(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="minMargin">Margem Mínima (%)</Label>
            <div className="relative">
              <TrendingUp className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="minMargin"
                type="number"
                step="0.01"
                value={minMargin}
                onChange={(e) => setMinMargin(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="targetMargin">Margem Alvo (%)</Label>
            <div className="relative">
              <TrendingUp className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-success" />
              <Input
                id="targetMargin"
                type="number"
                step="0.01"
                value={targetMargin}
                onChange={(e) => setTargetMargin(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sourceGroup">Fonte de Preço Preferida</Label>
            <Select value={sourceGroup} onValueChange={(v) => setSourceGroup(v as PriceSourceGroup)}>
              <SelectTrigger id="sourceGroup">
                <SelectValue placeholder="Selecione..." />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PRICE_SOURCE_GROUP_LABELS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <Button variant="outline" onClick={fetchProfile}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            <Save className="mr-2 h-4 w-4" />
            {saving ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </div>
    </WorkspacePage>
  );
}
