import { NextResponse } from "next/server";

import { accountProfileSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { issueEmailVerification } from "@/server/auth/email-verification";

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
          billingAddress: user.billingAddress ?? ""
        }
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
