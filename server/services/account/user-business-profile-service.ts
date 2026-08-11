import { normalizeCnpj } from "@/lib/cnpj";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import type { OperationalCapacity, UserCommercialProfile } from "@/server/services/business-intelligence/types";
import { generateProfileEmbedding } from "@/server/services/embeddings/profile-embedding-pipeline";
import { fetchJson, isHttpProviderError } from "@/server/infra/providers/shared/http-client";
import { resolveSegmentsFromCnaes } from "@/server/services/account/cnae-segment-catalog";

const businessProfileLogger = logger.child({
  scope: "user-business-profile-service"
});
const brasilApiForbiddenCooldownMs = 1000 * 60 * 30;
let brasilApiForbiddenUntil = 0;
const businessProfileSnapshotCacheTtlMs = 1000 * 60 * 30;
const businessProfileSnapshotCacheMaxEntries = 600;
const businessProfileSnapshotCache = new Map<
  string,
  {
    expiresAt: number;
    snapshot: BusinessProfileSnapshot;
  }
>();
const businessProfileSnapshotInFlight = new Map<string, Promise<BusinessProfileSnapshot>>();

type BrasilApiCnpjResponse = {
  cnpj?: string;
  razao_social?: string;
  nome_fantasia?: string;
  cnae_fiscal?: number | string;
  cnae_fiscal_descricao?: string;
  municipio?: string | { nome?: string };
  uf?: string | { sigla?: string; nome?: string };
  cnaes_secundarios?: Array<{
    codigo?: number | string;
    descricao?: string;
  }>;
};

type ComprasGovSupplierResponse = {
  resultado?: Array<{
    cnpj?: string;
    codigoCnae?: number;
    nomeCnae?: string;
    nomeRazaoSocialFornecedor?: string;
  }>;
};

type CnpjWsResponse = {
  razao_social?: string;
  nome_fantasia?: string;
  atividade_principal?: {
    id?: string | number;
    descricao?: string;
  };
  atividades_secundarias?: Array<{
    id?: string | number;
    descricao?: string;
  }>;
  estabelecimento?: {
    nome_fantasia?: string;
    atividade_principal?: {
      id?: string | number;
      descricao?: string;
    };
    atividades_secundarias?: Array<{
      id?: string | number;
      descricao?: string;
    }>;
    cidade?: {
      nome?: string;
    };
    estado?: {
      sigla?: string;
      nome?: string;
    };
  };
};

export type BusinessProfileSnapshot = {
  cnpj: string;
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeCodes: string[];
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
  cnaeSegments: string[];
  locationCity: string | null;
  locationUf: string | null;
  warning: string | null;
  areasOfExpertise?: string[];
  averageTicketValue?: number | null;
  minimumMarginPercent?: number | null;
  operationalCapacity?: OperationalCapacity;
  preferredAgencies?: string[];
  restrictedAgencies?: string[];
  avoidedKeywords?: string[];
};

export type SyncedBusinessProfileSnapshot = BusinessProfileSnapshot & {
  additionalCnpjs: string[];
  additionalSnapshots: BusinessProfileSnapshot[];
};

