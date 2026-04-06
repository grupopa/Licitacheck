import type { PortalMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/base.strategy";
import { genericSessionMonitoringStrategy } from "@/src/modules/monitoring-v2/strategies/generic/generic-session.strategy";
import { pollBatchListSessionPortal } from "@/src/modules/monitoring-v2/strategies/shared/batchlist-session.strategy";

export const bllMonitoringStrategy: PortalMonitoringStrategy = {
  portalId: "bll",
  mode: "session_ajax",
  async bootstrapFromUrl(input) {
    const base = await genericSessionMonitoringStrategy.bootstrapFromUrl(input);
    return {
      ...base,
      title: base.title || "BLL - item monitorado",
      metadata: {
        ...(base.metadata ?? {}),
        portal: "bll"
      }
    };
  },
  async poll(input) {
    return pollBatchListSessionPortal(input, {
      portalId: "bll",
      defaultOrigin: "https://bllcompras.com",
      diagnosticsSource: "bll-batchlist"
    });
  }
};
