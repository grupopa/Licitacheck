import { beforeEach, describe, expect, it, vi } from "vitest";

const findBusinessProfileMock = vi.hoisted(() => vi.fn());
const findRadarPreferenceMock = vi.hoisted(() => vi.fn());

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    userBusinessProfile: {
      findUnique: findBusinessProfileMock,
    },
    radarPreference: {
      findUnique: findRadarPreferenceMock,
    },
  },
}));

import {
  isInitialOnboardingRequired,
  resolveAuthenticatedAppEntryPath,
} from "@/server/auth/session";

describe("auth session onboarding routing", () => {
  beforeEach(() => {
    findBusinessProfileMock.mockReset();
    findRadarPreferenceMock.mockReset();
  });

  it("keeps the user in onboarding until company identity and radar preferences exist", async () => {
    findBusinessProfileMock.mockResolvedValue({
      cnpj: "12345678000195",
      companyName: null,
      tradeName: null,
      primaryCnaeCode: null,
      primaryCnaeDescription: null,
    });
    findRadarPreferenceMock.mockResolvedValue({
      keywords: "software",
      ufs: ["ES"],
      modalities: [],
      city: "",
    });

    await expect(isInitialOnboardingRequired("user-1")).resolves.toBe(true);
    await expect(resolveAuthenticatedAppEntryPath("user-1")).resolves.toBe(
      "/onboarding",
    );
  });

  it("routes to the dashboard only after the business profile is complete", async () => {
    findBusinessProfileMock.mockResolvedValue({
      cnpj: "12345678000195",
      companyName: "Empresa Teste",
      tradeName: "Empresa Teste",
      primaryCnaeCode: "6201501",
      primaryCnaeDescription: "Desenvolvimento de software",
    });
    findRadarPreferenceMock.mockResolvedValue({
      keywords: "software",
      ufs: ["ES"],
      modalities: ["Pregao Eletronico"],
      city: "Vitoria",
    });

    await expect(isInitialOnboardingRequired("user-2")).resolves.toBe(false);
    await expect(resolveAuthenticatedAppEntryPath("user-2")).resolves.toBe(
      "/inicio",
    );
  });
});
