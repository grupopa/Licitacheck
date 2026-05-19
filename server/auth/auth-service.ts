import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { Prisma } from "@prisma/client";
import { ensureBasePlansAndSettings, ensureUserSubscription } from "@/server/billing/plan-service";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createUserSession } from "@/server/auth/session";
import { provisionAiLabKey } from "@/server/services/ai/ai-lab-client";
import { serverEnv } from "@/server/config/env";
import {
  findUsersByInsensitiveEmail,
  normalizeEmailAddress
} from "@/server/auth/email-address";
import { issueEmailVerification } from "@/server/auth/email-verification";
import { getPasswordPolicyIssues } from "@/lib/security/password-policy";
import { normalizeCnpj } from "@/lib/cnpj";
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
import { assertBusinessCnpjsOwnershipAvailable } from "@/server/services/account/user-business-profile-service";
import { isUserBlocked } from "@/server/admin/admin-access-service";

const authLogger = logger.child({
  scope: "auth-service"
});

const AUTO_VERIFY_ON_EMAIL_FAILURE = serverEnv.AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE;

function isSchemaStorageUnavailable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function normalizeCompanyName(companyName: string) {
  return companyName.trim();
}

async function upsertRegistrationBusinessProfile(input: {
  userId: string;
  companyName: string;
  businessCnpj: string;
}) {
  const normalizedCompanyName = normalizeCompanyName(input.companyName);
  const normalizedBusinessCnpj = normalizeCnpj(input.businessCnpj);

  await assertBusinessCnpjsOwnershipAvailable({
    userId: input.userId,
    cnpj: normalizedBusinessCnpj
  });

  await prisma.userBusinessProfile.upsert({
    where: {
      userId: input.userId
    },
    update: {
      cnpj: normalizedBusinessCnpj,
      companyName: normalizedCompanyName
    },
    create: {
      userId: input.userId,
      cnpj: normalizedBusinessCnpj,
      companyName: normalizedCompanyName,
      tradeName: normalizedCompanyName
    }
  });
}

