import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const advisoryLockKey = "enforce_user_email_identity";
const normalizedEmailIndexName = "User_email_normalized_unique_idx";

function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

function splitEmail(value) {
  const normalized = normalizeEmail(value);
  const at = normalized.lastIndexOf("@");
  if (at <= 0 || at === normalized.length - 1) {
    return {
      local: "conta",
      domain: "identity.local"
    };
  }

  const local = normalized.slice(0, at).replace(/[^a-z0-9._%+-]/g, "");
  const domain = normalized.slice(at + 1).replace(/[^a-z0-9.-]/g, "");

  return {
    local: local.length > 0 ? local : "conta",
    domain: domain.length > 0 ? domain : "identity.local"
  };
}

function buildConflictEmail(input) {
  const parts = splitEmail(input.originalEmail);
  const userIdTag = input.userId.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 12) || "user";
  const attemptTag = input.attempt > 0 ? `-${input.attempt}` : "";
  const localBase = `${parts.local.slice(0, 36)}+conflito-${userIdTag}${attemptTag}`;
  return `${localBase}@${parts.domain}`;
}

function compareDuplicatePriority(left, right) {
  const leftVerified = left.email_verified_at instanceof Date;
  const rightVerified = right.email_verified_at instanceof Date;
  if (leftVerified !== rightVerified) {
    return leftVerified ? -1 : 1;
  }

  const leftSubscriptionActive =
    left.active_subscription_end instanceof Date && left.active_subscription_end.getTime() > Date.now();
  const rightSubscriptionActive =
    right.active_subscription_end instanceof Date &&
    right.active_subscription_end.getTime() > Date.now();
  if (leftSubscriptionActive !== rightSubscriptionActive) {
    return leftSubscriptionActive ? -1 : 1;
  }

  const leftHasSession = left.last_session_at instanceof Date;
  const rightHasSession = right.last_session_at instanceof Date;
  if (leftHasSession !== rightHasSession) {
    return leftHasSession ? -1 : 1;
  }

  if (leftHasSession && rightHasSession) {
    const byLastSession = right.last_session_at.getTime() - left.last_session_at.getTime();
    if (byLastSession !== 0) {
      return byLastSession;
    }
  }

  const leftAdmin = left.role === "ADMIN";
  const rightAdmin = right.role === "ADMIN";
  if (leftAdmin !== rightAdmin) {
    return leftAdmin ? -1 : 1;
  }

  const byCreatedAt = left.created_at.getTime() - right.created_at.getTime();
  if (byCreatedAt !== 0) {
    return byCreatedAt;
  }

  return left.id.localeCompare(right.id);
}

async function tryAcquireLock() {
  const rows = await prisma.$queryRaw`
    SELECT pg_try_advisory_lock(hashtext(${advisoryLockKey})) AS locked
  `;

  return rows[0]?.locked === true;
}

async function releaseLock() {
  await prisma.$queryRaw`
    SELECT pg_advisory_unlock(hashtext(${advisoryLockKey}))
  `;
}

async function listDuplicateEmailRows() {
  return prisma.$queryRaw`
    WITH duplicate_keys AS (
      SELECT LOWER(BTRIM(email)) AS normalized_email
      FROM "User"
      GROUP BY LOWER(BTRIM(email))
      HAVING COUNT(*) > 1
    )
    SELECT
      u.id,
      u.email,
      u.role::text AS role,
      LOWER(BTRIM(u.email)) AS normalized_email,
      u."emailVerifiedAt" AS email_verified_at,
      u."createdAt" AS created_at,
      last_session.last_session_at,
      active_subscription.active_subscription_end
    FROM "User" u
    INNER JOIN duplicate_keys d
      ON LOWER(BTRIM(u.email)) = d.normalized_email
    LEFT JOIN LATERAL (
      SELECT MAX(s."createdAt") AS last_session_at
      FROM "UserSession" s
      WHERE s."userId" = u.id
    ) last_session ON TRUE
    LEFT JOIN LATERAL (
      SELECT MAX(sub."currentPeriodEnd") AS active_subscription_end
      FROM "UserSubscription" sub
      WHERE sub."userId" = u.id
        AND sub.status IN ('ACTIVE', 'TRIALING')
    ) active_subscription ON TRUE
    ORDER BY normalized_email ASC, created_at ASC, u.id ASC
  `;
}

