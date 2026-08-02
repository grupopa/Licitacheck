import { prisma } from "@/server/infra/database/db";

const FEATURE_FLAGS_SETTING_KEY = "admin.featureFlags.v1";

type FeatureFlagStore = {
  global: Record<string, boolean>;
  perUser: Record<string, Record<string, boolean>>;
  perCompany: Record<string, Record<string, boolean>>;
  updatedAt: string;
};

function sanitizeFlagName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, "-")
    .slice(0, 120);
}

function normalizeFlagMap(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const entries = Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, boolean] => typeof entry[0] === "string" && typeof entry[1] === "boolean"
  );

  return Object.fromEntries(entries.map(([key, enabled]) => [sanitizeFlagName(key), enabled]));
}

function normalizeScopedMap(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {} as Record<string, Record<string, boolean>>;
  }

  const scoped = value as Record<string, unknown>;
  const result: Record<string, Record<string, boolean>> = {};

  for (const [scopeKey, scopeValue] of Object.entries(scoped)) {
    const normalizedScopeKey = scopeKey.trim();
    if (!normalizedScopeKey) {
      continue;
    }
    result[normalizedScopeKey] = normalizeFlagMap(scopeValue);
  }

  return result;
}

function buildDefaultStore(): FeatureFlagStore {
  return {
    global: {},
    perUser: {},
    perCompany: {},
    updatedAt: new Date().toISOString()
  };
}

function normalizeStore(value: unknown): FeatureFlagStore {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return buildDefaultStore();
  }

  const source = value as Record<string, unknown>;
  return {
    global: normalizeFlagMap(source.global),
    perUser: normalizeScopedMap(source.perUser),
    perCompany: normalizeScopedMap(source.perCompany),
    updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : new Date().toISOString()
  };
}

async function saveStore(store: FeatureFlagStore) {
  await prisma.siteSetting.upsert({
    where: {
      key: FEATURE_FLAGS_SETTING_KEY
    },
    create: {
      key: FEATURE_FLAGS_SETTING_KEY,
      value: store
    },
    update: {
      value: store
    }
  });
}

export async function getFeatureFlagStore() {
  const setting = await prisma.siteSetting.findUnique({
    where: {
      key: FEATURE_FLAGS_SETTING_KEY
    },
    select: {
      value: true
    }
  });

  return normalizeStore(setting?.value);
}

export async function upsertFeatureFlag(input: {
  scope: "GLOBAL" | "USER" | "COMPANY";
  scopeKey?: string | null;
  flag: string;
  enabled: boolean;
}) {
  const store = await getFeatureFlagStore();
  const flag = sanitizeFlagName(input.flag);
  if (!flag) {
    throw new Error("Nome da feature flag inválido.");
  }

  if (input.scope === "GLOBAL") {
    store.global[flag] = input.enabled;
  } else if (input.scope === "USER") {
    const scopeKey = (input.scopeKey ?? "").trim();
    if (!scopeKey) {
      throw new Error("Informe o usuário alvo para feature flag por usuário.");
    }
    const current = store.perUser[scopeKey] ?? {};
    store.perUser[scopeKey] = {
      ...current,
      [flag]: input.enabled
    };
  } else {
    const scopeKey = (input.scopeKey ?? "").trim();
    if (!scopeKey) {
      throw new Error("Informe o CNPJ alvo para feature flag por empresa.");
    }
    const current = store.perCompany[scopeKey] ?? {};
    store.perCompany[scopeKey] = {
      ...current,
      [flag]: input.enabled
    };
  }

  store.updatedAt = new Date().toISOString();
  await saveStore(store);
  return store;
}

export async function removeFeatureFlag(input: {
  scope: "GLOBAL" | "USER" | "COMPANY";
  scopeKey?: string | null;
  flag: string;
}) {
  const store = await getFeatureFlagStore();
  const flag = sanitizeFlagName(input.flag);

  if (input.scope === "GLOBAL") {
    delete store.global[flag];
  } else if (input.scope === "USER") {
    const key = (input.scopeKey ?? "").trim();
    if (!key) {
      throw new Error("Informe o usuário alvo.");
    }
    if (store.perUser[key]) {
      delete store.perUser[key][flag];
      if (Object.keys(store.perUser[key]).length === 0) {
        delete store.perUser[key];
      }
    }
  } else {
    const key = (input.scopeKey ?? "").trim();
    if (!key) {
      throw new Error("Informe o CNPJ alvo.");
    }
    if (store.perCompany[key]) {
      delete store.perCompany[key][flag];
      if (Object.keys(store.perCompany[key]).length === 0) {
        delete store.perCompany[key];
      }
    }
  }

  store.updatedAt = new Date().toISOString();
  await saveStore(store);
  return store;
}
