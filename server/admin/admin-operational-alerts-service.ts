import { prisma } from "@/server/infra/database/db";

export type AdminOperationalAlertSeverity = "critical" | "warning" | "info";

export type AdminOperationalAlert = {
  id: string;
  severity: AdminOperationalAlertSeverity;
  title: string;
  description: string;
  metricLabel: string;
  metricValue: string;
};

function percent(value: number, total: number) {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return Number(((value / total) * 100).toFixed(2));
}

function asCurrency(valueInCents: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(valueInCents / 100);
}

export async function getAdminOperationalAlerts() {
  const now = Date.now();
  const since24h = new Date(now - 24 * 60 * 60 * 1000);
  const staleDigestThreshold = new Date(now - 8 * 24 * 60 * 60 * 1000);
  const staleExtractionThreshold = new Date(now - 2 * 60 * 60 * 1000);

  const [
    runLogs24h,
    runErrors24h,
    alertDeliveries24h,
    alertDeliveryFailures24h,
    radarSearches24h,
    radarSearchFailures24h,
    digestEnabledProfiles,
    digestFailures24h,
    staleDigestProfiles,
    agendaReminderFailures24h,
    agendaReminderSent24h,
    staleExtractions,
    failedDocumentQueueJobs24h,
    queuedDocumentBacklog,
    pendingCheckouts24h,
    aiPlanDenials24h,
    aiThrottled24h
  ] = await Promise.all([
    prisma.monitoringRunLog.count({
      where: {
        createdAt: {
          gte: since24h
        }
      }
    }),
    prisma.monitoringRunLog.count({
      where: {
        createdAt: {
          gte: since24h
        },
        status: {
          in: ["error", "session_expired", "expired_connection"]
        }
      }
    }),
    prisma.monitoringAlertDelivery.count({
      where: {
        createdAt: {
          gte: since24h
        }
      }
    }),
    prisma.monitoringAlertDelivery.count({
      where: {
        createdAt: {
          gte: since24h
        },
        status: "FAILED"
      }
    }),
    prisma.radarSearchLog.count({
      where: {
        createdAt: {
          gte: since24h
        }
      }
    }),
    prisma.radarSearchLog.count({
      where: {
        createdAt: {
          gte: since24h
        },
        success: false
      }
    }),
    prisma.userBusinessProfile.count({
      where: {
        opportunityDigestEnabled: true
      }
    }),
    prisma.userBusinessProfile.count({
      where: {
        opportunityDigestEnabled: true,
        lastDigestFailureAt: {
          gte: since24h
        }
      }
    }),
    prisma.userBusinessProfile.count({
      where: {
        opportunityDigestEnabled: true,
        weeklyOpportunityDigestEnabled: true,
        cnpj: {
          not: ""
        },
        opportunityEmailDeliveries: {
          none: {
            deliveryType: "WEEKLY",
            status: "SENT",
            sentAt: {
              gte: staleDigestThreshold
            }
          }
        }
      }
    }),
    prisma.opportunityAgendaReminderLog.count({
      where: {
        createdAt: {
          gte: since24h
        },
        status: "FAILED"
      }
    }),
    prisma.opportunityAgendaReminderLog.count({
      where: {
        createdAt: {
          gte: since24h
        },
        status: "SENT"
      }
    }),
    prisma.uploadedDocument.count({
      where: {
        uploadedAt: {
          lte: staleExtractionThreshold
        },
        extractionStatus: {
          in: ["PENDING", "MANUAL_REVIEW"]
        }
      }
    }),
    prisma.documentIngestionJob.count({
      where: {
        updatedAt: {
          gte: since24h
        },
        status: "FAILED"
      }
    }),
    prisma.documentIngestionJob.count({
      where: {
        status: {
          in: ["QUEUED", "RETRY", "PROCESSING"]
        }
      }
    }),
    prisma.billingCheckoutSession.aggregate({
      where: {
        createdAt: {
          gte: since24h
        },
        status: "PENDING"
      },
      _count: {
        _all: true
      },
      _sum: {
        amountCents: true
      }
    }),
    prisma.adminAuditLog.findMany({
      where: {
        createdAt: {
          gte: since24h
        },
        resourceType: "ai_access",
        action: "ai_denied_plan"
      },
      select: {
        resourceId: true
      }
    }),
    prisma.adminAuditLog.findMany({
      where: {
        createdAt: {
          gte: since24h
        },
        resourceType: "ai_access",
        action: "ai_throttled"
      },
      select: {
        resourceId: true
      }
    })
  ]);

  const monitoringErrorRate = percent(runErrors24h, runLogs24h);
  const deliveryFailureRate = percent(alertDeliveryFailures24h, alertDeliveries24h);
  const radarErrorRate = percent(radarSearchFailures24h, radarSearches24h);
  const digestFailureRate = percent(digestFailures24h, digestEnabledProfiles);
  const pendingCheckoutAmount = pendingCheckouts24h._sum.amountCents ?? 0;
  const aiPlanDeniedCount = aiPlanDenials24h.length;
  const aiPlanDeniedUsers = new Set(
    aiPlanDenials24h
      .map((entry) => entry.resourceId)
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
  ).size;
  const aiThrottledCount = aiThrottled24h.length;
  const aiThrottledUsers = new Set(
    aiThrottled24h
      .map((entry) => entry.resourceId)
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
  ).size;
  const alerts: AdminOperationalAlert[] = [];

  if (monitoringErrorRate >= 20 || runErrors24h >= 20) {
    alerts.push({
      id: "monitoring-run-errors",
      severity: "critical",
      title: "Erro elevado no monitoramento",
      description:
        "As rotinas de monitoramento estão falhando acima do esperado e podem atrasar alertas ao cliente.",
      metricLabel: "Falha 24h",
      metricValue: `${monitoringErrorRate.toFixed(1)}% (${runErrors24h}/${runLogs24h})`
    });
  } else if (monitoringErrorRate >= 10 || runErrors24h >= 8) {
    alerts.push({
      id: "monitoring-run-warning",
      severity: "warning",
      title: "Instabilidade moderada no monitoramento",
      description:
        "Há sinais de erro no polling de portais; vale revisar conexões expiradas e políticas de retry.",
      metricLabel: "Falha 24h",
      metricValue: `${monitoringErrorRate.toFixed(1)}% (${runErrors24h}/${runLogs24h})`
    });
  }

  if (deliveryFailureRate >= 12 || alertDeliveryFailures24h >= 12) {
    alerts.push({
      id: "delivery-failure",
      severity: deliveryFailureRate >= 25 ? "critical" : "warning",
      title: "Falhas de entrega de alerta",
      description:
        "Parte dos alertas não chegou por e-mail/WhatsApp. Reavalie credenciais, provedores e limites de envio.",
      metricLabel: "Falha de entrega 24h",
      metricValue: `${deliveryFailureRate.toFixed(1)}% (${alertDeliveryFailures24h}/${alertDeliveries24h})`
    });
  }

  if (radarErrorRate >= 15 || radarSearchFailures24h >= 25) {
    alerts.push({
      id: "radar-search-errors",
      severity: radarErrorRate >= 30 ? "critical" : "warning",
      title: "Erros no Radar de licitacoes",
      description:
        "Consultas do Radar estao degradadas e podem reduzir cobertura de licitacoes para clientes.",
      metricLabel: "Erro de busca 24h",
      metricValue: `${radarErrorRate.toFixed(1)}% (${radarSearchFailures24h}/${radarSearches24h})`
    });
  }

  if (staleDigestProfiles > 0) {
    alerts.push({
      id: "stale-digests",
      severity: staleDigestProfiles >= 20 ? "warning" : "info",
      title: "Digest semanal atrasado",
      description:
        "Existem contas com digest ativo sem envio recente. Isso reduz engajamento e percepção de valor.",
      metricLabel: "Contas afetadas",
      metricValue: String(staleDigestProfiles)
    });
  }

  if (digestFailures24h > 0) {
    alerts.push({
      id: "digest-failures-24h",
      severity: digestFailureRate >= 18 || digestFailures24h >= 15 ? "critical" : "warning",
      title: "Falhas recentes no digest semanal",
      description:
        "Contas com digest ativo registraram erro no envio nas últimas 24h. Revise credenciais de e-mail e fila de entrega.",
      metricLabel: "Falha digest 24h",
      metricValue: `${digestFailureRate.toFixed(1)}% (${digestFailures24h}/${digestEnabledProfiles})`
    });
  }

  if (agendaReminderFailures24h > 0) {
    alerts.push({
      id: "agenda-reminder-failures",
      severity: agendaReminderFailures24h >= 5 ? "warning" : "info",
      title: "Falha em lembretes da agenda",
      description:
        "Alguns lembretes de licitacoes do dia nao foram entregues. Revise o e-mail transacional e o cron da agenda.",
      metricLabel: "Falhas 24h",
      metricValue: `${agendaReminderFailures24h} falha(s), ${agendaReminderSent24h} enviado(s)`
    });
  }

  if (staleExtractions > 0) {
    alerts.push({
      id: "stale-extractions",
      severity: staleExtractions >= 30 ? "warning" : "info",
      title: "Fila documental acumulada",
      description:
        "Documentos com extração pendente/manual review estão acumulando e podem atrasar análises.",
      metricLabel: "Documentos pendentes",
      metricValue: String(staleExtractions)
    });
  }

  if (failedDocumentQueueJobs24h > 0) {
    alerts.push({
      id: "document-queue-failures",
      severity: failedDocumentQueueJobs24h >= 10 ? "warning" : "info",
      title: "Falhas na fila de documentos",
      description:
        "Parte dos documentos falhou após tentativas automáticas. Revise logs de extração, OCR e qualidade do arquivo.",
      metricLabel: "Falhas 24h",
      metricValue: String(failedDocumentQueueJobs24h)
    });
  }

  if (queuedDocumentBacklog >= 40) {
    alerts.push({
      id: "document-queue-backlog",
      severity: queuedDocumentBacklog >= 100 ? "critical" : "warning",
      title: "Backlog elevado na fila de documentos",
      description:
        "A fila de ingestão de documentos está acima do esperado e pode atrasar atualização das análises.",
      metricLabel: "Fila ativa",
      metricValue: String(queuedDocumentBacklog)
    });
  }

  if ((pendingCheckouts24h._count._all ?? 0) >= 6) {
    alerts.push({
      id: "pending-checkouts",
      severity: "info",
      title: "Checkout pendente em volume relevante",
      description:
        "Há sessões de pagamento pendentes em 24h. Vale revisar UX de pagamento e gatilhos de recuperação.",
      metricLabel: "Valor pendente",
      metricValue: asCurrency(pendingCheckoutAmount)
    });
  }

  if (aiPlanDeniedCount >= 12) {
    alerts.push({
      id: "ai-plan-abuse",
      severity: aiPlanDeniedCount >= 40 || aiPlanDeniedUsers >= 20 ? "critical" : "warning",
      title: "Tentativas repetidas de IA sem permissao de plano",
      description:
        "Clientes em plano sem IA estao insistindo no uso do recurso. Ajuste comunicacao in-app e gatilhos de upgrade para evitar friccao.",
      metricLabel: "Bloqueios IA 24h",
      metricValue: `${aiPlanDeniedCount} bloqueios em ${aiPlanDeniedUsers} conta(s)`
    });
  }

  if (aiThrottledCount >= 20) {
    alerts.push({
      id: "ai-throttled-abuse",
      severity: aiThrottledCount >= 60 || aiThrottledUsers >= 25 ? "critical" : "warning",
      title: "Picos de requisicao em endpoints de IA",
      description:
        "Foram aplicados bloqueios de rate-limit em IA. Revise automacoes de clientes, cargas de chat e politicas de uso.",
      metricLabel: "Throttle IA 24h",
      metricValue: `${aiThrottledCount} bloqueios em ${aiThrottledUsers} conta(s)`
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    alerts
  };
}
