import { unstable_cache } from "next/cache";

import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";

type LandingOpportunityRow = {
  numeroControlePncp: string;
  objetoCompra: string | null;
  agency: string | null;
  uf: string | null;
  city: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataAberturaProposta: Date | null;
  dataEncerramentoProposta: Date | null;
  dataPublicacaoPncp: Date | null;
  sourceUrl: string | null;
  portalSourceName: string | null;
  portalSourceUrl: string | null;
  externalPortalName: string | null;
  linkSistemaOrigem: string | null;
  linkProcessoEletronico: string | null;
};

type PncpLandingOpportunityRecord = {
  numeroControlePNCP: string;
  numeroCompra?: string | null;
  processo?: string | null;
  objetoCompra: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataAberturaProposta: string | null;
  dataEncerramentoProposta: string | null;
  dataPublicacaoPncp: string | null;
  orgaoEntidade?: {
    razaoSocial?: string | null;
  } | null;
  unidadeOrgao?: {
    ufSigla?: string | null;
    municipioNome?: string | null;
  } | null;
  linkSistemaOrigem?: string | null;
  linkProcessoEletronico?: string | null;
};

type PncpLandingOpportunityResponse = {
  data?: PncpLandingOpportunityRecord[];
};

export type LandingFeaturedOpportunity =
  | {
      mode: "real";
      badge: string;
      status: string;
      title: string;
      objectSummary: string;
      agency: string;
      location: string;
      modality: string;
      estimatedValue: string;
      deadline: string;
      origin: string;
      officialUrl: string | null;
    }
  | {
      mode: "demo";
      badge: string;
      status: string;
      title: string;
      objectSummary: string;
      estimatedValue: string;
      deadline: string;
      qualification: string;
      decision: string;
      risk: string;
    };

const LANDING_FEATURED_REVALIDATE_SECONDS = 600;
const LANDING_FEATURED_RESULT_LIMIT = 80;
const PNCP_LANDING_LOOKBACK_DAYS = 10;
const PNCP_LANDING_PAGE_SIZE = 10;
const PNCP_LANDING_PAGES_PER_MODALITY = 1;
const PNCP_LANDING_TIMEOUT_MS = 3_500;
const PNCP_LANDING_MODALITY_IDS = [6, 8] as const;

const landingSegments = [
  {
    key: "technology",
    terms: ["informatica", "tecnologia", "computador", "notebook", "servidor", "software", "ti"]
  },
  {
    key: "visual-communication",
    terms: ["comunicacao visual", "impressao", "adesivo", "placa", "banner", "fachada"]
  },
  {
    key: "climate",
    terms: ["ar condicionado", "climatizacao", "climatizador", "refrigeracao", "manutencao"]
  },
  {
    key: "office-furniture",
    terms: ["mobiliario", "moveis", "escritorio", "cadeira", "mesa", "armario"]
  },
  {
    key: "electric",
    terms: ["eletrico", "eletronico", "cabo", "luminaria", "energia", "material eletrico"]
  },
  {
    key: "services",
    terms: ["servico", "servicos", "manutencao", "conservacao", "instalacao", "reparo"]
  },
  {
    key: "equipment",
    terms: ["equipamento", "equipamentos", "maquina", "aparelho", "ferramenta"]
  }
] as const;

const landingFeaturedFallback: LandingFeaturedOpportunity = {
  mode: "demo",
  badge: "Exemplo de análise",
  status: "Demonstração",
  title: "Pregão Eletrônico - Equipamentos de TI",
  objectSummary: "Painel demonstrativo",
  estimatedValue: "R$ 148.000,00",
  deadline: "08/05/2026 às 08:00",
  qualification: "Atenção em atestado técnico antes da disputa.",
  decision: "PARTICIPAR",
  risk: "Médio"
};

