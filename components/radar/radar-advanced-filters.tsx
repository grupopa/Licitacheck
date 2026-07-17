"use client";

import type { RadarQuickPreset, RadarSortOption } from "./radar-types";
import { FilterSelect } from "./radar-filter-controls";

type RadarAdvancedFiltersProps = {
  sortBy: RadarSortOption;
  quickPreset: RadarQuickPreset;
  onSortByChange: (value: RadarSortOption) => void;
  onQuickPresetChange: (value: RadarQuickPreset) => void;
  closingSoonFilter: boolean;
  onClosingSoonFilterChange: (value: boolean) => void;
};

export function RadarAdvancedFilters({
  sortBy,
  quickPreset,
  onSortByChange,
  onQuickPresetChange,
  closingSoonFilter,
  onClosingSoonFilterChange,
}: RadarAdvancedFiltersProps) {
  return (
    <div className="mt-4 grid gap-3 border-t border-neutral-200 pt-4 sm:grid-cols-2 md:grid-cols-4">
      <FilterSelect
        label="Distância"
        value={sortBy === "nearest" ? "nearest" : ""}
        onChange={(value) => onSortByChange(value === "nearest" ? "nearest" : "relevance")}
        options={[
          { value: "", label: "Qualquer" },
          { value: "nearest", label: "Mais próximas" },
        ]}
      />
      <label className="min-w-36 flex-1 text-xs font-medium text-neutral-500">
        Prazo
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            className={`h-10 flex-1 rounded-2xl border px-3 text-sm transition-all duration-200 ${
              closingSoonFilter
                ? "border-amber-200 bg-amber-50 text-amber-700 shadow-sm"
                : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"
            }`}
            onClick={() => onClosingSoonFilterChange(!closingSoonFilter)}
          >
            {closingSoonFilter ? "Até 7 dias ✓" : "Até 7 dias"}
          </button>
        </div>
      </label>
      <FilterSelect
        label="Recomendação IA"
        value={
          quickPreset === "prioritize_ai"
            ? "prioritize_ai"
            : quickPreset === "analyze_ai"
              ? "analyze_ai"
              : quickPreset === "risk_ai"
                ? "risk_ai"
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
      <FilterSelect
        label="Valor estimado"
        value={
          quickPreset === "high_value"
            ? "high_value"
            : quickPreset === "without_value"
              ? "without_value"
              : ""
        }
        onChange={(value) =>
          onQuickPresetChange((value || "all") as RadarQuickPreset)
        }
        options={[
          { value: "", label: "Qualquer" },
          { value: "high_value", label: "Acima de R$ 100k" },
          { value: "without_value", label: "Sem valor estimado" },
        ]}
      />
    </div>
  );
}
