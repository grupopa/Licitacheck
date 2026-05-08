"use client";

import type { RadarQuickPreset, RadarSortOption } from "./radar-types";
import { FilterSelect } from "./radar-opportunities-panel";

type RadarAdvancedFiltersProps = {
  sortBy: RadarSortOption;
  quickPreset: RadarQuickPreset;
  onSortByChange: (value: RadarSortOption) => void;
  onQuickPresetChange: (value: RadarQuickPreset) => void;
};

export function RadarAdvancedFilters({
  sortBy,
  quickPreset,
  onSortByChange,
  onQuickPresetChange,
}: RadarAdvancedFiltersProps) {
  return (
    <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2 md:grid-cols-4">
      <FilterSelect
        label="Distância"
        value={sortBy === "nearest" ? "nearest" : ""}
        onChange={(value) => onSortByChange(value === "nearest" ? "nearest" : "relevance")}
        options={[
          { value: "", label: "Qualquer" },
          { value: "nearest", label: "Mais próximas" },
        ]}
      />
      <FilterSelect
        label="Prazo"
        value={
          quickPreset === "critical"
            ? "critical"
            : quickPreset === "open"
              ? "open"
              : ""
        }
        onChange={(value) =>
          onQuickPresetChange((value || "all") as RadarQuickPreset)
        }
        options={[
          { value: "", label: "Todos" },
          { value: "open", label: "Em aberto" },
          { value: "critical", label: "Até 48h" },
        ]}
      />
      <FilterSelect
        label="Prioridade"
        value={
          quickPreset === "risk_ai"
            ? "risk_ai"
            : quickPreset === "monitor_ai"
              ? "monitor_ai"
            : quickPreset === "critical"
              ? "critical"
              : ""
        }
        onChange={(value) =>
          onQuickPresetChange((value || "all") as RadarQuickPreset)
        }
        options={[
          { value: "", label: "Todos" },
          { value: "risk_ai", label: "Fora do perfil" },
          { value: "monitor_ai", label: "Monitorar" },
          { value: "critical", label: "Prazo até 48h" },
        ]}
      />
      <FilterSelect
        label="Recomendação"
        value={
          quickPreset === "prioritize_ai"
            ? "prioritize_ai"
            : quickPreset === "analyze_ai"
              ? "analyze_ai"
              : quickPreset === "monitor_ai"
                ? "monitor_ai"
              : ""
        }
        onChange={(value) =>
          onQuickPresetChange((value || "all") as RadarQuickPreset)
        }
        options={[
          { value: "", label: "Todas" },
          { value: "prioritize_ai", label: "Alta prioridade" },
          { value: "analyze_ai", label: "Avaliar restrições" },
          { value: "risk_ai", label: "Fora do perfil" },
          { value: "monitor_ai", label: "Monitorar" },
        ]}
      />
    </div>
  );
}