export const getLandingFeaturedOpportunity = unstable_cache(
  async (): Promise<LandingFeaturedOpportunity> => {
    const now = new Date();

    try {
      const directPncpOpportunity = await getDirectPncpFeaturedOpportunity(now);

      if (directPncpOpportunity) {
        return directPncpOpportunity;
      }
    } catch (error) {
      logger.warn("Failed to fetch direct PNCP featured opportunity", { error: String(error) });
    }

    try {
      const recentStart = new Date(now);
      recentStart.setDate(recentStart.getDate() - 45);

      const rows = await prisma.radarOpportunityIndex.findMany({
        where: {
          editalAvailable: true,
          duplicateCandidate: false,
          objetoCompra: {
            not: null
          },
          OR: [
            {
              dataEncerramentoProposta: {
                gte: now
              }
            },
            {
              dataAberturaProposta: {
                gte: now
              }
            },
            {
              dataPublicacaoPncp: {
                gte: recentStart
              }
            }
          ]
        },
        select: {
          numeroControlePncp: true,
          objetoCompra: true,
          agency: true,
          uf: true,
          city: true,
          modalidadeNome: true,
          valorTotalEstimado: true,
          dataAberturaProposta: true,
          dataEncerramentoProposta: true,
          dataPublicacaoPncp: true,
          sourceUrl: true,
          portalSourceName: true,
          portalSourceUrl: true,
          externalPortalName: true,
          linkSistemaOrigem: true,
          linkProcessoEletronico: true
        },
        orderBy: [
          {
            dataEncerramentoProposta: "asc"
          },
          {
            dataAberturaProposta: "asc"
          },
          {
            dataPublicacaoPncp: "desc"
          }
        ],
        take: LANDING_FEATURED_RESULT_LIMIT
      });

      const selected = selectLandingOpportunity(rows, now);

      if (!selected) {
        return landingFeaturedFallback;
      }

      return mapLandingOpportunity(selected);
    } catch {
      return landingFeaturedFallback;
    }
  },
  ["landing-featured-opportunity-v1"],
  { revalidate: LANDING_FEATURED_REVALIDATE_SECONDS }
);

async function getDirectPncpFeaturedOpportunity(now: Date) {
  const rows = await fetchDirectPncpLandingRows(now);
  const selected = selectLandingOpportunity(rows, now);

  return selected ? mapLandingOpportunity(selected, "direct-pncp") : null;
}

async function fetchDirectPncpLandingRows(now: Date): Promise<LandingOpportunityRow[]> {
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - PNCP_LANDING_LOOKBACK_DAYS);

  const responses = await Promise.all(
    PNCP_LANDING_MODALITY_IDS.flatMap((modalityId) =>
      Array.from({ length: PNCP_LANDING_PAGES_PER_MODALITY }, (_, index) =>
        fetchJson<PncpLandingOpportunityResponse>(
          "https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao" +
            `?dataInicial=${formatPncpApiDate(startDate)}` +
            `&dataFinal=${formatPncpApiDate(now)}` +
            `&codigoModalidadeContratacao=${modalityId}` +
            `&pagina=${index + 1}` +
            `&tamanhoPagina=${PNCP_LANDING_PAGE_SIZE}`,
          {
            provider: "pncp-landing-featured",
            timeoutMs: PNCP_LANDING_TIMEOUT_MS,
            silentStatusCodes: [404, 429, 500, 502, 503, 504]
          }
        ).catch(() => ({ data: [] }))
      )
    )
  );

  const uniqueRows = new Map<string, LandingOpportunityRow>();

  for (const record of responses.flatMap((response) => response.data ?? [])) {
    const row = mapPncpLandingRecord(record);

    if (!row || uniqueRows.has(row.numeroControlePncp)) {
      continue;
    }

    uniqueRows.set(row.numeroControlePncp, row);
  }

  return Array.from(uniqueRows.values());
}

function mapPncpLandingRecord(record: PncpLandingOpportunityRecord): LandingOpportunityRow | null {
  const control = normalizeDisplayText(record.numeroControlePNCP);

  if (!control || !normalizeDisplayText(record.objetoCompra)) {
    return null;
  }

  return {
    numeroControlePncp: control,
    objetoCompra: record.objetoCompra,
    agency: record.orgaoEntidade?.razaoSocial ?? null,
    uf: record.unidadeOrgao?.ufSigla ?? null,
    city: record.unidadeOrgao?.municipioNome ?? null,
    modalidadeNome: record.modalidadeNome,
    valorTotalEstimado: record.valorTotalEstimado,
    dataAberturaProposta: parsePncpDate(record.dataAberturaProposta),
    dataEncerramentoProposta: parsePncpDate(record.dataEncerramentoProposta),
    dataPublicacaoPncp: parsePncpDate(record.dataPublicacaoPncp),
    sourceUrl: buildPncpOpportunityUrl(control),
    portalSourceName: "PNCP ao vivo",
    portalSourceUrl: null,
    externalPortalName: "PNCP",
    linkSistemaOrigem: record.linkSistemaOrigem ?? null,
    linkProcessoEletronico: record.linkProcessoEletronico ?? null
  };
}

function selectLandingOpportunity(rows: LandingOpportunityRow[], now: Date) {
  if (rows.length === 0) {
    return null;
  }

  const seed = Math.floor(now.getTime() / (1000 * LANDING_FEATURED_REVALIDATE_SECONDS));
  const segmentStartIndex = seed % landingSegments.length;
  const scoredRows = rows.map((row) => ({
    row,
    score: scoreLandingOpportunity(row, now),
    segmentKeys: resolveLandingOpportunitySegmentKeys(row)
  }));

  for (let offset = 0; offset < landingSegments.length; offset += 1) {
    const segment = landingSegments[(segmentStartIndex + offset) % landingSegments.length];
    const candidates = scoredRows
      .filter((item) => item.segmentKeys.includes(segment.key))
      .sort((left, right) => right.score - left.score);

    if (candidates[0]) {
      return candidates[seed % candidates.length].row;
    }
  }

  const fallbackCandidates = scoredRows.sort((left, right) => right.score - left.score);
  return fallbackCandidates[seed % Math.min(12, fallbackCandidates.length)]?.row ?? null;
}

