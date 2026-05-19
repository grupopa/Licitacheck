import { NextResponse } from "next/server";

import { formatCnpj, normalizeCnpj } from "@/lib/cnpj";
import { parseCnpjListInput } from "@/lib/cnpj-list";
import {
  getPlanKeyLabel,
  getPlanLinkedCnpjLimit,
  MAX_SELF_SERVICE_LINKED_CNPJS
} from "@/lib/constants";
import type { z } from "zod";
import { accountProfileSchema } from "@/lib/validators";
import {
  buildInsensitiveEmailFilter,
  normalizeEmailAddress
} from "@/server/auth/email-address";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { issueEmailVerification } from "@/server/auth/email-verification";
import { logger } from "@/server/logging/logger";
import {
  clearUserBusinessProfile,
  syncUserBusinessProfile
} from "@/server/services/account/user-business-profile-service";
import { hasGrantedConsent } from "@/server/services/privacy/privacy-service";
import {
  buildRadarPreferencesFromBusinessProfile,
  saveRadarPreferencesForUser
} from "@/server/services/radar/radar-preference-personalization-service";
import { sendWeeklyOpportunityDigestForUser } from "@/server/services/radar/radar-opportunity-digest-service";

const accountRouteLogger = logger.child({
  scope: "api-account"
});

function normalizeOptional(value?: string) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function formatCnpjLines(cnpjs: string[]) {
  return cnpjs.map((cnpj) => formatCnpj(cnpj)).join("\n");
}

function normalizeCnpjListForCompare(cnpjs: string[] | null | undefined) {
  return [...new Set((cnpjs ?? []).map((cnpj) => normalizeCnpj(cnpj)).filter(Boolean))].sort();
}

function hasSameCnpjList(left: string[], right: string[]) {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((value, index) => value === right[index]);
}

