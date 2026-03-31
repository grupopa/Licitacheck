import type { PortalCatalogEntry } from "@/src/config/portal-catalog";
import { bllMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/bll/bll.strategy";
import { bncMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/bnc/bnc.strategy";
import { comprasGovMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/comprasgov/comprasgov.strategy";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";
import type { PortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/base.strategy";

const strategyMap = new Map<string, PortalMonitoringStrategy>([
  [bllMonitoringStrategy.portalId, bllMonitoringStrategy],
  [bncMonitoringStrategy.portalId, bncMonitoringStrategy],
  [comprasGovMonitoringStrategy.portalId, comprasGovMonitoringStrategy]
]);

export function resolvePortalMonitoringStrategy(portal: PortalCatalogEntry) {
  return strategyMap.get(portal.id) ?? genericSessionMonitoringStrategy;
}

