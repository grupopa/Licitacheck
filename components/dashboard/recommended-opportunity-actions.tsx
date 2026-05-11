"use client";

import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function AddRecommendedOpportunityButton({
  editalId
}: {
  editalId: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleAddToMyBiddings() {
    if (loading) {
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/analysis/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          editalId
        })
      });
      const payload = (await response.json().catch(() => null)) as {
        analysisId?: string | null;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok) {
        throw new Error(payload?.error ?? "Não foi possível adicionar às Minhas Licitações.");
      }

      toast.success(payload?.message ?? "Licitação adicionada às Minhas Licitações.");
      if (payload?.analysisId) {
        router.push(`/opportunities/${payload.analysisId}`);
      } else {
        router.push("/opportunities");
      }
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível adicionar às Minhas Licitações.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      className="w-full gap-2"
      disabled={loading}
      onClick={() => void handleAddToMyBiddings()}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
      {loading ? "Adicionando..." : "Adicionar às Minhas Licitações"}
    </Button>
  );
}