async function resolveUniqueConflictEmail(originalEmail, userId) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = buildConflictEmail({
      originalEmail,
      userId,
      attempt
    });
    const normalizedCandidate = normalizeEmail(candidate);
    const existing = await prisma.user.findFirst({
      where: {
        email: {
          equals: normalizedCandidate,
          mode: "insensitive"
        },
        id: {
          not: userId
        }
      },
      select: {
        id: true
      }
    });

    if (!existing) {
      return normalizedCandidate;
    }
  }

  throw new Error(
    `[enforce-user-email-identity] Unable to generate conflict e-mail for user ${userId}.`
  );
}

async function resolveDuplicateGroups(rows) {
  const byNormalizedEmail = new Map();
  for (const row of rows) {
    const list = byNormalizedEmail.get(row.normalized_email) ?? [];
    list.push(row);
    byNormalizedEmail.set(row.normalized_email, list);
  }

  const groupSummaries = [];

  for (const [normalizedEmail, groupRows] of byNormalizedEmail) {
    const ordered = [...groupRows].sort(compareDuplicatePriority);
    const keeper = ordered[0];
    const keeperNormalized = normalizeEmail(keeper.email);

    if (keeper.email !== keeperNormalized) {
      await prisma.user.update({
        where: {
          id: keeper.id
        },
        data: {
          email: keeperNormalized
        }
      });
    }

    const updatedUsers = [];

    for (const duplicate of ordered.slice(1)) {
      const conflictEmail = await resolveUniqueConflictEmail(duplicate.email, duplicate.id);
      await prisma.user.update({
        where: {
          id: duplicate.id
        },
        data: {
          email: conflictEmail,
          emailVerifiedAt: null
        }
      });
      updatedUsers.push({
        userId: duplicate.id,
        previousEmail: duplicate.email,
        reassignedEmail: conflictEmail
      });
    }

    groupSummaries.push({
      normalizedEmail,
      keeperUserId: keeper.id,
      keeperEmail: keeperNormalized,
      updatedUsers
    });
  }

  return groupSummaries;
}

async function normalizeAllEmails() {
  const rows = await prisma.user.findMany({
    select: {
      id: true,
      email: true
    }
  });

  let updatedCount = 0;

  for (const row of rows) {
    const normalized = normalizeEmail(row.email);
    if (normalized === row.email) {
      continue;
    }

    await prisma.user.update({
      where: {
        id: row.id
      },
      data: {
        email: normalized
      }
    });
    updatedCount += 1;
  }

  return updatedCount;
}

async function ensureNormalizedUniqueIndex() {
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "${normalizedEmailIndexName}"
    ON "User" (LOWER(BTRIM(email)))
  `);
}

async function hasNormalizedUniqueIndex() {
  const rows = await prisma.$queryRaw`
    SELECT indexname AS index_name
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'User'
      AND indexname = ${normalizedEmailIndexName}
    LIMIT 1
  `;

  return Boolean(rows[0]?.index_name);
}

async function main() {
  const lockAcquired = await tryAcquireLock();
  if (!lockAcquired) {
    console.log(
      "[enforce-user-email-identity] Skipped because another identity-enforcement process is running."
    );
    return;
  }

  try {
    const duplicateRows = await listDuplicateEmailRows();
    const duplicateGroupsBefore = new Set(duplicateRows.map((row) => row.normalized_email)).size;

    const resolvedGroups =
      duplicateRows.length > 0 ? await resolveDuplicateGroups(duplicateRows) : [];
    const normalizedUpdates = await normalizeAllEmails();
    await ensureNormalizedUniqueIndex();
    const hasIndex = await hasNormalizedUniqueIndex();

    const remainingDuplicateRows = await listDuplicateEmailRows();
    const duplicateGroupsAfter = new Set(remainingDuplicateRows.map((row) => row.normalized_email)).size;

    const summary = {
      checkedAt: new Date().toISOString(),
      duplicateGroupsBefore,
      duplicateGroupsAfter,
      resolvedGroupsCount: resolvedGroups.length,
      normalizedUpdates,
      hasNormalizedUniqueIndex: hasIndex,
      resolvedGroups
    };

    console.log(JSON.stringify(summary, null, 2));

    if (duplicateGroupsAfter > 0 || !hasIndex) {
      process.exitCode = 1;
    }
  } finally {
    await releaseLock();
  }
}

main()
  .catch((error) => {
    console.error("[enforce-user-email-identity] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
