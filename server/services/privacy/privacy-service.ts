import {
  Prisma,
  type DataSubjectRequestStatus,
  type DataSubjectRequestType,
  type PrivacyConsentStatus,
  type PrivacyConsentType,
  type PrivacyIncidentSeverity,
  type PrivacyIncidentStatus
} from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

const privacyLogger = logger.child({
  scope: "privacy-service"
});

function isPrivacyStorageUnavailable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

const OPTIONAL_CONSENT_TYPES: PrivacyConsentType[] = ["MARKETING_EMAIL", "RADAR_PERSONALIZATION"];
const REQUIRED_CONSENT_TYPES: PrivacyConsentType[] = ["TERMS_OF_USE", "PRIVACY_POLICY"];

type ConsentDefinition = {
  type: PrivacyConsentType;
  required: boolean;
  version: string;
  legalBasis: string;
  label: string;
  description: string;
};

export type UserPrivacyConsentView = {
  type: PrivacyConsentType;
  label: string;
  description: string;
  required: boolean;
  version: string;
  status: PrivacyConsentStatus;
  grantedAt: Date | null;
  revokedAt: Date | null;
  updatedAt: Date | null;
};

export type UserDataSubjectRequestView = {
  id: string;
  type: DataSubjectRequestType;
  status: DataSubjectRequestStatus;
  requestText: string;
  responseText: string | null;
  requestedAt: Date;
  dueAt: Date | null;
  resolvedAt: Date | null;
  updatedAt: Date;
};

export type UserPrivacyOverview = {
  dsrSlaDays: number;
  consentVersion: {
    terms: string;
    privacyPolicy: string;
    marketing: string;
    radarPersonalization: string;
  };
  consents: UserPrivacyConsentView[];
  requests: UserDataSubjectRequestView[];
};

function getConsentDefinitions(): ConsentDefinition[] {
  return [
    {
      type: "TERMS_OF_USE",
      required: true,
      version: serverEnv.LGPD_TERMS_VERSION,
      legalBasis: "execucao_de_contrato",
      label: "Termos de uso",
      description: "Necessario para manter e operar a conta na plataforma."
    },
    {
      type: "PRIVACY_POLICY",
      required: true,
      version: serverEnv.LGPD_PRIVACY_POLICY_VERSION,
      legalBasis: "cumprimento_obrigacao_legal",
      label: "Política de privacidade",
      description: "Necessario para transparência sobre tratamento de dados pessoais."
    },
    {
      type: "MARKETING_EMAIL",
      required: false,
      version: serverEnv.LGPD_MARKETING_CONSENT_VERSION,
      legalBasis: "consentimento",
      label: "Comunicações comerciais",
      description: "Permite envio de novidades, conteudos e campanhas da plataforma por e-mail."
    },
    {
      type: "RADAR_PERSONALIZATION",
      required: false,
      version: serverEnv.LGPD_RADAR_PERSONALIZATION_VERSION,
      legalBasis: "consentimento",
      label: "Personalização por perfil empresarial",
      description:
        "Permite usar CNPJ/CNAE para priorizar licitacoes no Radar conforme o perfil da empresa."
    }
  ];
}

function getConsentDefinition(type: PrivacyConsentType): ConsentDefinition {
  const found = getConsentDefinitions().find((item) => item.type === type);
  if (!found) {
    throw new AppError({
      message: "Tipo de consentimento inválido.",
      code: "INVALID_CONSENT_TYPE",
      statusCode: 400
    });
  }

  return found;
}

function buildDueDate() {
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + serverEnv.LGPD_DSR_SLA_DAYS);
  return dueDate;
}

type SetConsentStatusInput = {
  userId: string;
  type: PrivacyConsentType;
  granted: boolean;
  source?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
};

