import type { PortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/base.strategy";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";
import { pollBatchListSessionPortal } from "@/src/modules/monitoring-v2/strategies/shared/batchlist-session.strategy";

export const bncMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "bnc",
  mode: "session_ajax",
  async bootstrapFromUrl(input) {
    const base = await genericSessionMonitoringStrategy.bootstrapFromUrl(input);
    return {
      ...base,
      title: base.title || "BNC - item monitorado",
      metadata: {
        ...(base.metadata ?? {}),
        portal: "bnc"
      }
    };
  },
  async poll(input) {
    return pollBatchListSessionPortal(input, {
      portalId: "bnc",
      defaultOrigin: "https://bnccompras.com",
      diagnosticsSource: "bnc-batchlist"
    });
  }
};