function resolveLandingOpportunitySegmentKeys(row: LandingOpportunityRow) {
  const searchable = normalizeSearchText([row.objetoCompra, row.modalidadeNome].filter(Boolean).join(" "));

  return landingSegments
    .filter((segment) => segment.terms.some((term) => searchable.includes(normalizeSearchText(term))))
    .map((segment) => segment.key);
}

function scoreLandingOpportunity(row: LandingOpportunityRow, now: Date) {
  let score = 0;
  const futureDeadline = resolveOpportunityDeadlineDate(row);

  if (futureDeadline && futureDeadline.getTime() >= now.getTime()) {
    score += 40;
  }

  if (typeof row.valorTotalEstimado === "number" && Number.isFinite(row.valorTotalEstimado)) {
    score += 18;
  }

  if (row.agency?.trim()) {
    score += 10;
  }

  if (row.uf?.trim() || row.city?.trim()) {
    score += 8;
  }

  if (row.modalidadeNome?.trim()) {
    score += 8;
  }

  if (resolveOfficialOpportunityUrl(row)) {
    score += 8;
  }

  if (row.dataPublicacaoPncp) {
    score += Math.max(0, 8 - Math.floor((now.getTime() - row.dataPublicacaoPncp.getTime()) / 86_400_000));
  }

  return score;
}

function mapLandingOpportunity(
  row: LandingOpportunityRow,
  source: "direct-pncp" | "radar-index" = "radar-index"
): LandingFeaturedOpportunity {
  const modality = normalizeDisplayText(row.modalidadeNome) ?? "Modalidade não informada";
  const objectSummary = truncateText(normalizeDisplayText(row.objetoCompra) ?? "Objeto não informado", 150);

  return {
    mode: "real",
    badge: source === "direct-pncp" ? "Oportunidade real do PNCP" : "Oportunidade real do radar",
    status: source === "direct-pncp" ? "PNCP ao vivo" : "Radar atualizado",
    title: modality,
    objectSummary,
    agency: normalizeDisplayText(row.agency) ?? "Órgão não informado",
    location: formatLocation(row),
    modality,
    estimatedValue: formatEstimatedValue(row.valorTotalEstimado),
    deadline: formatDeadline(resolveOpportunityDeadlineDate(row)),
    origin: normalizeDisplayText(row.portalSourceName) ?? normalizeDisplayText(row.externalPortalName) ?? "PNCP",
    officialUrl: resolveOfficialOpportunityUrl(row)
  };
}

function resolveOfficialOpportunityUrl(row: LandingOpportunityRow) {
  const candidates = [
    row.portalSourceUrl,
    row.sourceUrl,
    row.linkProcessoEletronico,
    row.linkSistemaOrigem,
    buildPncpOpportunityUrl(row.numeroControlePncp)
  ];

  for (const candidate of candidates) {
    const safeUrl = normalizeSafeExternalUrl(candidate);

    if (safeUrl) {
      return safeUrl;
    }
  }

  return null;
}

function resolveOpportunityDeadlineDate(row: LandingOpportunityRow) {
  return row.dataEncerramentoProposta ?? row.dataAberturaProposta ?? row.dataPublicacaoPncp;
}

function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const match = numeroControlePncp.trim().match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);

  if (!match) {
    return null;
  }

  return `https://pncp.gov.br/app/editais/${match[1]}/${match[3]}/${Number(match[2])}`;
}

function formatPncpApiDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}${month}${day}`;
}

function parsePncpDate(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeDisplayText(value: string | null | undefined) {
  const clean = value?.replace(/\s+/g, " ").trim();
  return clean || null;
}

function truncateText(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

function formatLocation(row: LandingOpportunityRow) {
  const city = normalizeDisplayText(row.city);
  const uf = normalizeDisplayText(row.uf)?.toUpperCase();

  if (city && uf) {
    return `${city}/${uf}`;
  }

  return city ?? uf ?? "Local não informado";
}

function formatEstimatedValue(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Não informado";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatDeadline(value: Date | null) {
  if (!value || !Number.isFinite(value.getTime())) {
    return "Consultar edital";
  }

  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(value);
  const readPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${readPart("day")}/${readPart("month")}/${readPart("year")} às ${readPart("hour")}:${readPart("minute")}`;
}