export async function assertBusinessCnpjsOwnershipAvailable(input: {
  userId: string;
  cnpj: string;
  additionalCnpjs?: string[];
}) {
  const normalizedPrimaryCnpj = normalizeCnpj(input.cnpj);
  const normalizedAdditionalCnpjs = normalizeUniqueCnpjs(input.additionalCnpjs ?? [], new Set([
    normalizedPrimaryCnpj
  ]));
  const requestedCnpjs = [normalizedPrimaryCnpj, ...normalizedAdditionalCnpjs];

  if (requestedCnpjs.some((cnpj) => cnpj.length !== 14)) {
    throw new AppError({
      message: "Informe CNPJ valido antes de salvar o perfil empresarial.",
      code: "INVALID_BUSINESS_CNPJ",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const conflicts = await prisma.userBusinessProfile.findMany({
    where: {
      userId: {
        not: input.userId
      },
      OR: [
        {
          cnpj: {
            in: requestedCnpjs
          }
        },
        {
          additionalCnpjs: {
            hasSome: requestedCnpjs
          }
        }
      ]
    },
    select: {
      userId: true,
      cnpj: true,
      additionalCnpjs: true
    },
    take: 6
  });

  if (conflicts.length === 0) {
    return;
  }

  const conflictingCnpjs = new Set<string>();
  const requestedCnpjSet = new Set<string>(requestedCnpjs);
  for (const row of conflicts) {
    if (requestedCnpjSet.has(row.cnpj)) {
      conflictingCnpjs.add(row.cnpj);
    }

    for (const additional of row.additionalCnpjs) {
      if (requestedCnpjSet.has(additional)) {
        conflictingCnpjs.add(additional);
      }
    }
  }

  throw new AppError({
    message:
      "Um ou mais CNPJs informados ja estao vinculados a outra conta. Solicite suporte para validacao de titularidade.",
    code: "CNPJ_ALREADY_LINKED_TO_ANOTHER_ACCOUNT",
    statusCode: 409,
    exposeMessage: true,
    details: {
      conflictingCnpjs: [...conflictingCnpjs]
    }
  });
}

export async function syncUserBusinessProfile(input: {
  userId: string;
  cnpj: string;
  digestEnabled: boolean;
  dailyDigestEnabled: boolean;
  agendaReminderEnabled: boolean;
  digestEmail: string | null;
  additionalCnpjs?: string[];
  maxLinkedCnpjs?: number;
}) {
  const normalizedPrimaryCnpj = normalizeCnpj(input.cnpj);
  const normalizedAdditionalCnpjs = normalizeUniqueCnpjs(input.additionalCnpjs ?? [], new Set([
    normalizedPrimaryCnpj
  ]));
  await assertBusinessCnpjsOwnershipAvailable({
    userId: input.userId,
    cnpj: normalizedPrimaryCnpj,
    additionalCnpjs: normalizedAdditionalCnpjs
  });
  const [snapshot, existingProfile] = await Promise.all([
    resolveBusinessProfileSnapshotByCnpj(normalizedPrimaryCnpj),
    prisma.userBusinessProfile.findUnique({
      where: {
        userId: input.userId
      },
      select: {
        additionalCnpjs: true
      }
    })
  ]);
  const additionalCnpjs = normalizeUniqueCnpjs(
    normalizedAdditionalCnpjs.length > 0
      ? normalizedAdditionalCnpjs
      : input.additionalCnpjs ?? existingProfile?.additionalCnpjs ?? [],
    new Set([snapshot.cnpj])
  );
  const maxAdditionalCnpjs = Number.isFinite(input.maxLinkedCnpjs)
    ? Math.max(0, Math.floor((input.maxLinkedCnpjs ?? 1) - 1))
    : null;
  const limitedAdditionalCnpjs =
    maxAdditionalCnpjs == null
      ? additionalCnpjs
      : additionalCnpjs.slice(0, maxAdditionalCnpjs);
  const additionalSnapshots = await Promise.all(
    limitedAdditionalCnpjs.map((cnpj) => resolveBusinessProfileSnapshotByCnpj(cnpj))
  );

  await prisma.userBusinessProfile.upsert({
    where: {
      userId: input.userId
    },
    update: {
      cnpj: snapshot.cnpj,
      additionalCnpjs: limitedAdditionalCnpjs,
      companyName: snapshot.companyName,
      tradeName: snapshot.tradeName,
      primaryCnaeCode: snapshot.primaryCnaeCode,
      primaryCnaeDescription: snapshot.primaryCnaeDescription,
      secondaryCnaeCodes: snapshot.secondaryCnaeCodes,
      secondaryCnaeDescriptions: snapshot.secondaryCnaeDescriptions,
      keywordHints: snapshot.keywordHints,
      opportunityDigestEnabled: input.digestEnabled,
      dailyOpportunityDigestEnabled: input.dailyDigestEnabled,
      weeklyOpportunityDigestEnabled: input.digestEnabled,
      agendaReminderEnabled: input.agendaReminderEnabled,
      opportunityDigestEmail: input.digestEmail,
      lastCnpjSyncAt: new Date()
    },
    create: {
      userId: input.userId,
      cnpj: snapshot.cnpj,
      additionalCnpjs: limitedAdditionalCnpjs,
      companyName: snapshot.companyName,
      tradeName: snapshot.tradeName,
      primaryCnaeCode: snapshot.primaryCnaeCode,
      primaryCnaeDescription: snapshot.primaryCnaeDescription,
      secondaryCnaeCodes: snapshot.secondaryCnaeCodes,
      secondaryCnaeDescriptions: snapshot.secondaryCnaeDescriptions,
      keywordHints: snapshot.keywordHints,
      opportunityDigestEnabled: input.digestEnabled,
      dailyOpportunityDigestEnabled: input.dailyDigestEnabled,
      weeklyOpportunityDigestEnabled: input.digestEnabled,
      agendaReminderEnabled: input.agendaReminderEnabled,
      opportunityDigestEmail: input.digestEmail,
      lastCnpjSyncAt: new Date()
    }
  });

  void generateProfileEmbedding(input.userId).catch(() => undefined);

  return {
    ...snapshot,
    additionalCnpjs: limitedAdditionalCnpjs,
    additionalSnapshots
  } satisfies SyncedBusinessProfileSnapshot;
}

export async function clearUserBusinessProfile(userId: string) {
  await prisma.userBusinessProfile.deleteMany({
    where: {
      userId
    }
  });
}

function normalizeUniqueCnpjs(values: string[], blocked: Set<string>) {
  const output: string[] = [];
  const seen = new Set<string>(blocked);

  for (const value of values) {
    const normalized = normalizeCnpj(String(value ?? ""));
    if (normalized.length !== 14 || seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);
    output.push(normalized);
  }

  return output;
}

export async function resolveBusinessProfileSnapshotByCnpj(
  cnpj: string
): Promise<BusinessProfileSnapshot> {
  const normalized = normalizeCnpj(cnpj);
  const cachedSnapshot = readBusinessProfileSnapshotCache(normalized);
  if (cachedSnapshot) {
    return cachedSnapshot;
  }

  const inFlight = businessProfileSnapshotInFlight.get(normalized);
  if (inFlight) {
    const snapshot = await inFlight;
    return cloneBusinessProfileSnapshot(snapshot);
  }

  const resolvePromise = resolveBusinessProfileSnapshotFresh(normalized).finally(() => {
    businessProfileSnapshotInFlight.delete(normalized);
  });
  businessProfileSnapshotInFlight.set(normalized, resolvePromise);
  const snapshot = await resolvePromise;
  writeBusinessProfileSnapshotCache(normalized, snapshot);
  return cloneBusinessProfileSnapshot(snapshot);
}

async function resolveBusinessProfileSnapshotFresh(
  normalizedCnpj: string
): Promise<BusinessProfileSnapshot> {
  const [cnpjWsProfile, comprasGovProfile] = await Promise.all([
    fetchFromCnpjWs(normalizedCnpj).catch((error) => {
      businessProfileLogger.warn("CNPJ.ws lookup failed.", {
        cnpj: normalizedCnpj,
        error
      });
      return null;
    }),
    fetchFromComprasGov(normalizedCnpj).catch((error) => {
      businessProfileLogger.warn("Compras.gov supplier lookup failed.", {
        cnpj: normalizedCnpj,
        error
      });
      return null;
    })
  ]);
  const brasilApiProfile =
    shouldFetchBrasilApiFallback({
      cnpjWsProfile,
      comprasGovProfile
    })
      ? await fetchFromBrasilApi(normalizedCnpj).catch((error) => {
          businessProfileLogger.warn("BrasilAPI CNPJ lookup failed.", {
            cnpj: normalizedCnpj,
            error
          });
          return null;
        })
      : null;

  const primaryCnaeCode =
    sanitizeCode(cnpjWsProfile?.primaryCode) ??
    sanitizeCode(brasilApiProfile?.primaryCode) ??
    sanitizeCode(comprasGovProfile?.primaryCode) ??
    null;
  const primaryCnaeDescription =
    sanitizeText(cnpjWsProfile?.primaryDescription) ??
    sanitizeText(brasilApiProfile?.primaryDescription) ??
    sanitizeText(comprasGovProfile?.primaryDescription) ??
    null;
  const secondaryEntries = [
    ...(cnpjWsProfile?.secondaryEntries ?? []),
    ...(brasilApiProfile?.secondaryEntries ?? [])
  ].filter(
    (entry) => entry.code || entry.description
  );
  const secondaryCnaeCodes = secondaryEntries.map((entry) => sanitizeCode(entry.code)).filter(Boolean) as string[];
  const secondaryCnaeDescriptions = secondaryEntries
    .map((entry) => sanitizeText(entry.description))
    .filter(Boolean) as string[];

  const companyName =
    sanitizeText(cnpjWsProfile?.companyName) ??
    sanitizeText(brasilApiProfile?.companyName) ??
    sanitizeText(comprasGovProfile?.companyName) ??
    null;
  const tradeName =
    sanitizeText(cnpjWsProfile?.tradeName) ??
    sanitizeText(brasilApiProfile?.tradeName) ??
    companyName;
  const keywordHints = buildCnaeKeywordHints({
    primaryCode: primaryCnaeCode,
    primaryDescription: primaryCnaeDescription,
    secondaryCodes: secondaryCnaeCodes,
    secondaryDescriptions: secondaryCnaeDescriptions
  });
  const locationCity = sanitizeText(cnpjWsProfile?.city) ?? sanitizeText(brasilApiProfile?.city) ?? null;
  const locationUf = sanitizeUf(cnpjWsProfile?.uf) ?? sanitizeUf(brasilApiProfile?.uf) ?? null;

  const cnaeSegments = resolveSegmentsFromCnaes([
    primaryCnaeCode,
    ...secondaryCnaeCodes
  ]);

  const warning =
    primaryCnaeCode || primaryCnaeDescription
      ? null
      : "Nao foi possivel identificar CNAE automaticamente; ajuste palavras-chave nas preferencias do Radar.";

  return {
    cnpj: normalizedCnpj,
    companyName,
    tradeName,
    primaryCnaeCode,
    primaryCnaeDescription,
    secondaryCnaeCodes,
    secondaryCnaeDescriptions,
    keywordHints,
    cnaeSegments,
    locationCity,
    locationUf,
    warning
  };
}

function shouldFetchBrasilApiFallback(input: {
  cnpjWsProfile: Awaited<ReturnType<typeof fetchFromCnpjWs>> | null;
  comprasGovProfile: Awaited<ReturnType<typeof fetchFromComprasGov>> | null;
}) {
  const hasPrimaryCode =
    Boolean(sanitizeCode(input.cnpjWsProfile?.primaryCode)) ||
    Boolean(sanitizeCode(input.comprasGovProfile?.primaryCode));
  const hasPrimaryDescription =
    Boolean(sanitizeText(input.cnpjWsProfile?.primaryDescription)) ||
    Boolean(sanitizeText(input.comprasGovProfile?.primaryDescription));
  const hasSecondaryEntries = (input.cnpjWsProfile?.secondaryEntries?.length ?? 0) > 0;
  const hasCompanyName =
    Boolean(sanitizeText(input.cnpjWsProfile?.companyName)) ||
    Boolean(sanitizeText(input.comprasGovProfile?.companyName));
  const hasLocation =
    Boolean(sanitizeText(input.cnpjWsProfile?.city)) && Boolean(sanitizeUf(input.cnpjWsProfile?.uf));

  return !(hasPrimaryCode && hasPrimaryDescription && hasSecondaryEntries && hasCompanyName && hasLocation);
}

function readBusinessProfileSnapshotCache(cnpj: string) {
  pruneBusinessProfileSnapshotCache();
  const cached = businessProfileSnapshotCache.get(cnpj);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt <= Date.now()) {
    businessProfileSnapshotCache.delete(cnpj);
    return null;
  }

  return cloneBusinessProfileSnapshot(cached.snapshot);
}

function writeBusinessProfileSnapshotCache(cnpj: string, snapshot: BusinessProfileSnapshot) {
  pruneBusinessProfileSnapshotCache();
  businessProfileSnapshotCache.set(cnpj, {
    expiresAt: Date.now() + businessProfileSnapshotCacheTtlMs,
    snapshot: cloneBusinessProfileSnapshot(snapshot)
  });
}

function pruneBusinessProfileSnapshotCache() {
  const now = Date.now();
  for (const [key, entry] of businessProfileSnapshotCache.entries()) {
    if (entry.expiresAt <= now) {
      businessProfileSnapshotCache.delete(key);
    }
  }

  if (businessProfileSnapshotCache.size <= businessProfileSnapshotCacheMaxEntries) {
    return;
  }

  const overflow = businessProfileSnapshotCache.size - businessProfileSnapshotCacheMaxEntries;
  const keysToDrop = [...businessProfileSnapshotCache.keys()].slice(0, overflow);
  for (const key of keysToDrop) {
    businessProfileSnapshotCache.delete(key);
  }
}

function cloneBusinessProfileSnapshot(snapshot: BusinessProfileSnapshot): BusinessProfileSnapshot {
  return {
    ...snapshot,
    secondaryCnaeCodes: [...snapshot.secondaryCnaeCodes],
    secondaryCnaeDescriptions: [...snapshot.secondaryCnaeDescriptions],
    keywordHints: [...snapshot.keywordHints],
    areasOfExpertise: [...(snapshot.areasOfExpertise ?? [])],
    preferredAgencies: [...(snapshot.preferredAgencies ?? [])],
    restrictedAgencies: [...(snapshot.restrictedAgencies ?? [])],
    avoidedKeywords: [...(snapshot.avoidedKeywords ?? [])]
  };
}

export function buildUserCommercialProfileFromSnapshot(snapshot: BusinessProfileSnapshot): UserCommercialProfile {
  return {
    areasOfExpertise: [
      ...(snapshot.areasOfExpertise ?? []),
      snapshot.primaryCnaeDescription ?? "",
      ...snapshot.secondaryCnaeDescriptions
    ].filter(Boolean),
    averageTicketValue: snapshot.averageTicketValue ?? null,
    minimumMarginPercent: snapshot.minimumMarginPercent ?? null,
    operationalCapacity: snapshot.operationalCapacity ?? "media",
    preferredKeywords: snapshot.keywordHints,
    avoidedKeywords: snapshot.avoidedKeywords ?? [],
    preferredAgencies: snapshot.preferredAgencies ?? [],
    restrictedAgencies: snapshot.restrictedAgencies ?? []
  };
}

type CnaeHintsInput = {
  primaryCode: string | null;
  primaryDescription: string | null;
  secondaryCodes?: string[];
  secondaryDescriptions: string[];
};

export function buildCnaeKeywordHints(input: CnaeHintsInput) {
  const stopWords = new Set([
    "de",
    "da",
    "do",
    "das",
    "dos",
    "e",
    "em",
    "com",
    "para",
    "por",
    "sob",
    "ou",
    "na",
    "no",
    "nas",
    "nos",
    "a",
    "o",
    "as",
    "os",
    "outras",
    "outros",
    "principalmente",
    "prestados",
    "prestado",
    "empresa",
    "empresas",
    "especificadas",
    "especificado",
    "anteriormente",
    "nao",
    "não",
    "geral",
    "gerais",
    "comercio",
    "comercio varejista",
    "comercio atacadista",
    "servicos",
    "servico",
    "atividade",
    "atividades"
  ]);
  const keywordSet = new Set<string>();
  const prioritized = new Set<string>();

  for (const term of extractCommercialDescriptionHints(input.primaryDescription, stopWords)) {
    prioritized.add(term);
  }

  for (const description of input.secondaryDescriptions) {
    for (const term of extractCommercialDescriptionHints(description, stopWords)) {
      prioritized.add(term);
    }
  }

  for (const term of resolveCnaeCommercialHints(input.primaryCode)) {
    const normalizedTerm = normalizeLooseText(term);
    if (normalizedTerm.length >= 4) {
      prioritized.add(normalizedTerm);
    }
  }

  for (const secondaryCode of input.secondaryCodes ?? []) {
    for (const term of resolveCnaeCommercialHints(secondaryCode)) {
      const normalizedTerm = normalizeLooseText(term);
      if (normalizedTerm.length >= 4) {
        prioritized.add(normalizedTerm);
      }
    }
  }

  for (const description of [input.primaryDescription, ...input.secondaryDescriptions]) {
    for (const term of expandDescriptionIntoSearchPhrases(description, stopWords)) {
      prioritized.add(term);
    }
  }

  for (const term of prioritized) {
    keywordSet.add(term);
  }

  if (keywordSet.size === 0) {
    return [] as string[];
  }

  return [...keywordSet].slice(0, 80);
}

async function fetchFromBrasilApi(cnpj: string) {
  if (brasilApiForbiddenUntil > Date.now()) {
    return null;
  }

  let response: BrasilApiCnpjResponse;
  try {
    response = await fetchJson<BrasilApiCnpjResponse>(
      `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`,
      {
        provider: "brasilapi-cnpj",
        timeoutMs: 12_000,
        silentStatusCodes: [403]
      }
    );
  } catch (error) {
    if (isHttpProviderError(error) && error.provider === "brasilapi-cnpj" && error.status === 403) {
      brasilApiForbiddenUntil = Date.now() + brasilApiForbiddenCooldownMs;
      businessProfileLogger.info("BrasilAPI CNPJ lookup entered cooldown after provider forbidden response.", {
        cnpj,
        cooldownMs: brasilApiForbiddenCooldownMs,
        blockedUntil: new Date(brasilApiForbiddenUntil).toISOString(),
        status: error.status
      });
      return null;
    }

    throw error;
  }

  return {
    companyName: response.razao_social ?? null,
    tradeName: response.nome_fantasia ?? null,
    primaryCode: response.cnae_fiscal,
    primaryDescription: response.cnae_fiscal_descricao,
    city:
      typeof response.municipio === "string"
        ? response.municipio
        : response.municipio?.nome ?? null,
    uf:
      typeof response.uf === "string"
        ? response.uf
        : response.uf?.sigla ?? response.uf?.nome ?? null,
    secondaryEntries: Array.isArray(response.cnaes_secundarios)
      ? response.cnaes_secundarios.map((entry) => ({
          code: entry.codigo,
          description: entry.descricao
        }))
      : []
  };
}

async function fetchFromComprasGov(cnpj: string) {
  const response = await fetchJson<ComprasGovSupplierResponse>(
    "https://dadosabertos.compras.gov.br/modulo-fornecedor/1_consultarFornecedor" +
      `?pagina=1&tamanhoPagina=10&ativo=true&cnpj=${cnpj}`,
    {
      provider: "comprasgov-fornecedor",
      timeoutMs: 12_000
    }
  );

  const supplier = response.resultado?.[0];
  if (!supplier) {
    return null;
  }

  return {
    companyName: supplier.nomeRazaoSocialFornecedor ?? null,
    primaryCode: supplier.codigoCnae ?? null,
    primaryDescription: supplier.nomeCnae ?? null
  };
}

async function fetchFromCnpjWs(cnpj: string) {
  const response = await fetchJson<CnpjWsResponse>(
    `https://publica.cnpj.ws/cnpj/${cnpj}`,
    {
      provider: "cnpj-ws",
      timeoutMs: 12_000
    }
  );
  const estabelecimento = response.estabelecimento;
  const primaryActivity = estabelecimento?.atividade_principal ?? response.atividade_principal;
  const secondaryActivities =
    estabelecimento?.atividades_secundarias ?? response.atividades_secundarias ?? [];

  return {
    companyName: response.razao_social ?? null,
    tradeName: estabelecimento?.nome_fantasia ?? response.nome_fantasia ?? null,
    primaryCode: primaryActivity?.id ?? null,
    primaryDescription: primaryActivity?.descricao ?? null,
    city: estabelecimento?.cidade?.nome ?? null,
    uf: estabelecimento?.estado?.sigla ?? estabelecimento?.estado?.nome ?? null,
    secondaryEntries: Array.isArray(secondaryActivities)
      ? secondaryActivities.map((entry) => ({
          code: entry.id,
          description: entry.descricao
        }))
      : []
  };
}

function sanitizeText(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 240) : null;
}

function sanitizeCode(value: string | number | null | undefined) {
  if (value == null) {
    return null;
  }

  const digits = String(value).replace(/\D/g, "");
  return digits ? digits.slice(0, 12) : null;
}

function sanitizeUf(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toUpperCase().slice(0, 2);
  return /^[A-Z]{2}$/.test(normalized) ? normalized : null;
}

function resolveCnaeCommercialHints(primaryCode: string | null) {
  const code = (primaryCode ?? "").replace(/\D/g, "");
  if (!code) {
    return [] as string[];
  }

  const prefix2 = code.slice(0, 2);
  const prefix4 = code.slice(0, 4);

  const byPrefix4: Record<string, string[]> = {
    "4651": [
      "suprimentos para informatica",
      "equipamentos de informatica",
      "notebook",
      "computador",
      "desktop",
      "monitor",
      "teclado",
      "mouse",
      "caixa de som",
      "perifericos de informatica"
    ],
    "6201": ["software", "sistema", "desenvolvimento", "suporte tecnico", "tecnologia da informacao"],
    "6202": ["consultoria em ti", "infraestrutura de ti", "servicos de tecnologia"],
    "6203": ["gestao de ti", "servicos de hospedagem", "suporte de sistemas"],
    "6204": ["consultoria de software", "implantacao de sistemas"],
    "6209": ["servicos de informatica", "servicos de tecnologia", "automacao"],
    "4321": ["instalacao eletrica", "manutencao eletrica", "infraestrutura eletrica"],
    "4322": ["instalacao hidraulica", "manutencao predial"],
    "4329": ["instalacao de redes", "infraestrutura de telecom", "cabos e conectividade"],
    "8121": ["limpeza predial", "higienizacao", "conservacao"],
    "8122": ["controle de pragas", "desinsetizacao"],
    "8211": ["apoio administrativo", "terceirizacao administrativa"],
    "8299": ["servicos gerais", "apoio operacional", "fornecimento de materiais", "terceirizacao"]
  };

  const byPrefix2: Record<string, string[]> = {
    "45": ["pecas automotivas", "manutencao de veiculos", "servicos automotivos"],
    "46": ["fornecimento", "materiais", "atacado", "insumos"],
    "47": ["comercio varejista", "material de consumo", "equipamentos"],
    "41": ["construcao civil", "obras", "engenharia"],
    "42": ["infraestrutura urbana", "pavimentacao", "obras publicas"],
    "43": ["instalacao", "manutencao predial", "servicos de engenharia"],
    "58": ["software", "conteudo digital", "sistemas"],
    "61": ["telecomunicacoes", "conectividade", "internet"],
    "62": ["tecnologia da informacao", "software", "suporte tecnico", "rede"],
    "63": ["dados", "processamento", "servicos digitais"],
    "69": ["assessoria juridica", "consultoria juridica"],
    "71": ["engenharia", "projetos tecnicos", "fiscalizacao"],
    "73": ["comunicacao", "publicidade institucional"],
    "74": ["servicos tecnicos especializados", "consultoria tecnica"],
    "77": ["locacao de equipamentos", "locacao de veiculos", "aluguel"],
    "78": ["terceirizacao de mao de obra", "recrutamento", "servicos de pessoal"],
    "80": ["seguranca patrimonial", "vigilancia", "monitoramento"],
    "81": ["limpeza", "conservacao", "servicos prediais"],
    "82": ["apoio administrativo", "servicos empresariais", "terceirizacao"],
    "85": ["treinamento", "capacitacao", "educacao corporativa"],
    "86": ["servicos de saude", "equipamentos hospitalares"],
    "95": ["manutencao de equipamentos", "assistencia tecnica", "reparo"]
  };

  const specific = byPrefix4[prefix4] ?? [];
  const generic = byPrefix2[prefix2] ?? [];
  const base = [
    "pregao eletronico",
    "licitacao",
    "contratacao",
    "fornecimento",
    "servicos"
  ];

  return [...new Set([...specific, ...generic, ...base])].slice(0, 24);
}

function extractCommercialDescriptionHints(description: string | null, stopWords: Set<string>) {
  const normalized = normalizeLooseText(description ?? "");
  if (!normalized) {
    return [] as string[];
  }

  const ignoredFragments = [
    "outras atividades de servicos prestados principalmente as empresas nao especificadas anteriormente",
    "outras atividades de servicos prestados principalmente as empresas",
    "nao especificadas anteriormente"
  ];

  if (ignoredFragments.some((fragment) => normalized.includes(fragment))) {
    return [] as string[];
  }

  const phraseSeeds = normalized
    .split(/[,;/]| e /g)
    .map((part) => part.trim())
    .filter((part) => part.length >= 5)
    .map((part) =>
      part
        .split(" ")
        .filter((token) => token.length >= 4 && !stopWords.has(token))
        .join(" ")
        .trim()
    )
    .filter((part) => part.length >= 5);

  const compactTokens = normalized
    .split(" ")
    .filter((token) => token.length >= 4 && !stopWords.has(token))
    .slice(0, 6);

  const result = new Set<string>();

  for (const phrase of phraseSeeds) {
    if (phrase.length >= 5) {
      result.add(phrase);
    }
  }

  for (const token of compactTokens) {
    result.add(token);
  }

  return [...result].slice(0, 8);
}

function expandDescriptionIntoSearchPhrases(description: string | null, stopWords: Set<string>) {
  const normalized = normalizeLooseText(description ?? "");
  if (!normalized) {
    return [] as string[];
  }

  const ignoredFragments = [
    "outras atividades de servicos prestados principalmente as empresas nao especificadas anteriormente",
    "outras atividades de servicos prestados principalmente as empresas",
    "nao especificadas anteriormente"
  ];

  if (ignoredFragments.some((fragment) => normalized.includes(fragment))) {
    return [] as string[];
  }

  const anchorWords = new Set([
    "administrativo",
    "almoxarifado",
    "automacao",
    "cabos",
    "computador",
    "conectividade",
    "conservacao",
    "controle",
    "dados",
    "desenvolvimento",
    "distribuicao",
    "eletrica",
    "eletrico",
    "engenharia",
    "equipamentos",
    "hidraulica",
    "higienizacao",
    "iluminacao",
    "informatica",
    "infraestrutura",
    "instalacao",
    "limpeza",
    "locacao",
    "manutencao",
    "materiais",
    "monitoramento",
    "mouse",
    "network",
    "notebook",
    "obras",
    "perifericos",
    "predial",
    "projetos",
    "quadro",
    "redes",
    "reparo",
    "scanner",
    "seguranca",
    "servidor",
    "software",
    "suporte",
    "sistemas",
    "teclado",
    "tecnico",
    "telecom",
    "veiculos",
    "vigilancia"
  ]);
  const tokens = normalized
    .split(" ")
    .filter((token) => token.length >= 4 && !stopWords.has(token));

  if (tokens.length === 0) {
    return [] as string[];
  }

  const result = new Set<string>();
  const joined = ` ${tokens.join(" ")} `;
  const semanticExpansions: Array<[RegExp, string[]]> = [
    [/\bmanutencao\b.*\beletric/, ["manutencao eletrica predial", "manutencao eletrica preventiva"]],
    [/\binstalacao\b.*\beletric/, ["instalacao eletrica predial", "infraestrutura eletrica"]],
    [/\biluminacao\b/, ["sistema de iluminacao", "iluminacao publica"]],
    [/\bquadro\b.*\bdistribuicao\b/, ["quadro de distribuicao eletrica"]],
    [/\binformatica\b/, ["equipamentos de informatica", "perifericos de informatica"]],
    [/\bsoftware\b|\bsistemas\b/, ["implantacao de sistemas", "suporte de sistemas"]],
    [/\blimpeza\b/, ["limpeza predial", "conservacao predial"]],
    [/\bcontrole\b.*\bpragas\b/, ["controle de pragas", "desinsetizacao"]],
    [/\bapoio\b.*\badministrativ/, ["apoio administrativo", "terceirizacao administrativa"]],
    [/\bseguranca\b|\bvigilancia\b/, ["seguranca patrimonial", "monitoramento eletronico"]],
    [/\btelecom\b|\bredes\b|\bconectividade\b/, ["infraestrutura de rede", "cabos e conectividade"]]
  ];

  for (const [pattern, expansions] of semanticExpansions) {
    if (!pattern.test(joined)) {
      continue;
    }

    for (const expansion of expansions) {
      result.add(normalizeLooseText(expansion));
    }
  }

  for (let size = 2; size <= 4; size += 1) {
    for (let index = 0; index <= tokens.length - size; index += 1) {
      const phraseTokens = tokens.slice(index, index + size);
      if (!phraseTokens.some((token) => anchorWords.has(token))) {
        continue;
      }

      const phrase = phraseTokens.join(" ").trim();
      if (phrase.length >= 8) {
        result.add(phrase);
      }
    }
  }

  return [...result].slice(0, 24);
}

function normalizeLooseText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