async function tryRecoverBootstrapAdminUser(input: {
  email: string;
  password: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const bootstrapEmail = normalizeEmailAddress(serverEnv.ADMIN_BOOTSTRAP_EMAIL ?? "");
  const bootstrapPassword = serverEnv.ADMIN_BOOTSTRAP_PASSWORD?.trim();
  const bootstrapName = serverEnv.ADMIN_BOOTSTRAP_NAME?.trim() || "Administrador LicitaCheck";

  if (!bootstrapEmail || !bootstrapPassword) {
    return false;
  }

  if (normalizeEmailAddress(input.email) !== bootstrapEmail || input.password !== bootstrapPassword) {
    return false;
  }

  const passwordIssues = getPasswordPolicyIssues(bootstrapPassword, {
    email: bootstrapEmail,
    name: bootstrapName
  });

  if (passwordIssues.length > 0) {
    authLogger.warn("Skipped bootstrap admin login recovery due invalid password policy.", {
      email: bootstrapEmail,
      issues: passwordIssues
    });
    return false;
  }

  await ensureBasePlansAndSettings();

  const passwordHash = await hashPassword(bootstrapPassword);
  const existingUsers = await findUsersByInsensitiveEmail({
    email: bootstrapEmail,
    take: 2
  });
  if (existingUsers.length > 1) {
    authLogger.error("Skipped bootstrap admin recovery due duplicate e-mail identities.", {
      email: bootstrapEmail,
      userIds: existingUsers.map((item) => item.id)
    });
    return false;
  }

  const user = existingUsers[0]
    ? await prisma.user.update({
        where: {
          id: existingUsers[0].id
        },
        data: {
          name: bootstrapName,
          email: bootstrapEmail,
          role: "ADMIN",
          passwordHash,
          emailVerifiedAt: new Date()
        }
      })
    : await prisma.user.create({
        data: {
          name: bootstrapName,
          email: bootstrapEmail,
          role: "ADMIN",
          passwordHash,
          emailVerifiedAt: new Date()
        }
      });

  await ensureUserSubscription(user.id, "ENTERPRISE");
  await ensureRegistrationConsents({
    userId: user.id,
    acceptTerms: true,
    acceptPrivacyPolicy: true,
    source: "bootstrap-login-recovery",
    ipAddress: input.ipAddress,
    userAgent: input.userAgent
  });

  authLogger.warn("Recovered bootstrap admin user during login flow.", {
    userId: user.id,
    email: user.email
  });

  return true;
}

async function ensureVerificationChannelOrAutoVerify(input: {
  userId: string;
  email: string;
  name: string;
}) {
  try {
    await issueEmailVerification({
      userId: input.userId,
      email: input.email,
      name: input.name
    });

    return {
      userWasAutoVerified: false
    };
  } catch (error) {
    authLogger.error("Failed to issue verification e-mail during registration flow.", {
      userId: input.userId,
      email: input.email,
      error
    });

    // Never auto-verify when the email delivery service is simply not configured.
    // This would silently skip activation emails in production without any notice.
    const isDeliveryNotConfigured =
      error instanceof AppError && error.code === "EMAIL_DELIVERY_NOT_CONFIGURED";

    if (isDeliveryNotConfigured) {
      throw error;
    }

    if (!AUTO_VERIFY_ON_EMAIL_FAILURE) {
      throw error;
    }

    if (!isSchemaStorageUnavailable(error) && !(error instanceof AppError)) {
      throw error;
    }

    const updatedUser = await prisma.user.update({
      where: {
        id: input.userId
      },
      data: {
        emailVerifiedAt: new Date()
      }
    });

    authLogger.warn("Auto-verified account due verification channel failure.", {
      userId: updatedUser.id,
      email: updatedUser.email
    });

    return {
      userWasAutoVerified: true
    };
  }
}

export async function registerUser(input: {
  name: string;
  companyName: string;
  businessCnpj?: string;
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
  const email = normalizeEmailAddress(input.email);

  await assertRegistrationAttemptAllowed({
    email,
    ipAddress: input.ipAddress
  });

  const existingUsers = await findUsersByInsensitiveEmail({
    email,
    take: 2
  });
  const existingUser = existingUsers[0] ?? null;

  if (existingUsers.length > 1) {
    authLogger.error("Duplicate e-mail identity detected during registration.", {
      email,
      userIds: existingUsers.map((item) => item.id)
    });

    throw new AppError({
      message:
        "Nao foi possivel concluir o cadastro com este e-mail. Entre em contato com o suporte.",
      code: "EMAIL_IDENTITY_CONFLICT",
      statusCode: 409,
      exposeMessage: true
    });
  }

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
        user: existingUser,
        emailVerificationRequired: false
      };
    }

    const passwordHash = await hashPassword(input.password);
    const user = await prisma.user.update({
      where: {
        id: existingUser.id
      },
      data: {
        name: input.name.trim(),
        companyName: normalizeCompanyName(input.companyName),
        passwordHash
      }
    });

    if (input.businessCnpj?.trim()) {
      await upsertRegistrationBusinessProfile({
        userId: user.id,
        companyName: input.companyName,
        businessCnpj: input.businessCnpj
      });
    }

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

    const verificationResult = await ensureVerificationChannelOrAutoVerify({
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
      user,
      emailVerificationRequired: !verificationResult.userWasAutoVerified
    };
  }

  try {
    const passwordHash = await hashPassword(input.password);

    const user = await prisma.user.create({
      data: {
        name: input.name.trim(),
        companyName: normalizeCompanyName(input.companyName),
        email,
        passwordHash,
        role: input.role ?? "CUSTOMER",
        emailVerifiedAt: input.role === "ADMIN" ? new Date() : null
      }
    });

    if (input.businessCnpj?.trim()) {
      await upsertRegistrationBusinessProfile({
        userId: user.id,
        companyName: input.companyName,
        businessCnpj: input.businessCnpj
      });
    }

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

    let emailVerificationRequired = false;
    if (!user.emailVerifiedAt) {
      const verificationResult = await ensureVerificationChannelOrAutoVerify({
        userId: user.id,
        email: user.email,
        name: user.name
      });
      emailVerificationRequired = !verificationResult.userWasAutoVerified;
    }

    await clearRegistrationThrottle({
      email,
      ipAddress: input.ipAddress
    });

    // Provisiona API key no AI Lab em background (não bloqueia o cadastro)
    if (serverEnv.AI_LAB_ENABLED) {
      provisionAiLabKey({
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        plan: "FREE",
      }).then((aiLabApiKey) => {
        if (aiLabApiKey) {
          return prisma.user.update({
            where: { id: user.id },
            data: { aiLabApiKey },
          });
        }
      }).catch((err: unknown) => {
        authLogger.warn("Falha ao provisionar AI Lab key no cadastro.", { userId: user.id, err });
      });
    }

    authLogger.info("Registered user account.", {
      userId: user.id,
      email
    });

    return {
      user,
      emailVerificationRequired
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
  const email = normalizeEmailAddress(input.email);
  authLogger.info("Login attempt started.", { email });

  await assertLoginAttemptAllowed({
    email,
    ipAddress: input.ipAddress
  });
  authLogger.info("Login throttle check passed.", { email });

  let userCandidates = await findUsersByInsensitiveEmail({
    email,
    take: 2
  }).catch((error) => {
    authLogger.error("STEP_FAIL: user lookup failed.", { email, error });
    throw new AppError({
      message: "Serviço temporariamente indisponível. Tente novamente em instantes.",
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
      exposeMessage: true
    });
  });
  authLogger.info("Login user lookup done.", { email, found: userCandidates.length });
  if (userCandidates.length > 1) {
    authLogger.error("Duplicate e-mail identity detected during authentication.", {
      email,
      userIds: userCandidates.map((item) => item.id)
    });

    throw new AppError({
      message: "E-mail ou senha inválidos.",
      code: "INVALID_CREDENTIALS",
      statusCode: 401
    });
  }
  let user = userCandidates[0] ?? null;

  if (!user?.passwordHash) {
    const recovered = await tryRecoverBootstrapAdminUser(input);

    if (recovered) {
      userCandidates = await findUsersByInsensitiveEmail({
        email,
        take: 2
      });

      if (userCandidates.length > 1) {
        authLogger.error("Duplicate e-mail identity detected after bootstrap recovery.", {
          email,
          userIds: userCandidates.map((item) => item.id)
        });

        throw new AppError({
          message: "E-mail ou senha inválidos.",
          code: "INVALID_CREDENTIALS",
          statusCode: 401
        });
      }

      user = userCandidates[0] ?? null;
    }
  }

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

  authLogger.info("Login password check starting.", { email, userId: user.id });
  let isPasswordValid = await verifyPassword(input.password, user.passwordHash);

  if (!isPasswordValid) {
    const recovered = await tryRecoverBootstrapAdminUser(input);

    if (recovered) {
      const refreshedCandidates = await findUsersByInsensitiveEmail({
        email,
        take: 2
      });
      if (refreshedCandidates.length > 1) {
        authLogger.error("Duplicate e-mail identity detected during password refresh check.", {
          email,
          userIds: refreshedCandidates.map((item) => item.id)
        });

        throw new AppError({
          message: "E-mail ou senha inválidos.",
          code: "INVALID_CREDENTIALS",
          statusCode: 401
        });
      }

      const refreshedUser = refreshedCandidates[0] ?? null;

      if (refreshedUser?.passwordHash) {
        const refreshedPasswordValid = await verifyPassword(input.password, refreshedUser.passwordHash);

        if (refreshedPasswordValid) {
          user = refreshedUser;
          isPasswordValid = true;
        }
      }
    }
  }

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

  if (await isUserBlocked(user.id)) {
    throw new AppError({
      message: "Sua conta está temporariamente bloqueada. Fale com o suporte.",
      code: "USER_BLOCKED",
      statusCode: 403,
      exposeMessage: true
    });
  }

  await clearLoginThrottle({
    email,
    ipAddress: input.ipAddress
  }).catch((error) => {
    authLogger.warn("STEP_WARN: clearLoginThrottle failed; throttle not reset.", { email, error });
  });
  authLogger.info("Login email/block checks passed.", { email, userId: user.id });

  await ensureUserSubscription(user.id).catch((error) => {
    authLogger.warn("STEP_FAIL: ensureUserSubscription failed, proceeding.", {
      userId: user.id,
      error
    });
  });
  authLogger.info("Login subscription ensured.", { email, userId: user.id });

  const session = await createUserSession({
    userId: user.id,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  }).catch((error) => {
    authLogger.error("STEP_FAIL: createUserSession failed.", { email, userId: user.id, error });
    throw new AppError({
      message: "Não foi possível iniciar sua sessão. Tente novamente.",
      code: "SESSION_CREATE_FAILED",
      statusCode: 503,
      exposeMessage: true
    });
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

