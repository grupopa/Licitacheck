import { normalizeCnpj } from "@/lib/cnpj";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { fetchJson } from "@/server/providers/shared/http-client";

const businessProfileLogger = logger.child({
  scope: "user-business-profile-service"
});

type BrasilApiCnpjResponse = {
  cnpj?: string;
  razao_social?: string;
  nome_fantasia?: string;
  cnae_fiscal?: number | string;
  cnae_fiscal_descricao?: string;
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

export type BusinessProfileSnapshot = {
  cnpj: string;
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeCodes: string[];
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
  warning: string | null;
};

export async function syncUserBusinessProfile(input: {
  userId: string;
  cnpj: string;
  digestEnabled: boolean;
  digestEmail: string | null;
}) {
  const snapshot = await resolveBusinessProfileSnapshotByCnpj(input.cnpj);

  await prisma.userBusinessProfile.upsert({
    where: {
      userId: input.userId
    },
    update: {
      cnpj: snapshot.cnpj,
      companyName: snapshot.companyName,
      tradeName: snapshot.tradeName,
      primaryCnaeCode: snapshot.primaryCnaeCode,
      primaryCnaeDescription: snapshot.primaryCnaeDescription,
      secondaryCnaeCodes: snapshot.secondaryCnaeCodes,
      secondaryCnaeDescriptions: snapshot.secondaryCnaeDescriptions,
      keywordHints: snapshot.keywordHints,
      opportunityDigestEnabled: input.digestEnabled,
      opportunityDigestEmail: input.digestEmail,
      lastCnpjSyncAt: new Date()
    },
    create: {
      userId: input.userId,
      cnpj: snapshot.cnpj,
      companyName: snapshot.companyName,
      tradeName: snapshot.tradeName,
      primaryCnaeCode: snapshot.primaryCnaeCode,
      primaryCnaeDescription: snapshot.primaryCnaeDescription,
      secondaryCnaeCodes: snapshot.secondaryCnaeCodes,
      secondaryCnaeDescriptions: snapshot.secondaryCnaeDescriptions,
      keywordHints: snapshot.keywordHints,
      opportunityDigestEnabled: input.digestEnabled,
      opportunityDigestEmail: input.digestEmail,
      lastCnpjSyncAt: new Date()
    }
  });

  return snapshot;
}

export async function clearUserBusinessProfile(userId: string) {
  await prisma.userBusinessProfile.deleteMany({
    where: {
      userId
    }
  });
}

export async function resolveBusinessProfileSnapshotByCnpj(
  cnpj: string
): Promise<BusinessProfileSnapshot> {
  const normalized = normalizeCnpj(cnpj);
  const [brasilApiProfile, comprasGovProfile] = await Promise.all([
    fetchFromBrasilApi(normalized).catch((error) => {
      businessProfileLogger.warn("BrasilAPI CNPJ lookup failed.", {
        cnpj: normalized,
        error
      });
      return null;
    }),
    fetchFromComprasGov(normalized).catch((error) => {
      businessProfileLogger.warn("Compras.gov supplier lookup failed.", {
        cnpj: normalized,
        error
      });
      return null;
    })
  ]);

  const primaryCnaeCode =
    sanitizeCode(brasilApiProfile?.primaryCode) ??
    sanitizeCode(comprasGovProfile?.primaryCode) ??
    null;
  const primaryCnaeDescription =
    sanitizeText(brasilApiProfile?.primaryDescription) ??
    sanitizeText(comprasGovProfile?.primaryDescription) ??
    null;
  const secondaryEntries = (brasilApiProfile?.secondaryEntries ?? []).filter(
    (entry) => entry.code || entry.description
  );
  const secondaryCnaeCodes = secondaryEntries.map((entry) => sanitizeCode(entry.code)).filter(Boolean) as string[];
  const secondaryCnaeDescriptions = secondaryEntries
    .map((entry) => sanitizeText(entry.description))
    .filter(Boolean) as string[];

  const companyName =
    sanitizeText(brasilApiProfile?.companyName) ??
    sanitizeText(comprasGovProfile?.companyName) ??
    null;
  const tradeName = sanitizeText(brasilApiProfile?.tradeName) ?? companyName;
  const keywordHints = buildCnaeKeywordHints({
    primaryDescription: primaryCnaeDescription,
    secondaryDescriptions: secondaryCnaeDescriptions
  });

  const warning =
    primaryCnaeCode || primaryCnaeDescription
      ? null
      : "Nao foi possivel identificar CNAE automaticamente; ajuste palavras-chave nas preferencias do Radar.";

  return {
    cnpj: normalized,
    companyName,
    tradeName,
    primaryCnaeCode,
    primaryCnaeDescription,
    secondaryCnaeCodes,
    secondaryCnaeDescriptions,
    keywordHints,
    warning
  };
}

type CnaeHintsInput = {
  primaryDescription: string | null;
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
    "servicos",
    "servico",
    "atividade",
    "atividades"
  ]);
  const merged = [input.primaryDescription ?? "", ...input.secondaryDescriptions]
    .join(" ")
    .trim();
  if (!merged) {
    return [] as string[];
  }

  const normalized = normalizeLooseText(merged);
  const tokens = normalized.split(" ").filter((token) => token.length >= 4 && !stopWords.has(token));
  const deduped = [...new Set(tokens)];

  return deduped.slice(0, 24);
}

async function fetchFromBrasilApi(cnpj: string) {
  const response = await fetchJson<BrasilApiCnpjResponse>(
    `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`,
    {
      provider: "brasilapi-cnpj",
      timeoutMs: 12_000
    }
  );

  return {
    companyName: response.razao_social ?? null,
    tradeName: response.nome_fantasia ?? null,
    primaryCode: response.cnae_fiscal,
    primaryDescription: response.cnae_fiscal_descricao,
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

function normalizeLooseText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
