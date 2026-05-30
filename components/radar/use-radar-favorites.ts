"use client";

import { useMemo, useRef, useState } from "react";

import type {
  OpportunityScoreFeedbackAction,
  OpportunityScoreUserProfile
} from "@/src/lib/opportunities/scoring";
import {
  OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY,
  createOpportunityScoreFeedbackEvent
} from "@/src/lib/opportunities/scoring";

import type { RadarOpportunity } from "./radar-types";
import { FAVORITES_STORAGE_KEY, REJECTED_STORAGE_KEY } from "./radar-types";
import { buildRadarOpportunityCardPresentation, getReferenceTimestamp } from "./radar-utils";

export function useRadarFavorites() {
  const [favorites, setFavorites] = useState<Record<string, RadarOpportunity>>({});
  const [rejected, setRejected] = useState<Record<string, RadarOpportunity>>({});
  const scoreProfileRef = useRef<OpportunityScoreUserProfile | null>(null);

  const favoriteItems = useMemo(
    () =>
      Object.values(favorites).sort((left, right) =>
        left.caseName.localeCompare(right.caseName, "pt-BR")
      ),
    [favorites]
  );

  const rejectedItems = useMemo(
    () =>
      Object.values(rejected).sort(
        (left, right) => getReferenceTimestamp(right) - getReferenceTimestamp(left)
      ),
    [rejected]
  );

  function setScoreProfile(profile: OpportunityScoreUserProfile) {
    scoreProfileRef.current = profile;
  }

  function updateFavorites(next: Record<string, RadarOpportunity>) {
    setFavorites(next);
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  function updateRejected(next: Record<string, RadarOpportunity>) {
    setRejected(next);
    try {
      window.localStorage.setItem(REJECTED_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  function recordScoreFeedback(
    item: RadarOpportunity,
    action: OpportunityScoreFeedbackAction,
    reason?: string | null
  ) {
    if (!scoreProfileRef.current) return;
    try {
      const card = buildRadarOpportunityCardPresentation(item, scoreProfileRef.current);
      const event = createOpportunityScoreFeedbackEvent({
        opportunityId: item.numeroControlePncp,
        action,
        score: card.quickScore,
        reason
      });
      const raw = window.localStorage.getItem(OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY);
      const current = raw ? JSON.parse(raw) : [];
      const next = Array.isArray(current) ? [...current, event].slice(-250) : [event];
      window.localStorage.setItem(OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  function toggleFavorite(item: RadarOpportunity) {
    if (rejected[item.numeroControlePncp]) return;

    const next = { ...favorites };
    const wasFavorite = Boolean(next[item.numeroControlePncp]);

    if (wasFavorite) {
      delete next[item.numeroControlePncp];
    } else {
      next[item.numeroControlePncp] = item;
    }

    updateFavorites(next);
    recordScoreFeedback(
      item,
      wasFavorite ? "REMOVED_INTERESTING" : "SAVED_AS_INTERESTING",
      wasFavorite ? "Removido dos itens interessantes" : "Marcado como interessante"
    );
  }

  function isFavorite(control: string) {
    return Boolean(favorites[control]);
  }

  function toggleRejected(item: RadarOpportunity) {
    const next = { ...rejected };
    const wasRejected = Boolean(next[item.numeroControlePncp]);

    if (wasRejected) {
      delete next[item.numeroControlePncp];
      updateRejected(next);
      recordScoreFeedback(item, "REMOVED_OUT_OF_PROFILE", "Removida a marcação fora do perfil");
      return;
    }

    next[item.numeroControlePncp] = item;
    updateRejected(next);
    recordScoreFeedback(item, "MARKED_OUT_OF_PROFILE", "Usuário marcou como fora do perfil");

    if (favorites[item.numeroControlePncp]) {
      const nextFavorites = { ...favorites };
      delete nextFavorites[item.numeroControlePncp];
      updateFavorites(nextFavorites);
      recordScoreFeedback(item, "REMOVED_INTERESTING", "Saiu dos interessantes ao marcar fora do perfil");
    }
  }

  function isRejected(control: string) {
    return Boolean(rejected[control]);
  }

  function initFromStorage() {
    try {
      const rawFavorites = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (rawFavorites) {
        setFavorites(JSON.parse(rawFavorites) as Record<string, RadarOpportunity>);
      }
      const rawRejected = window.localStorage.getItem(REJECTED_STORAGE_KEY);
      if (rawRejected) {
        setRejected(JSON.parse(rawRejected) as Record<string, RadarOpportunity>);
      }
    } catch {}
  }

  return {
    favorites,
    rejected,
    favoriteItems,
    rejectedItems,
    setFavorites,
    setRejected,
    setScoreProfile,
    updateFavorites,
    updateRejected,
    recordScoreFeedback,
    toggleFavorite,
    isFavorite,
    toggleRejected,
    isRejected,
    initFromStorage
  };
}
