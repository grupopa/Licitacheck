import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { ensureUserSubscription } from "@/server/billing/plan-service";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createUserSession } from "@/server/auth/session";
import {
  assertLoginAttemptAllowed,
  assertRegistrationAttemptAllowed,
  clearLoginThrottle,
  clearRegistrationThrottle,
  recordFailedLoginAttempt,
  recordFailedRegistrationAttempt
} from "@/server/security/auth-throttle";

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
  role?: "ADMIN" | "CUSTOMER";
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  await assertRegistrationAttemptAllowed({
    ipAddress: input.ipAddress
  });

  const email = normalizeEmail(input.email);
  const existingUser = await prisma.user.findUnique({
    where: {
      email
    }
  });

  if (existingUser) {
    await recordFailedRegistrationAttempt({
      ipAddress: input.ipAddress
    });

    throw new AppError({
      message: "Já existe uma conta com este e-mail.",
      code: "EMAIL_ALREADY_IN_USE",
      statusCode: 409
    });
  }

  try {
    const passwordHash = await hashPassword(input.password);

    const user = await prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        passwordHash,
        role: input.role ?? "CUSTOMER"
      }
    });

    await ensureUserSubscription(user.id);
    const session = await createUserSession({
      userId: user.id,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress
    });

    await clearRegistrationThrottle({
      ipAddress: input.ipAddress
    });

    authLogger.info("Registered user account.", {
      userId: user.id,
      email
    });

    return {
      user,
      session
    };
  } catch (error) {
    await recordFailedRegistrationAttempt({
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
