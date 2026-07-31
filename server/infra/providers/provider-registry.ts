import { serverEnv } from "@/server/config/env";
import type { ProcurementProviderRegistry } from "@/server/infra/providers/interfaces/procurement-providers";
import { MockCeisCnepProvider } from "@/server/infra/providers/mock/mock-ceis-cnep-provider";
import { MockPncpProvider } from "@/server/infra/providers/mock/mock-pncp-provider";
import { MockSicafProvider } from "@/server/infra/providers/mock/mock-sicaf-provider";
import { MockTcuProvider } from "@/server/infra/providers/mock/mock-tcu-provider";
import { RealCeisCnepProvider } from "@/server/infra/providers/real/real-ceis-cnep-provider";
import { RealPncpProvider } from "@/server/infra/providers/real/real-pncp-provider";
import { RealTcuProvider } from "@/server/infra/providers/real/real-tcu-provider";

type ProviderRegistryOverrides = Partial<ProcurementProviderRegistry>;

export function createProcurementProviderRegistry(
  overrides: ProviderRegistryOverrides = {}
): ProcurementProviderRegistry {
  return {
    pncpProvider:
      overrides.pncpProvider ??
      (serverEnv.REAL_PNCP_PROVIDER_ENABLED
        ? new RealPncpProvider({
            fallbackProvider: new MockPncpProvider()
          })
        : new MockPncpProvider()),
    ceisCnepProvider:
      overrides.ceisCnepProvider ??
      (serverEnv.REAL_TRANSPARENCIA_PROVIDER_ENABLED &&
      serverEnv.transparenciaApiToken
        ? new RealCeisCnepProvider({
            apiToken: serverEnv.transparenciaApiToken
          })
        : new MockCeisCnepProvider()),
    tcuProvider:
      overrides.tcuProvider ??
      (serverEnv.REAL_TCU_PROVIDER_ENABLED
        ? new RealTcuProvider()
        : new MockTcuProvider()),
    sicafProvider: overrides.sicafProvider ?? new MockSicafProvider()
  };
}

export type ProcurementProviderFactoryInput = Partial<
  Pick<
    ProcurementProviderRegistry,
    "pncpProvider" | "ceisCnepProvider" | "tcuProvider" | "sicafProvider"
  >
>;

export const procurementProviderRegistry = createProcurementProviderRegistry();
