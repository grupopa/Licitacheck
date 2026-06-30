/**
 * config.ts
 *
 * Configuração centralizada para integração com o AI Lab.
 * Todas as variáveis de ambiente e constantes ficam aqui.
 */

import { serverEnv } from "@/server/config/env";

export const aiLabConfig = {
  /**
   * URL base do serviço AI Lab
   */
  baseUrl: (): string => serverEnv.AI_LAB_BASE_URL ?? "https://ai-lab-553364876432.southamerica-east1.run.app",

  /**
   * API key server-to-server
   */
  apiKey: (): string => serverEnv.AI_LAB_API_KEY ?? "",

  /**
   * Admin key para provisionamento
   */
  adminKey: (): string => serverEnv.AI_LAB_ADMIN_KEY ?? "",

  /**
   * Feature flag principal
   */
  enabled: (): boolean => serverEnv.AI_LAB_ENABLED ?? false,

  /**
   * Feature flags por capacidade
   */
  chatEnabled: (): boolean => (serverEnv.AI_LAB_ENABLED ?? false) && (serverEnv.AI_LAB_CHAT_ENABLED ?? true),
  analysisEnabled: (): boolean => (serverEnv.AI_LAB_ENABLED ?? false) && (serverEnv.AI_LAB_ANALYSIS_ENABLED ?? true),
  recursoEnabled: (): boolean => (serverEnv.AI_LAB_ENABLED ?? false) && (serverEnv.AI_LAB_RECURSO_ENABLED ?? true),
  searchEnabled: (): boolean => (serverEnv.AI_LAB_ENABLED ?? false) && (serverEnv.AI_LAB_SEARCH_ENABLED ?? true),
  pncpEnabled: (): boolean => (serverEnv.AI_LAB_ENABLED ?? false) && (serverEnv.AI_LAB_PNCP_ENABLED ?? true),
  radarEnabled: (): boolean => (serverEnv.AI_LAB_ENABLED ?? false) && (serverEnv.AI_LAB_RADAR_ENABLED ?? true),
  intelligenceEnabled: (): boolean => (serverEnv.AI_LAB_ENABLED ?? false) && (serverEnv.AI_LAB_INTELLIGENCE_ENABLED ?? true),

  /**
   * Timeouts
   */
  chatTimeoutMs: (): number => serverEnv.AI_LAB_CHAT_TIMEOUT_MS ?? 30_000,
  analysisTimeoutMs: (): number => 15 * 60 * 1000, // 15 minutos
  jobPollIntervalMs: 3_000,
  jobMaxWaitMs: 15 * 60 * 1000,

  /**
   * Headers padrão para requisições
   */
  defaultHeaders: (apiKey: string): Record<string, string> => ({
    "X-API-Key": apiKey,
    "Content-Type": "application/json",
  }),
} as const;