async function setConsentStatus(input: SetConsentStatusInput) {
  const definition = getConsentDefinition(input.type);
  const status: PrivacyConsentStatus = input.granted ? "GRANTED" : "REVOKED";
  const now = new Date();

  try {
    return await prisma.$transaction(async (tx) => {
      const consent = await tx.userPrivacyConsent.upsert({
        where: {
          userId_type: {
            userId: input.userId,
            type: input.type
          }
        },
        create: {
          userId: input.userId,
          type: input.type,
          status,
          version: definition.version,
          legalBasis: definition.legalBasis,
          source: input.source ?? null,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          grantedAt: input.granted ? now : null,
          revokedAt: input.granted ? null : now
        },
        update: {
          status,
          version: definition.version,
          legalBasis: definition.legalBasis,
          source: input.source ?? null,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          grantedAt: input.granted ? now : null,
          revokedAt: input.granted ? null : now
        }
      });

      await tx.userPrivacyConsentLog.create({
        data: {
          userId: input.userId,
          consentId: consent.id,
          type: input.type,
          status,
          version: definition.version,
          legalBasis: definition.legalBasis,
          source: input.source ?? null,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null
        }
      });

      return consent;
    });
  } catch (error) {
    if (isPrivacyStorageUnavailable(error)) {
      privacyLogger.warn("Privacy consent tables unavailable. Skipping consent persistence.", {
        userId: input.userId,
        type: input.type,
        error
      });
      return null;
    }

    throw error;
  }
}

function toConsentView(
  type: PrivacyConsentType,
  row: {
    status: PrivacyConsentStatus;
    version: string;
    grantedAt: Date | null;
    revokedAt: Date | null;
    updatedAt: Date;
  } | null
): UserPrivacyConsentView {
  const definition = getConsentDefinition(type);

  return {
    type,
    label: definition.label,
    description: definition.description,
    required: definition.required,
    version: row?.version ?? definition.version,
    status: row?.status ?? "REVOKED",
    grantedAt: row?.grantedAt ?? null,
    revokedAt: row?.revokedAt ?? null,
    updatedAt: row?.updatedAt ?? null
  };
}

