import { Prisma } from "@prisma/client";
import { prisma } from "@/server/infra/database/db";

type EmailDuplicateRow = {
  normalized_email: string;
  count: number;
  variants: string[];
};

type CnpjDuplicateRow = {
  cnpj: string;
  count: number;
  user_ids: string[];
};

type EmailNormalizationDriftRow = {
  id: string;
  email: string;
  normalized_email: string;
};

type IndexRow = {
  index_name: string | null;
};

const normalizedEmailUniqueIndexName = "User_email_normalized_unique_idx";

async function main() {
  const emailDuplicates = (await prisma.$queryRaw(Prisma.sql`
    SELECT
      LOWER(email) AS normalized_email,
      COUNT(*)::int AS count,
      ARRAY_AGG(email ORDER BY email ASC) AS variants
    FROM "User"
    GROUP BY LOWER(email)
    HAVING COUNT(*) > 1
    ORDER BY COUNT(*) DESC, normalized_email ASC
  `)) as EmailDuplicateRow[];

  const cnpjDuplicates = (await prisma.$queryRaw(Prisma.sql`
    SELECT
      cnpj,
      COUNT(*)::int AS count,
      ARRAY_AGG("userId" ORDER BY "userId" ASC) AS user_ids
    FROM "UserBusinessProfile"
    GROUP BY cnpj
    HAVING COUNT(*) > 1
    ORDER BY COUNT(*) DESC, cnpj ASC
  `)) as CnpjDuplicateRow[];
  const linkedCnpjCrossAccountDuplicates = (await prisma.$queryRaw(Prisma.sql`
    SELECT
      expanded.cnpj,
      COUNT(*)::int AS count,
      ARRAY_AGG(expanded.user_id ORDER BY expanded.user_id ASC) AS user_ids
    FROM (
      SELECT
        cnpj,
        "userId" AS user_id
      FROM "UserBusinessProfile"
      WHERE cnpj IS NOT NULL AND cnpj <> ''

      UNION ALL

      SELECT
        UNNEST("additionalCnpjs") AS cnpj,
        "userId" AS user_id
      FROM "UserBusinessProfile"
    ) AS expanded
    WHERE expanded.cnpj IS NOT NULL AND expanded.cnpj <> ''
    GROUP BY expanded.cnpj
    HAVING COUNT(DISTINCT expanded.user_id) > 1
    ORDER BY COUNT(*) DESC, expanded.cnpj ASC
  `)) as CnpjDuplicateRow[];
  const emailNormalizationDrift = (await prisma.$queryRaw(Prisma.sql`
    SELECT
      id,
      email,
      LOWER(BTRIM(email)) AS normalized_email
    FROM "User"
    WHERE email <> LOWER(BTRIM(email))
    ORDER BY "createdAt" ASC, id ASC
    LIMIT 50
  `)) as EmailNormalizationDriftRow[];
  const normalizedEmailUniqueIndexRows = (await prisma.$queryRaw(Prisma.sql`
    SELECT indexname AS index_name
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'User'
      AND indexname = ${normalizedEmailUniqueIndexName}
    LIMIT 1
  `)) as IndexRow[];
  const hasNormalizedEmailUniqueIndex = Boolean(normalizedEmailUniqueIndexRows[0]?.index_name);

  const summary = {
    checkedAt: new Date().toISOString(),
    emailDuplicates,
    cnpjDuplicates,
    linkedCnpjCrossAccountDuplicates,
    emailNormalizationDrift,
    hasNormalizedEmailUniqueIndex
  };

  console.log(JSON.stringify(summary, null, 2));

  if (
    emailDuplicates.length > 0 ||
    cnpjDuplicates.length > 0 ||
    linkedCnpjCrossAccountDuplicates.length > 0 ||
    emailNormalizationDrift.length > 0 ||
    !hasNormalizedEmailUniqueIndex
  ) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("[audit-user-identities] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
