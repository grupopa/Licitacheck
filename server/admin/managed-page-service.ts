import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { sanitizeManagedHtml } from "@/lib/security/html-sanitizer";

const hasLocalDatabaseUrl = /(?:localhost|127\.0\.0\.1):5432/.test(
  process.env.DATABASE_URL ?? ""
);
const shouldUseManagedPageDb =
  process.env.ALLOW_BUILD_WITHOUT_DATABASE_URL !== "true" &&
  !hasLocalDatabaseUrl &&
  (process.env.NODE_ENV === "production" || process.env.LC_ENABLE_DB_IN_DEV === "true");

export const MANAGED_PAGE_DEFINITIONS = [
  {
    key: "landing",
    title: "Página inicial",
    path: "/",
    description: "Landing principal do LicitaCheck."
  },
  {
    key: "pricing",
    title: "Página de preços",
    path: "/pricing",
    description: "Tabela comercial e posicionamento dos planos."
  },
  {
    key: "terms",
    title: "Termos de uso",
    path: "/termos-de-uso",
    description: "Texto jurídico de termos."
  },
  {
    key: "privacy",
    title: "Política de privacidade",
    path: "/politica-de-privacidade",
    description: "Texto jurídico LGPD."
  }
] as const;

export type ManagedPageKey = (typeof MANAGED_PAGE_DEFINITIONS)[number]["key"];

type ManagedPagePayload = {
  html: string;
  isPublished: boolean;
  updatedAt: string;
  updatedByUserId: string | null;
};

export type AdminManagedPage = {
  key: ManagedPageKey;
  title: string;
  path: string;
  description: string;
  html: string;
  isPublished: boolean;
  updatedAt: string | null;
  updatedByUserId: string | null;
};

function getSettingKey(pageKey: ManagedPageKey) {
  return `managedPage:${pageKey}`;
}

function parseManagedPagePayload(value: unknown): ManagedPagePayload | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const payload = value as Partial<ManagedPagePayload>;
  const html = typeof payload.html === "string" ? payload.html : "";
  const isPublished = payload.isPublished === true;
  const updatedAt = typeof payload.updatedAt === "string" ? payload.updatedAt : "";
  const updatedByUserId =
    typeof payload.updatedByUserId === "string" ? payload.updatedByUserId : null;

  return {
    html,
    isPublished,
    updatedAt,
    updatedByUserId
  };
}

function normalizeManagedPage(input: {
  key: ManagedPageKey;
  value: unknown;
}): AdminManagedPage {
  const definition = MANAGED_PAGE_DEFINITIONS.find((page) => page.key === input.key);

  if (!definition) {
    throw new AppError({
      message: "Página administrativa não suportada.",
      code: "MANAGED_PAGE_INVALID",
      statusCode: 400
    });
  }

  const parsed = parseManagedPagePayload(input.value);

  return {
    key: definition.key,
    title: definition.title,
    path: definition.path,
    description: definition.description,
    html: parsed?.html ?? "",
    isPublished: parsed?.isPublished ?? false,
    updatedAt: parsed?.updatedAt ?? null,
    updatedByUserId: parsed?.updatedByUserId ?? null
  };
}

export async function listManagedPagesForAdmin(): Promise<AdminManagedPage[]> {
  const keys = MANAGED_PAGE_DEFINITIONS.map((definition) => getSettingKey(definition.key));
  const settings = await prisma.siteSetting.findMany({
    where: {
      key: {
        in: keys
      }
    },
    select: {
      key: true,
      value: true
    }
  });

  const settingMap = new Map<string, unknown>();
  for (const item of settings) {
    settingMap.set(item.key, item.value);
  }

  return MANAGED_PAGE_DEFINITIONS.map((definition) =>
    normalizeManagedPage({
      key: definition.key,
      value: settingMap.get(getSettingKey(definition.key))
    })
  );
}

export async function updateManagedPage(input: {
  pageKey: ManagedPageKey;
  html: string;
  isPublished: boolean;
  updatedByUserId: string;
}) {
  const sanitizedHtml = sanitizeManagedHtml(input.html);

  if (input.isPublished && sanitizedHtml.length === 0) {
    throw new AppError({
      message: "Não é possível publicar uma página vazia.",
      code: "MANAGED_PAGE_EMPTY_HTML",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const payload: ManagedPagePayload = {
    html: sanitizedHtml,
    isPublished: input.isPublished,
    updatedAt: new Date().toISOString(),
    updatedByUserId: input.updatedByUserId
  };

  const setting = await prisma.siteSetting.upsert({
    where: {
      key: getSettingKey(input.pageKey)
    },
    create: {
      key: getSettingKey(input.pageKey),
      value: payload
    },
    update: {
      value: payload
    },
    select: {
      value: true
    }
  });

  return normalizeManagedPage({
    key: input.pageKey,
    value: setting.value
  });
}

export async function getPublishedManagedPageHtml(pageKey: ManagedPageKey) {
  if (!shouldUseManagedPageDb) {
    return null;
  }

  const setting = await prisma.siteSetting.findUnique({
    where: {
      key: getSettingKey(pageKey)
    },
    select: {
      value: true
    }
  });

  const page = normalizeManagedPage({
    key: pageKey,
    value: setting?.value
  });

  if (!page.isPublished || !page.html.trim()) {
    return null;
  }

  return page.html;
}