export async function ensureRegistrationConsents(input: {
  userId: string;
  acceptTerms: boolean;
  acceptPrivacyPolicy: boolean;
  source?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  if (!input.acceptTerms || !input.acceptPrivacyPolicy) {
    throw new AppError({
      message: "Aceite dos Termos de Uso e da Política de Privacidade é obrigatório.",
      code: "CONSENT_REQUIRED",
      statusCode: 400
    });
  }

  await Promise.all([
    setConsentStatus({
      userId: input.userId,
      type: "TERMS_OF_USE",
      granted: true,
      source: input.source ?? "register",
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    }),
    setConsentStatus({
      userId: input.userId,
      type: "PRIVACY_POLICY",
      granted: true,
      source: input.source ?? "register",
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    })
  ]);
}

export async function updateOptionalConsents(input: {
  userId: string;
  marketingEmail: boolean;
  radarPersonalization: boolean;
  source?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  await Promise.all([
    setConsentStatus({
      userId: input.userId,
      type: "MARKETING_EMAIL",
      granted: input.marketingEmail,
      source: input.source ?? "account-privacy",
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    }),
    setConsentStatus({
      userId: input.userId,
      type: "RADAR_PERSONALIZATION",
      granted: input.radarPersonalization,
      source: input.source ?? "account-privacy",
      ipAddress: input.ipAddress,
      userAgent: input.userAgent
    })
  ]);

  if (!input.radarPersonalization) {
    const removed = await prisma.userBusinessProfile
      .deleteMany({
        where: {
          userId: input.userId
        }
      })
      .catch((error) => {
        if (isPrivacyStorageUnavailable(error)) {
          privacyLogger.warn("Business profile table unavailable while revoking personalization.", {
            userId: input.userId,
            error
          });
          return { count: 0 };
        }

        throw error;
      });

    if (removed.count > 0) {
      privacyLogger.info("Removed business profile after radar personalization consent revocation.", {
        userId: input.userId
      });
    }
  }
}

export async function acceptRequiredConsents(input: {
  userId: string;
  source?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  await Promise.all(
    REQUIRED_CONSENT_TYPES.map((type) =>
      setConsentStatus({
        userId: input.userId,
        type,
        granted: true,
        source: input.source ?? "account-privacy",
        ipAddress: input.ipAddress,
        userAgent: input.userAgent
      })
    )
  );
}

export async function getUserPrivacyOverview(userId: string): Promise<UserPrivacyOverview> {
  const [consents, requests] = await Promise.all([
    prisma.userPrivacyConsent
      .findMany({
        where: {
          userId
        },
        select: {
          type: true,
          status: true,
          version: true,
          grantedAt: true,
          revokedAt: true,
          updatedAt: true
        }
      })
      .catch((error) => {
        if (isPrivacyStorageUnavailable(error)) {
          privacyLogger.warn("Privacy consent table unavailable while loading user overview.", {
            userId,
            error
          });
          return [];
        }

        throw error;
      }),
    prisma.dataSubjectRequest
      .findMany({
        where: {
          userId
        },
        orderBy: {
          requestedAt: "desc"
        },
        take: 40,
        select: {
          id: true,
          type: true,
          status: true,
          requestText: true,
          responseText: true,
          requestedAt: true,
          dueAt: true,
          resolvedAt: true,
          updatedAt: true
        }
      })
      .catch((error) => {
        if (isPrivacyStorageUnavailable(error)) {
          privacyLogger.warn("Data subject request table unavailable while loading user overview.", {
            userId,
            error
          });
          return [];
        }

        throw error;
      })
  ]);

  const mapped = new Map(consents.map((item) => [item.type, item]));
  const consentViews = getConsentDefinitions().map((definition) =>
    toConsentView(definition.type, mapped.get(definition.type) ?? null)
  );

  return {
    dsrSlaDays: serverEnv.LGPD_DSR_SLA_DAYS,
    consentVersion: {
      terms: serverEnv.LGPD_TERMS_VERSION,
      privacyPolicy: serverEnv.LGPD_PRIVACY_POLICY_VERSION,
      marketing: serverEnv.LGPD_MARKETING_CONSENT_VERSION,
      radarPersonalization: serverEnv.LGPD_RADAR_PERSONALIZATION_VERSION
    },
    consents: consentViews,
    requests
  };
}

export async function createDataSubjectRequest(input: {
  userId: string;
  subjectEmail?: string | null;
  type: DataSubjectRequestType;
  requestText: string;
  metadata?: Record<string, unknown>;
}) {
  const existingOpenCount = await prisma.dataSubjectRequest.count({
    where: {
      userId: input.userId,
      type: input.type,
      status: {
        in: ["OPEN", "IN_REVIEW", "IN_PROGRESS"]
      }
    }
  });

  if (existingOpenCount >= 3) {
    throw new AppError({
      message:
        "Você já possui várias solicitações deste tipo em andamento. Aguarde o retorno antes de abrir novas.",
      code: "TOO_MANY_OPEN_PRIVACY_REQUESTS",
      statusCode: 429
    });
  }

  const request = await prisma.dataSubjectRequest.create({
    data: {
      userId: input.userId,
      subjectEmail: input.subjectEmail?.trim() || null,
      type: input.type,
      requestText: input.requestText.trim(),
      status: "OPEN",
      dueAt: buildDueDate(),
      metadata: input.metadata ? toPrismaJsonValue(input.metadata) : undefined
    }
  });

  privacyLogger.info("Data subject request created.", {
    userId: input.userId,
    requestId: request.id,
    type: input.type
  });

  return request;
}

export async function listAdminDataSubjectRequests(input?: {
  page?: number;
  pageSize?: number;
  status?: DataSubjectRequestStatus | null;
}) {
  const page = Math.max(1, Math.trunc(input?.page ?? 1));
  const pageSize = Math.min(100, Math.max(10, Math.trunc(input?.pageSize ?? 20)));
  const skip = (page - 1) * pageSize;

  const where = input?.status
    ? {
        status: input.status
      }
    : {};

  const [total, rows] = await Promise.all([
    prisma.dataSubjectRequest.count({ where }),
    prisma.dataSubjectRequest.findMany({
      where,
      orderBy: {
        requestedAt: "desc"
      },
      skip,
      take: pageSize,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        closedByAdmin: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    })
  ]);

  return {
    page,
    pageSize,
    total,
    items: rows
  };
}

export async function updateAdminDataSubjectRequest(input: {
  id: string;
  adminUserId: string;
  status: DataSubjectRequestStatus;
  responseText?: string | null;
}) {
  const isClosedStatus = input.status === "COMPLETED" || input.status === "REJECTED" || input.status === "CANCELED";

  const updated = await prisma.dataSubjectRequest.update({
    where: {
      id: input.id
    },
    data: {
      status: input.status,
      responseText: input.responseText?.trim() || null,
      resolvedAt: isClosedStatus ? new Date() : null,
      closedByAdminId: isClosedStatus ? input.adminUserId : null
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      closedByAdmin: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });

  privacyLogger.info("Data subject request updated by admin.", {
    requestId: input.id,
    adminUserId: input.adminUserId,
    status: input.status
  });

  return updated;
}

export async function listPrivacyIncidents(input?: {
  page?: number;
  pageSize?: number;
  status?: PrivacyIncidentStatus | null;
}) {
  const page = Math.max(1, Math.trunc(input?.page ?? 1));
  const pageSize = Math.min(50, Math.max(10, Math.trunc(input?.pageSize ?? 20)));
  const skip = (page - 1) * pageSize;
  const where = input?.status ? { status: input.status } : {};

  const [total, items] = await Promise.all([
    prisma.privacyIncident.count({ where }),
    prisma.privacyIncident.findMany({
      where,
      orderBy: {
        detectedAt: "desc"
      },
      skip,
      take: pageSize
    })
  ]);

  return {
    page,
    pageSize,
    total,
    items
  };
}

export async function createPrivacyIncident(input: {
  adminUserId: string;
  title: string;
  description?: string | null;
  severity: PrivacyIncidentSeverity;
  affectedSubjectsEstimate?: number | null;
  affectedDataCategories?: string[];
}) {
  const incident = await prisma.privacyIncident.create({
    data: {
      title: input.title.trim(),
      description: input.description?.trim() || null,
      severity: input.severity,
      affectedSubjectsEstimate: input.affectedSubjectsEstimate ?? null,
      affectedDataCategories:
        input.affectedDataCategories?.map((value) => value.trim()).filter(Boolean) ?? [],
      createdByAdminId: input.adminUserId
    }
  });

  privacyLogger.warn("Privacy incident registered.", {
    incidentId: incident.id,
    severity: incident.severity,
    createdByAdminId: input.adminUserId
  });

  return incident;
}

export async function updatePrivacyIncident(input: {
  incidentId: string;
  adminUserId: string;
  status: PrivacyIncidentStatus;
  description?: string | null;
}) {
  const isClosed = input.status === "CLOSED";
  return prisma.privacyIncident.update({
    where: {
      id: input.incidentId
    },
    data: {
      status: input.status,
      description: input.description?.trim() || undefined,
      closedByAdminId: isClosed ? input.adminUserId : null
    }
  });
}

export async function cleanupExpiredPrivacyRecords(input?: {
  dryRun?: boolean;
}) {
  if (!serverEnv.LGPD_CLEANUP_ENABLED) {
    return {
      enabled: false,
      retentionDays: serverEnv.LGPD_DSR_RETENTION_DAYS,
      removedDataSubjectRequests: 0
    };
  }

  const cutoff = new Date(Date.now() - serverEnv.LGPD_DSR_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const where = {
    status: {
      in: ["COMPLETED", "REJECTED", "CANCELED"] as DataSubjectRequestStatus[]
    },
    resolvedAt: {
      lte: cutoff
    }
  };

  const removableCount = await prisma.dataSubjectRequest.count({ where });
  if (input?.dryRun) {
    return {
      enabled: true,
      retentionDays: serverEnv.LGPD_DSR_RETENTION_DAYS,
      removedDataSubjectRequests: 0,
      removableDataSubjectRequests: removableCount
    };
  }

  const deleteResult = await prisma.dataSubjectRequest.deleteMany({
    where
  });

  if (deleteResult.count > 0) {
    privacyLogger.info("LGPD cleanup removed closed data subject requests.", {
      count: deleteResult.count,
      retentionDays: serverEnv.LGPD_DSR_RETENTION_DAYS
    });
  }

  return {
    enabled: true,
    retentionDays: serverEnv.LGPD_DSR_RETENTION_DAYS,
    removedDataSubjectRequests: deleteResult.count,
    removableDataSubjectRequests: removableCount
  };
}

export function getPrivacyConsentTypes() {
  return {
    required: [...REQUIRED_CONSENT_TYPES],
    optional: [...OPTIONAL_CONSENT_TYPES]
  };
}

export async function hasGrantedConsent(userId: string, type: PrivacyConsentType) {
  const consent = await prisma.userPrivacyConsent
    .findUnique({
      where: {
        userId_type: {
          userId,
          type
        }
      },
      select: {
        status: true
      }
    })
    .catch((error) => {
      if (isPrivacyStorageUnavailable(error)) {
        privacyLogger.warn("Privacy consent table unavailable while checking consent status.", {
          userId,
          type,
          error
        });
        return null;
      }

      throw error;
    });

  return consent?.status === "GRANTED";
}
