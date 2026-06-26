export { BaseAgent, type AgentRunResult, type AgentConfig } from "./agent-interface";
export { ComplianceAgent } from "./compliance-agent";
export { ProposalAgent } from "./proposal-agent";
export { ContractAgent } from "./contract-agent";

import { ComplianceAgent } from "./compliance-agent";
import { ProposalAgent } from "./proposal-agent";
import { ContractAgent } from "./contract-agent";

export const ALL_AGENTS = [
  new ComplianceAgent(),
  new ProposalAgent(),
  new ContractAgent(),
];