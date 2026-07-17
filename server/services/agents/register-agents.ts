import { registerJob } from "@/server/jobs/job-registry";
import { ComplianceAgent } from "./compliance-agent";
import { ProposalAgent } from "./proposal-agent";
import { MonitoringAgent } from "./monitoring-agent";
import { PricingAgent } from "./pricing-agent";
import { radarSyncJobHandler } from "@/server/jobs/radar-sync-job";

export function registerAgents(): void {
  const agents = [
    new ComplianceAgent(),
    new ProposalAgent(),
    new MonitoringAgent(),
    new PricingAgent(),
  ];

  for (const agent of agents) {
    registerJob({
      id: agent.id,
      name: agent.name,
      schedule: agent.schedule,
      enabled: true,
      timeoutMs: 5 * 60 * 1000,
      handler: async () => {
        const result = await agent.execute();
        return {
          success: result.success,
          message: result.message,
          recordsProcessed: result.recordsProcessed,
          durationMs: result.durationMs,
        };
      },
    });
  }

  // Register Radar sync job (every 10 minutes)
  registerJob({
    id: "sync-radar-from-ai-lab",
    name: "Sync Radar Opportunities from AI Lab",
    schedule: "*/10 * * * *",
    enabled: true,
    timeoutMs: 10 * 60 * 1000,
    handler: radarSyncJobHandler,
  });
}
