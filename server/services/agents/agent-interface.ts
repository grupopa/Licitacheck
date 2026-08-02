import { logger } from "@/server/infra/logging/logger";

export type AgentRunResult = {
  agentId: string;
  success: boolean;
  recordsProcessed: number;
  actionsTaken: number;
  alertsGenerated: number;
  message: string;
  durationMs: number;
};

export type AgentConfig = {
  id: string;
  name: string;
  description: string;
  schedule: string;
  enabled: boolean;
};

export abstract class BaseAgent {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly schedule: string;

  protected log = logger.child({ scope: "agent" });

  abstract execute(): Promise<AgentRunResult>;
}