export async function PATCH(request: Request) {
  try {
    const currentUser = await requireCurrentUserForApi(request);
    const payload = accountProfileSchema.parse(await request.json());
    const normalizedEmail = normalizeEmailAddress(payload.email);
    const isEmailChanged = normalizedEmail !== currentUser.email.toLowerCase();

    const existingUser = await prisma.user.findFirst({
      where: {
        email: buildInsensitiveEmailFilter(normalizedEmail),
        id: {
          not: currentUser.id
        }
      },
      select: {
        id: true
      }
    });

    if (existingUser) {
      throw new AppError({
        message: "Já existe outra conta usando este e-mail.",
        code: "EMAIL_ALREADY_IN_USE",
        statusCode: 409
      });
    }
    const currentBusinessProfile = await prisma.userBusinessProfile.findUnique({
      where: {
        userId: currentUser.id
      },
      select: {
        cnpj: true,
        additionalCnpjs: true,
        opportunityDigestEnabled: true,
        opportunityDigestEmail: true,
        weeklyOpportunityDigestEnabled: true,
        dailyOpportunityDigestEnabled: true
      }
    });

    const user = await prisma.user.update({
      where: {
        id: currentUser.id
      },
      data: {
        name: payload.name.trim(),
        email: normalizedEmail,
        emailVerifiedAt: isEmailChanged ? null : currentUser.emailVerifiedAt,
        phone: normalizeOptional(payload.phone),
        companyName: normalizeOptional(payload.companyName),
        jobTitle: normalizeOptional(payload.jobTitle),
        billingEmail: normalizeOptional(payload.billingEmail),
        billingDocument: normalizeOptional(payload.billingDocument),
        billingAddress: normalizeOptional(payload.billingAddress)
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        companyName: true,
        jobTitle: true,
        billingEmail: true,
        billingDocument: true,
        billingAddress: true
      }
    });

    const rawBusinessCnpj = payload.businessCnpj?.trim() ?? "";
    const normalizedBusinessCnpj = rawBusinessCnpj ? normalizeCnpj(rawBusinessCnpj) : "";
    const parsedAdditionalCnpjs = parseCnpjListInput(payload.additionalBusinessCnpjs ?? "");
    if (parsedAdditionalCnpjs.invalidEntries.length > 0) {
      throw new AppError({
        message: "Informe apenas CNPJs adicionais validos.",
        code: "INVALID_ADDITIONAL_CNPJ",
        statusCode: 400
      });
    }
    const additionalBusinessCnpjs = parsedAdditionalCnpjs.normalizedCnpjs.filter(
      (cnpj) => cnpj !== normalizedBusinessCnpj
    );
    if (!normalizedBusinessCnpj && additionalBusinessCnpjs.length > 0) {
      throw new AppError({
        message: "Informe um CNPJ principal antes de adicionar CNPJs adicionais.",
        code: "PRIMARY_CNPJ_REQUIRED",
        statusCode: 400
      });
    }
    const linkedCnpjCount = normalizedBusinessCnpj ? 1 + additionalBusinessCnpjs.length : 0;
    const planLinkedCnpjLimit = getPlanLinkedCnpjLimit(currentUser.subscription.plan.key);
    if (linkedCnpjCount > MAX_SELF_SERVICE_LINKED_CNPJS) {
      throw new AppError({
        message:
          "Para vincular mais de 2 CNPJs, entre em contato com o time comercial para validacao.",
        code: "CNPJ_LIMIT_CONTACT_REQUIRED",
        statusCode: 403
      });
    }
    if (linkedCnpjCount > planLinkedCnpjLimit) {
      const planLabel = getPlanKeyLabel(currentUser.subscription.plan.key);
      throw new AppError({
        message:
          `Seu plano atual (${planLabel}) permite ate ${planLinkedCnpjLimit} CNPJ por conta. ` +
          "Atualize para o plano Empresa para usar até 2 CNPJs.",
        code: "PLAN_CNPJ_LIMIT_REACHED",
        statusCode: 403
      });
    }
    const digestEnabled = payload.opportunityDigestEnabled === true;
    const dailyDigestEnabled = payload.dailyOpportunityDigestEnabled === true;
    const digestEmail = normalizeOptional(payload.opportunityDigestEmail) ?? user.email;
    const previousDigestEmail =
      normalizeOptional(currentBusinessProfile?.opportunityDigestEmail ?? undefined) ??
      currentUser.email;
    const previousDigestEnabled =
      (currentBusinessProfile?.weeklyOpportunityDigestEnabled ??
        currentBusinessProfile?.opportunityDigestEnabled) === true;
    const previousPrimaryCnpj = currentBusinessProfile?.cnpj ?? "";
    const previousAdditionalCnpjs = normalizeCnpjListForCompare(
      currentBusinessProfile?.additionalCnpjs ?? []
    );
    const nextAdditionalCnpjs = normalizeCnpjListForCompare(additionalBusinessCnpjs);
    const cnpjChanged =
      previousPrimaryCnpj !== normalizedBusinessCnpj ||
      !hasSameCnpjList(previousAdditionalCnpjs, nextAdditionalCnpjs);
    const digestSettingsChanged =
      previousDigestEnabled !== digestEnabled ||
      normalizeEmailAddress(previousDigestEmail) !== normalizeEmailAddress(digestEmail);
    const shouldTriggerImmediateDigest =
      normalizedBusinessCnpj.length > 0 && digestEnabled && (cnpjChanged || digestSettingsChanged);
    let businessWarning: string | null = null;
    let businessSnapshot: {
      cnpj: string;
      companyName: string | null;
      tradeName: string | null;
      primaryCnaeCode: string | null;
      primaryCnaeDescription: string | null;
      secondaryCnaeCodes: string[];
      secondaryCnaeDescriptions: string[];
      keywordHints: string[];
      additionalCnpjs: string[];
    } | null = null;

    if (normalizedBusinessCnpj) {
      const consentGranted = await hasGrantedConsent(currentUser.id, "RADAR_PERSONALIZATION");
      if (!consentGranted) {
        throw new AppError({
          message:
            "Ative o consentimento de personalização do Radar na central LGPD antes de salvar o CNPJ.",
          code: "RADAR_PERSONALIZATION_CONSENT_REQUIRED",
          statusCode: 403
        });
      }

      const existingRadarPreferences = await prisma.radarPreference.findUnique({
        where: {
          userId: currentUser.id
        },
        select: {
          keywords: true,
          ufs: true,
          modalities: true,
          city: true,
          daysBack: true
        }
      });
      const synced = await syncUserBusinessProfile({
        userId: currentUser.id,
        cnpj: normalizedBusinessCnpj,
        digestEnabled,
        dailyDigestEnabled,
        digestEmail,
        additionalCnpjs: additionalBusinessCnpjs,
        maxLinkedCnpjs: planLinkedCnpjLimit
      });
      const normalizedPreferences = buildRadarPreferencesFromBusinessProfile({
        snapshot: synced,
        additionalSnapshots: synced.additionalSnapshots,
        existingPreferences: existingRadarPreferences
      });
      await saveRadarPreferencesForUser({
        userId: currentUser.id,
        preferences: normalizedPreferences
      });
      if (shouldTriggerImmediateDigest) {
        void sendWeeklyOpportunityDigestForUser({
          userId: currentUser.id,
          force: true
        }).catch((error) => {
          accountRouteLogger.warn("Immediate digest trigger failed after account update.", {
            userId: currentUser.id,
            error
          });
        });
      }

      const commercialFields = parseCommercialProfileFields(payload);
      await prisma.userBusinessProfile.updateMany({
        where: { userId: currentUser.id },
        data: commercialFields
      });

      businessWarning = synced.warning;
      businessSnapshot = {
        cnpj: synced.cnpj,
        companyName: synced.companyName,
        tradeName: synced.tradeName,
        primaryCnaeCode: synced.primaryCnaeCode,
        primaryCnaeDescription: synced.primaryCnaeDescription,
        secondaryCnaeCodes: synced.secondaryCnaeCodes,
        secondaryCnaeDescriptions: synced.secondaryCnaeDescriptions,
        keywordHints: synced.keywordHints,
        additionalCnpjs: synced.additionalCnpjs
      };
    } else {
      await clearUserBusinessProfile(currentUser.id);
    }

    if (isEmailChanged) {
      await prisma.userSession.deleteMany({
        where: {
          userId: currentUser.id
        }
      });

      await issueEmailVerification({
        userId: user.id,
        email: user.email,
        name: user.name
      });
    }

    return NextResponse.json(
      {
        ok: true,
        requiresEmailVerification: isEmailChanged,
        redirectTo: isEmailChanged
          ? `/verify-email/pending?email=${encodeURIComponent(user.email)}`
          : undefined,
        user: {
          name: user.name,
          email: user.email,
          phone: user.phone ?? "",
          companyName: user.companyName ?? "",
          jobTitle: user.jobTitle ?? "",
          billingEmail: user.billingEmail ?? "",
          billingDocument: user.billingDocument ?? "",
          billingAddress: user.billingAddress ?? "",
          businessCnpj: businessSnapshot?.cnpj ? formatCnpj(businessSnapshot.cnpj) : "",
          additionalBusinessCnpjs: businessSnapshot?.additionalCnpjs
            ? formatCnpjLines(businessSnapshot.additionalCnpjs)
            : "",
          opportunityDigestEnabled: normalizedBusinessCnpj ? digestEnabled : false,
          dailyOpportunityDigestEnabled: normalizedBusinessCnpj ? dailyDigestEnabled : false,
          opportunityDigestEmail:
            normalizedBusinessCnpj && digestEnabled ? digestEmail ?? user.email : ""
        },
        businessProfile: businessSnapshot
          ? {
              companyName: businessSnapshot.companyName,
              tradeName: businessSnapshot.tradeName,
              primaryCnaeCode: businessSnapshot.primaryCnaeCode,
              primaryCnaeDescription: businessSnapshot.primaryCnaeDescription,
              secondaryCnaeCodes: businessSnapshot.secondaryCnaeCodes,
              secondaryCnaeDescriptions: businessSnapshot.secondaryCnaeDescriptions,
              additionalCnpjs: businessSnapshot.additionalCnpjs.map((cnpj) => formatCnpj(cnpj)),
              keywordHints: businessSnapshot.keywordHints,
              warning: businessWarning
            }
          : null,
        businessWarning
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/account",
      fallbackMessage: "Falha ao atualizar a conta."
    });
  }
}

