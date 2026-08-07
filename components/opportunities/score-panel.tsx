"use client";

import { useEffect, useState } from "react";
import { ScoreExplanationCard } from "./score-explanation-card";

interface ScorePanelProps {
  opportunityId: string;
  className?: string;
}

interface ScoreData {
  score: number;
  risco: "baixo" | "medio" | "alto";
  topFatores: Array<{ nome: string; peso: number; direcao: "positivo" | "negativo" }>;
  explicacao: string;
}

function riscoToDecision(risco: string): "participar" | "participar_com_atencao" | "nao_participar" {
  if (risco === "baixo") return "participar";
  if (risco === "medio") return "participar_com_atencao";
  return "nao_participar";
}

function factorToReason(fator: { nome: string; peso: number; direcao: string }): string {
  const direction = fator.direcao === "positivo" ? "positivo" : "negativo";
  return `${fator.nome} (${direction}, peso ${(fator.peso * 100).toFixed(0)}%)`;
}

export function ScorePanel({ opportunityId, className }: ScorePanelProps) {
  const [data, setData] = useState<ScoreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchScore() {
      try {
        const res = await fetch(`/api/scoring?opportunityId=${opportunityId}`);
        if (!res.ok) throw new Error("Failed to fetch score");
        const json = await res.json();
        if (!cancelled && json.ok) {
          setData(json.score);
        }
      } catch {
        if (!cancelled) setError("Não foi possível carregar o score.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchScore();
    return () => { cancelled = true; };
  }, [opportunityId]);

  if (loading) {
    return (
      <div className={`animate-pulse rounded-2xl border border-neutral-200 bg-white p-5 ${className ?? ""}`}>
        <div className="h-4 w-32 rounded bg-white/10" />
        <div className="mt-3 h-8 w-20 rounded bg-white/10" />
        <div className="mt-4 space-y-2">
          <div className="h-3 w-full rounded bg-neutral-50" />
          <div className="h-3 w-3/4 rounded bg-neutral-50" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return null;
  }

  const confidence = Math.min(95, 50 + data.topFatores.length * 8);

  return (
    <ScoreExplanationCard
      decision={riscoToDecision(data.risco)}
      score={data.score}
      confidence={confidence}
      reasons={data.topFatores.map(factorToReason)}
      className={className}
    />
  );
}
