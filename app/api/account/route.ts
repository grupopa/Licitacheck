import { NextResponse } from "next/server";

import { formatCnpj, normalizeCnpj } from "@/lib/cnpj";
import { accountProfileSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { issueEmailVerification } from "@/server/auth/email-verification";
import {
  clearUserBusinessProfile,
  syncUserBusinessProfile
} from "@/server/services/account/user-business-profile-service";
import { hasGrantedConsent } from "@/server/services/privacy/privacy-service";

function normalizeOptional(value?: string) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

export async function PATCH(request: Request) {
  try {
    const currentUser = await requireCurrentUserForApi(request);
    const payload = accountProfileSchema.parse(await request.json());
    const normalizedEmail = payload.email.trim().toLowerCase();
    const isEmailChanged = normalizedEmail !== currentUser.email.toLowerCase();

    const existingUser = await prisma.user.findFirst({
      where: {
        email: normalizedEmail,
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
    const digestEnabled = payload.opportunityDigestEnabled === true;
    const digestEmail = normalizeOptional(payload.opportunityDigestEmail) ?? user.email;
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

      const synced = await syncUserBusinessProfile({
        userId: currentUser.id,
        cnpj: normalizedBusinessCnpj,
        digestEnabled,
        digestEmail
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
        keywordHints: synced.keywordHints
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
          opportunityDigestEnabled: normalizedBusinessCnpj ? digestEnabled : false,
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
