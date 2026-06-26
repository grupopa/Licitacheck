import { registerJob } from "@/server/jobs/job-registry";
import { ComplianceAgent } from "./compliance-agent";
import { ProposalAgent } from "./proposal-agent";
import { ContractAgent } from "./contract-agent";
import { MonitoringAgent } from "./monitoring-agent";
import { PricingAgent } from "./pricing-agent";
import { PregaoAgent } from "./pregao-agent";

export function registerAgents(): void {
  const agents = [
    new ComplianceAgent(),
    new ProposalAgent(),
    new ContractAgent(),
    new MonitoringAgent(),
    new PricingAgent(),
    new PregaoAgent(),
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
}
