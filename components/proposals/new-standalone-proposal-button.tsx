"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";

export function NewStandaloneProposalButton() {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleClick() {
    setLoading(true);
    try {
      const res = await fetch("/api/proposals/standalone", { method: "POST" });
      const data = await res.json().catch(() => ({} as { redirectTo?: string; error?: string }));
      if (!res.ok) {
        throw new Error(data.error ?? "Falha ao criar proposta independente.");
      }
      if (typeof data.redirectTo === "string" && data.redirectTo.length > 0) {
        router.push(data.redirectTo);
        return;
      }
      throw new Error("Resposta inválida ao criar proposta independente.");
    } catch {
      // Mantem o botao utilizavel quando houver falha de rede/API.
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button type="button" size="sm" onClick={handleClick} disabled={loading}>
      {loading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
      Nova independente
    </Button>
  );
}
