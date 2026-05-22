"use client";

import { MapPin, X } from "lucide-react";
import { cn } from "@/lib/utils";

type RadarLocationBannerProps = {
  businessProfileCity?: string | null;
  businessProfileUf?: string | null;
  preferencesUfs: string[];
  preferencesCity: string;
  distanceFromReferenceKm?: number | null;
  onClearLocation: () => void;
  className?: string;
};

export function RadarLocationBanner({
  businessProfileCity,
  businessProfileUf,
  preferencesUfs,
  preferencesCity,
  distanceFromReferenceKm,
  onClearLocation,
  className,
}: RadarLocationBannerProps) {
  const hasLocation =
    preferencesUfs.length > 0 || Boolean(preferencesCity.trim());
  const hasBusinessLocation =
    Boolean(businessProfileCity) || Boolean(businessProfileUf);

  if (!hasLocation && !hasBusinessLocation) return null;

  const locationLabel = preferencesCity.trim()
    ? `${preferencesCity}${businessProfileUf ? `, ${businessProfileUf}` : ""}`
    : preferencesUfs.length > 0
      ? preferencesUfs.join(", ")
      : businessProfileCity
        ? `${businessProfileCity}${businessProfileUf ? `, ${businessProfileUf}` : ""}`
        : businessProfileUf ?? "";

  const radiusText =
    typeof distanceFromReferenceKm === "number"
      ? ` em um raio de ${distanceFromReferenceKm} km`
      : "";

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-2xl border border-blue-500/20 bg-blue-500/8 px-4 py-2.5",
        className
      )}
    >
      <MapPin className="h-4 w-4 shrink-0 text-blue-400" />
      <span className="text-sm text-blue-200">
        {hasBusinessLocation && !preferencesCity.trim() ? (
          <>
            Exibindo oportunidades proximas a cidade vinculada ao seu CNPJ
            {radiusText}.
          </>
        ) : (
          <>
            Exibindo oportunidades em {locationLabel}
            {radiusText}.
          </>
        )}
      </span>
      {hasLocation && (
        <button
          type="button"
          onClick={onClearLocation}
          className="ml-auto shrink-0 rounded-full p-1 text-blue-400 transition hover:bg-blue-500/20 hover:text-blue-200"
          aria-label="Limpar localizacao"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
