"use client";

import { useState } from "react";
import { SECTOR_TEMPLATES, type SectorTemplate } from "@/server/services/radar/sector-templates";

interface SectorFilterProps {
  selectedSectors: string[];
  onChange: (sectors: string[]) => void;
  compact?: boolean;
}

export function SectorFilter({ selectedSectors, onChange, compact = false }: SectorFilterProps) {
  const [expanded, setExpanded] = useState(!compact);

  const toggleSector = (sectorId: string) => {
    if (selectedSectors.includes(sectorId)) {
      onChange(selectedSectors.filter((s) => s !== sectorId));
    } else {
      onChange([...selectedSectors, sectorId]);
    }
  };

  const selectAll = () => {
    onChange(Object.keys(SECTOR_TEMPLATES));
  };

  const clearAll = () => {
    onChange([]);
  };

  if (compact && selectedSectors.length === 0) {
    return (
      <button
        onClick={() => setExpanded(true)}
        className="flex items-center gap-2 px-3 py-1.5 text-sm border border-dashed border-gray-300 rounded-lg hover:border-gray-400 hover:bg-gray-50"
      >
        <span>🏢</span>
        <span className="text-gray-600">Setores</span>
      </button>
    );
  }

  return (
    <div className={`rounded-lg border ${compact ? "w-full max-w-md" : "w-full"}`}>
      <div className="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
        <div className="flex items-center gap-2">
          <span className="font-medium text-gray-700">Setores de Interesse</span>
          {selectedSectors.length > 0 && (
            <span className="px-2 py-0.5 text-xs bg-blue-100 text-blue-700 rounded-full">
              {selectedSectors.length}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={selectAll}
            className="text-xs text-blue-600 hover:text-blue-800"
          >
            Todos
          </button>
          <button
            onClick={clearAll}
            className="text-xs text-gray-500 hover:text-gray-700"
          >
            Limpar
          </button>
          {compact && (
            <button
              onClick={() => setExpanded(false)}
              className="text-xs text-gray-500 hover:text-gray-700"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="p-4">
          <div className={`grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3 lg:grid-cols-4"}`}>
            {Object.values(SECTOR_TEMPLATES).map((sector) => (
              <SectorCard
                key={sector.id}
                sector={sector}
                selected={selectedSectors.includes(sector.id)}
                onClick={() => toggleSector(sector.id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface SectorCardProps {
  sector: SectorTemplate;
  selected: boolean;
  onClick: () => void;
}

function SectorCard({ sector, selected, onClick }: SectorCardProps) {
  return (
    <button
      onClick={onClick}
      className={`
        flex items-start gap-3 p-3 rounded-lg border text-left transition-all
        ${
          selected
            ? "border-blue-500 bg-blue-50 shadow-sm"
            : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
        }
      `}
    >
      <span className="text-xl">{sector.icon}</span>
      <div className="flex-1 min-w-0">
        <div className="font-medium text-sm text-gray-900">{sector.name}</div>
        <div className="text-xs text-gray-500 mt-0.5 line-clamp-2">
          {sector.keywords.slice(0, 3).join(", ")}...
        </div>
      </div>
      {selected && (
        <div className="flex-shrink-0">
          <div className="w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center">
            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        </div>
      )}
    </button>
  );
}

export default SectorFilter;
