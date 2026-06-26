import { STATE_PORTAL_REGISTRY, getEnabledPortals } from "@/server/services/radar/portal-connectors/statePortalRegistry";
import type { StatePortalEntry } from "@/server/services/radar/portal-connectors/types";

export type StatePortalCatalogSummary = {
  total: number;
  enabled: number;
  disabled: number;
  byPriority: Record<StatePortalEntry["priority"], number>;
  byType: Record<StatePortalEntry["type"], number>;
  enabledUfs: string[];
};

export type StatePortalCatalogSnapshot = {
  portals: StatePortalEntry[];
  summary: StatePortalCatalogSummary;
};

export type StatePortalCatalogQuery = {
  enabledOnly?: boolean;
  uf?: string;
};

function normalizeUf(value: string | undefined | null) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function createEmptySummary(): StatePortalCatalogSummary {
  return {
    total: 0,
    enabled: 0,
    disabled: 0,
    byPriority: { alta: 0, media: 0, baixa: 0 },
    byType: { api: 0, html: 0, browser: 0, hybrid: 0 },
    enabledUfs: [],
  };
}

export function getStatePortalCatalog(query: StatePortalCatalogQuery = {}): StatePortalCatalogSnapshot {
  const uf = normalizeUf(query.uf);
  const enabledOnly = query.enabledOnly === true;

  let portals = enabledOnly ? getEnabledPortals() : STATE_PORTAL_REGISTRY;

  if (uf) {
    portals = portals.filter((portal) => portal.uf === uf);
  }

  const summary = createEmptySummary();
  summary.total = portals.length;

  for (const portal of STATE_PORTAL_REGISTRY) {
    summary.byPriority[portal.priority] += 1;
    summary.byType[portal.type] += 1;

    if (portal.enabled) {
      summary.enabled += 1;
      summary.enabledUfs.push(portal.uf);
    } else {
      summary.disabled += 1;
    }
  }

  if (uf) {
    summary.enabledUfs = summary.enabledUfs.filter((stateUf) => stateUf === uf);
    summary.enabled = portals.filter((portal) => portal.enabled).length;
    summary.disabled = portals.filter((portal) => !portal.enabled).length;
  }

  return { portals, summary };
}
