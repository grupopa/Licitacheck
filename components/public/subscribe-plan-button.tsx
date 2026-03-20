"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

export function SubscribePlanButton({ planKey }: { planKey: "STARTER" | "PRO" | "ENTERPRISE" }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCheckout() {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/billing/mercadopago/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          planKey
        })
      });

      const payload = (await response.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        error?: string;
      };

      if (!response.ok || !payload.checkoutUrl) {
        setError(payload.error ?? "Nao foi possivel iniciar o checkout.");
        return;
      }

      window.location.href = payload.checkoutUrl;
    } catch {
      setError("Falha de comunicacao ao abrir checkout.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button onClick={handleCheckout} className="w-full" disabled={loading}>
        {loading ? "Abrindo pagamento..." : "Assinar com Mercado Pago"}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
