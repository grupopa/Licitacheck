"use client";

import { useCallback, useState } from "react";

import type {
  RadarBusinessProfile,
  RadarMagicResponse,
  RadarPreferences,
} from "./radar-types";

type ApplyMagicPreferencesOptions = {
  silent?: boolean;
  keepCurrentMode?: boolean;
  onSuccess?: () => void;
  onError?: () => void;
};

export function useRadarOnboarding(
  preferences: RadarPreferences,
  businessProfile: RadarBusinessProfile | null,
  isCnpjValid: boolean,
  setPreferences: (value: RadarPreferences) => void,
  setBusinessProfile: (value: RadarBusinessProfile | null) => void,
  onComplete: () => void
) {
  const [showCnpjOnboarding, setShowCnpjOnboarding] = useState(false);
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [isApplyingMagic, setIsApplyingMagic] = useState(false);

  const applyMagicPreferences = useCallback(
    async (autoSearch: boolean, options?: ApplyMagicPreferencesOptions) => {
      if (!isCnpjValid || !businessProfile?.cnpj) {
        return;
      }

      setIsApplyingMagic(true);

      try {
        const response = await fetch("/api/radar/preferences/magic", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cnpj: businessProfile.cnpj,
            apply: true,
            daysBack: preferences.daysBack,
          }),
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = (await response.json()) as RadarMagicResponse;

        if (payload.preferences) {
          setPreferences({
            ...preferences,
            ...payload.preferences,
          });
        }

        if (payload.businessProfile) {
          setBusinessProfile({
            ...payload.businessProfile,
            proximityKm: payload.proximityKm ?? payload.businessProfile.proximityKm ?? null
          });
        }

        if (payload.ok) {
          setOnboardingCompleted(true);
          setShowCnpjOnboarding(false);
          onComplete();
        }

        options?.onSuccess?.();
      } catch {
        options?.onError?.();
      } finally {
        setIsApplyingMagic(false);
      }
    },
    [preferences, businessProfile, isCnpjValid, setPreferences, setBusinessProfile, onComplete]
  );

  return {
    showCnpjOnboarding,
    setShowCnpjOnboarding,
    onboardingCompleted,
    isApplyingMagic,
    applyMagicPreferences,
  };
}