function splitLines(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  return value
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseMonetaryValueCents(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const digits = value.replace(/[^\d]/g, "");
  if (!digits) return null;
  const numeric = parseInt(digits, 10);
  return Number.isFinite(numeric) ? numeric * 100 : null;
}

function parseMarginPercent(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const normalized = value.replace(",", ".");
  const parsed = parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

type CommercialProfileData = {
  areasOfExpertise: string[];
  averageTicketValueCents: number | null;
  minimumMarginPercent: number | null;
  operationalCapacity: string;
  preferredAgencies: string[];
  restrictedAgencies: string[];
  avoidedKeywords: string[];
};

function parseCommercialProfileFields(
  payload: z.infer<typeof accountProfileSchema>
): CommercialProfileData {
  return {
    areasOfExpertise: splitLines(payload.commercialAreasOfExpertise),
    averageTicketValueCents: parseMonetaryValueCents(payload.commercialAverageTicketValue),
    minimumMarginPercent: parseMarginPercent(payload.commercialMinimumMarginPercent),
    operationalCapacity: payload.commercialOperationalCapacity ?? "media",
    preferredAgencies: splitLines(payload.commercialPreferredAgencies),
    restrictedAgencies: splitLines(payload.commercialRestrictedAgencies),
    avoidedKeywords: splitLines(payload.commercialAvoidedKeywords)
  };
}
