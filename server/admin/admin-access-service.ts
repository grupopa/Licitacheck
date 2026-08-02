import { prisma } from "@/server/infra/database/db";
import { normalizeEmailAddress } from "@/server/auth/email-address";

const BLOCKED_USERS_SETTING_KEY = "admin.blockedUsers.v1";
const BLOCKED_USERS_CACHE_TTL_MS = 15_000;

type BlockedUsersCache = {
  expiresAt: number;
  ids: Set<string>;
};

let blockedUsersCache: BlockedUsersCache | null = null;

function parseStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
}

function getSuperAdminEmailListFromEnv() {
  const configured = process.env.ADMIN_SUPER_EMAILS ?? "";
  const bootstrap = process.env.ADMIN_BOOTSTRAP_EMAIL ?? "";

  const emails = [...configured.split(/[,\n;]+/g), bootstrap]
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => normalizeEmailAddress(item));

  return [...new Set(emails)];
}

async function readBlockedUserIds() {
  const now = Date.now();

  if (blockedUsersCache && blockedUsersCache.expiresAt > now) {
    return new Set(blockedUsersCache.ids);
  }

  const setting = await prisma.siteSetting.findUnique({
    where: {
      key: BLOCKED_USERS_SETTING_KEY
    },
    select: {
      value: true
    }
  });

  const ids = new Set(parseStringArray(setting?.value));
  blockedUsersCache = {
    ids,
    expiresAt: now + BLOCKED_USERS_CACHE_TTL_MS
  };

  return new Set(ids);
}

async function persistBlockedUserIds(ids: Set<string>) {
  const value = [...ids].sort((left, right) => left.localeCompare(right, "pt-BR"));

  await prisma.siteSetting.upsert({
    where: {
      key: BLOCKED_USERS_SETTING_KEY
    },
    create: {
      key: BLOCKED_USERS_SETTING_KEY,
      value
    },
    update: {
      value
    }
  });

  blockedUsersCache = {
    ids: new Set(value),
    expiresAt: Date.now() + BLOCKED_USERS_CACHE_TTL_MS
  };
}

export async function listBlockedUserIds() {
  return readBlockedUserIds();
}

export async function isUserBlocked(userId: string) {
  try {
    const blockedIds = await readBlockedUserIds();
    return blockedIds.has(userId);
  } catch {
    return false;
  }
}

export async function setUserBlockedState(input: {
  userId: string;
  blocked: boolean;
}) {
  const blockedIds = await readBlockedUserIds();

  if (input.blocked) {
    blockedIds.add(input.userId);
  } else {
    blockedIds.delete(input.userId);
  }

  await persistBlockedUserIds(blockedIds);

  return {
    blocked: input.blocked,
    blockedIds
  };
}

export function isSuperAdminEmail(email: string | null | undefined) {
  if (!email) {
    return false;
  }

  const normalized = normalizeEmailAddress(email);
  const allowedEmails = getSuperAdminEmailListFromEnv();
  return allowedEmails.includes(normalized);
}

export async function isSuperAdminUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: {
      id: userId
    },
    select: {
      email: true
    }
  });

  return isSuperAdminEmail(user?.email);
}
