import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { ensureUserSubscription } from "@/server/billing/plan-service";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createUserSession } from "@/server/auth/session";
import { issueEmailVerification } from "@/server/auth/email-verification";
import {
  assertLoginAttemptAllowed,
  assertRegistrationAttemptAllowed,
  clearLoginThrottle,
  clearRegistrationThrottle,
  recordFailedLoginAttempt,
  recordFailedRegistrationAttempt
} from "@/server/security/auth-throttle";
import {
  ensureRegistrationConsents,
  updateOptionalConsents
} from "@/server/services/privacy/privacy-service";

const authLogger = logger.child({
  scope: "auth-service"
});

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
  acceptTerms?: boolean;
  acceptPrivacyPolicy?: boolean;
  marketingEmailConsent?: boolean;
  radarPersonalizationConsent?: boolean;
  role?: "ADMIN" | "CUSTOMER";
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const email = normalizeEmail(input.email);

  await assertRegistrationAttemptAllowed({
    email,
    ipAddress: input.ipAddress
  });

  const existingUser = await prisma.user.findUnique({
    where: {
      email
    }
  });

  if (existingUser) {
    if (existingUser.emailVerifiedAt) {
      await recordFailedRegistrationAttempt({
        email,
        ipAddress: input.ipAddress
      });

      authLogger.warn("Registration requested for an already active account.", {
        email
      });

      // Return a generic success-like flow to avoid account enumeration via API response.
      return {
        user: existingUser
      };
    }

    const passwordHash = await hashPassword(input.password);
    const user = await prisma.user.update({
      where: {
        id: existingUser.id
      },
      data: {
        name: input.name.trim(),
        passwordHash
      }
    });

    await ensureUserSubscription(user.id, input.role === "ADMIN" ? "ENTERPRISE" : "FREE_TRIAL");
    await ensureRegistrationConsents({
      userId: user.id,
      acceptTerms: input.role === "ADMIN" ? true : input.acceptTerms === true,
      acceptPrivacyPolicy: input.role === "ADMIN" ? true : input.acceptPrivacyPolicy === true,
      source: "register",
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    });

    if (input.role !== "ADMIN") {
      await updateOptionalConsents({
        userId: user.id,
        marketingEmail: input.marketingEmailConsent === true,
        radarPersonalization: input.radarPersonalizationConsent === true,
        source: "register",
        ipAddress: input.ipAddress,
        userAgent: input.userAgent
      });
    }

    await issueEmailVerification({
      userId: user.id,
      email: user.email,
      name: user.name
    });

    await clearRegistrationThrottle({
      email,
      ipAddress: input.ipAddress
    });

    authLogger.info("Reissued verification for pending user account.", {
      userId: user.id,
      email
    });

    return {
      user
    };
  }

  try {
    const passwordHash = await hashPassword(input.password);

    const user = await prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        passwordHash,
        role: input.role ?? "CUSTOMER",
        emailVerifiedAt: input.role === "ADMIN" ? new Date() : null
      }
    });

    await ensureUserSubscription(user.id, input.role === "ADMIN" ? "ENTERPRISE" : "FREE_TRIAL");
    await ensureRegistrationConsents({
      userId: user.id,
      acceptTerms: input.role === "ADMIN" ? true : input.acceptTerms === true,
      acceptPrivacyPolicy: input.role === "ADMIN" ? true : input.acceptPrivacyPolicy === true,
      source: "register",
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    });

    if (input.role !== "ADMIN") {
      await updateOptionalConsents({
        userId: user.id,
        marketingEmail: input.marketingEmailConsent === true,
        radarPersonalization: input.radarPersonalizationConsent === true,
        source: "register",
        ipAddress: input.ipAddress,
        userAgent: input.userAgent
      });
    }

    if (!user.emailVerifiedAt) {
      await issueEmailVerification({
        userId: user.id,
        email: user.email,
        name: user.name
      });
    }

    await clearRegistrationThrottle({
      email,
      ipAddress: input.ipAddress
    });

    authLogger.info("Registered user account.", {
      userId: user.id,
      email
    });

    return {
      user
    };
  } catch (error) {
    await recordFailedRegistrationAttempt({
      email,
      ipAddress: input.ipAddress
    });

    throw error;
  }
}

export async function authenticateUser(input: {
  email: string;
  password: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const email = normalizeEmail(input.email);

  await assertLoginAttemptAllowed({
    email,
    ipAddress: input.ipAddress
  });

  const user = await prisma.user.findUnique({
    where: {
      email
    }
  });

  if (!user?.passwordHash) {
    await recordFailedLoginAttempt({
      email,
      ipAddress: input.ipAddress
    });

    throw new AppError({
      message: "E-mail ou senha inválidos.",
      code: "INVALID_CREDENTIALS",
      statusCode: 401
    });
  }

  const isPasswordValid = await verifyPassword(input.password, user.passwordHash);

  if (!isPasswordValid) {
    await recordFailedLoginAttempt({
      email,
      ipAddress: input.ipAddress
    });

    throw new AppError({
      message: "E-mail ou senha inválidos.",
      code: "INVALID_CREDENTIALS",
      statusCode: 401
    });
  }

  if (!user.emailVerifiedAt) {
    throw new AppError({
      message:
        "Sua conta ainda não foi ativada. Verifique o e-mail cadastrado antes de entrar.",
      code: "EMAIL_NOT_VERIFIED",
      statusCode: 403
    });
  }

  await clearLoginThrottle({
    email,
    ipAddress: input.ipAddress
  });

  await ensureUserSubscription(user.id);
  const session = await createUserSession({
    userId: user.id,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  });

  authLogger.info("Authenticated user.", {
    userId: user.id,
    email
  });

  return {
    user,
    session
  };
}

