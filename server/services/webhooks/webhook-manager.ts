/**
 * Webhook Manager - Core
 * Gerencia envio de webhooks com retries e assinatura HMAC
 */

import crypto from "crypto";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  WebhookEvent,
  WebhookEventType,
  WebhookSubscription,
  WebhookDeliveryResult,
  WebhookLog,
  WEBHOOK_CONFIG,
} from "./webhook-types";

/**
 * Gera UUID para eventos
 */
function generateEventId(): string {
  return `evt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

/**
 * Gera assinatura HMAC-SHA256 para o evento
 */
function generateSignature(event: WebhookEvent, secret: string): string {
  const payload = JSON.stringify(event);
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Salva log de entrega no banco
 */
async function saveWebhookLog(
  log: Omit<WebhookLog, "id">
): Promise<void> {
  try {
    await prisma.webhookLog.create({
      data: {
        empresaId: log.empresaId,
        url: log.url,
        tipo: log.tipo,
        oportunidadeId: log.oportunidadeId,
        payload: log.payload as any,
        statusHttp: log.statusHttp,
        resposta: log.resposta,
        tentativa: log.tentativa,
        sucesso: log.sucesso,
        criadoEm: log.criadoEm,
      },
    });
  } catch (error) {
    logger.error("Erro ao salvar webhook log", { error, log });
  }
}

/**
 * Atualiza data do último envio na subscription
 */
async function updateLastSent(
  subscriptionId: string
): Promise<void> {
  try {
    await prisma.webhookSubscription.update({
      where: { id: subscriptionId },
      data: { ultimoEnvioEm: new Date() },
    });
  } catch (error) {
    logger.error("Erro ao atualizar subscription", { error, subscriptionId });
  }
}

/**
 * Envia webhook para uma URL com retries
 */
async function sendWebhookWithRetry(
  url: string,
  event: WebhookEvent,
  subscriptionId: string,
  secret: string,
  retries = WEBHOOK_CONFIG.maxRetries
): Promise<WebhookDeliveryResult> {
  let lastError: string | undefined;
  const startTime = Date.now();

  // Compute HMAC over the event payload (with signature field zeroed)
  const signableEvent = { ...event, signature: "" };
  const signature = generateSignature(signableEvent, secret);
  const signedEvent = { ...event, signature };

  for (let attempt = 1; attempt <= retries; attempt++) {
    const attemptStart = Date.now();

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "LicitaCheck-Webhook/1.0",
          "X-Signature": signature,
          "X-Delivery-ID": signedEvent.id,
          "X-Attempt": String(attempt),
        },
        body: JSON.stringify(signedEvent),
        signal: AbortSignal.timeout(WEBHOOK_CONFIG.timeoutMs),
      });

      const durationMs = Date.now() - attemptStart;

      if (response.ok) {
        // Sucesso!
        await saveWebhookLog({
          empresaId: event.empresa.id,
          url,
          tipo: event.tipo,
          oportunidadeId: event.oportunidade.id,
          payload: event.payload,
          statusHttp: response.status,
          resposta: await response.text().catch(() => null),
          tentativa: attempt,
          sucesso: true,
          criadoEm: new Date(),
        });

        await updateLastSent(subscriptionId);

        return {
          success: true,
          attempt,
          statusCode: response.status,
          durationMs,
        };
      }

      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError =
        error instanceof Error ? error.message : "Erro desconhecido";
    }

    // Se ainda tem retries, espera com backoff exponencial
    if (attempt < retries) {
      const delay = Math.min(
        WEBHOOK_CONFIG.baseDelayMs * Math.pow(2, attempt - 1),
        WEBHOOK_CONFIG.maxDelayMs
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  // Todos os retries falharam
  const durationMs = Date.now() - startTime;

  await saveWebhookLog({
    empresaId: event.empresa.id,
    url,
    tipo: event.tipo,
    oportunidadeId: event.oportunidade.id,
    payload: event.payload,
    statusHttp: null,
    resposta: lastError || null,
    tentativa: retries,
    sucesso: false,
    criadoEm: new Date(),
  });

  logger.error("Webhook falhou após todos os retries", {
    url,
    eventId: event.id,
    retries,
    lastError,
  });

  return {
    success: false,
    attempt: retries,
    error: lastError,
    durationMs,
  };
}

/**
 * Cria objeto de evento completo
 */
export async function buildWebhookEvent(
  tipo: WebhookEventType,
  oportunidadeId: string,
  usuarioId: string,
  payload: Record<string, any>
): Promise<WebhookEvent | null> {
  const [usuario, oportunidade] = await Promise.all([
    prisma.user.findUnique({
      where: { id: usuarioId },
      include: { businessProfile: true },
    }),
    prisma.radarOpportunityIndex.findUnique({
      where: { numeroControlePncp: oportunidadeId },
    }),
  ]);

  if (!usuario || !oportunidade) {
    logger.error("Dados não encontrados para webhook", {
      usuarioId,
      oportunidadeId,
    });
    return null;
  }

  const empresaNome = usuario.businessProfile?.companyName || usuario.companyName || "Empresa";
  const empresaId = usuario.businessProfile?.cnpj || usuario.id;

  const event: WebhookEvent = {
    id: generateEventId(),
    timestamp: new Date(),
    tipo,
    usuario: {
      id: usuario.id,
      nome: usuario.name,
      email: usuario.email,
    },
    empresa: {
      id: empresaId,
      nome: empresaNome,
    },
    oportunidade: {
      id: oportunidade.numeroControlePncp,
      numero: oportunidade.procurementNumber || oportunidade.numeroControlePncp,
      titulo: oportunidade.pncpVisibleTitle || oportunidade.objetoCompra || "",
      orgao: oportunidade.agency || "",
      valor: Number(oportunidade.valorTotalEstimado) || 0,
      dataEncerramento: oportunidade.dataEncerramentoProposta || new Date(),
      linkDetalhes: `https://licitacheck.com.br/radar/${oportunidade.numeroControlePncp}`,
    },
    payload,
    signature: "", // Adicionada depois com HMAC
  };

  return event;
}

/**
 * Dispara webhook para todas as subscriptions ativas de uma empresa
 */
export async function dispatchWebhookEvent(
  tipo: WebhookEventType,
  oportunidadeId: string,
  usuarioId: string,
  payload: Record<string, any> = {}
): Promise<void> {
  const event = await buildWebhookEvent(tipo, oportunidadeId, usuarioId, payload);
  if (!event) return;

  // Buscar subscriptions ativas para este tipo de evento
  const subscriptions = await prisma.webhookSubscription.findMany({
    where: {
      empresaId: event.empresa.id,
      ativo: true,
      OR: [
        { eventosInscritos: { has: tipo } },
        { eventosInscritos: { has: "test" } }, // Recebem todos
      ],
    },
  });

  if (subscriptions.length === 0) {
    logger.debug("Nenhuma subscription ativa para evento", { tipo, oportunidadeId });
    return;
  }

  logger.info("Disparando webhooks", {
    tipo,
    oportunidadeId,
    subscriptionsCount: subscriptions.length,
  });

  // Enviar para cada subscription em paralelo
  const results = await Promise.all(
    subscriptions.map((sub) =>
      sendWebhookWithRetry(
        sub.url,
        event,
        sub.id,
        sub.userId // TODO: usar segredo específico da empresa
      )
    )
  );

  const sucessos = results.filter((r) => r.success).length;
  logger.info("Webhooks disparados", {
    tipo,
    total: subscriptions.length,
    sucessos,
    falhas: subscriptions.length - sucessos,
  });
}

/**
 * Cria uma nova subscription de webhook
 */
export async function createWebhookSubscription(
  empresaId: string,
  userId: string,
  url: string,
  eventos: WebhookEventType[]
): Promise<WebhookSubscription> {
  // Validar URL HTTPS
  if (!url.startsWith("https://")) {
    throw new Error("URL deve ser HTTPS");
  }

  // Testar webhook com evento de teste
  const testEvent: WebhookEvent = {
    id: "test-" + generateEventId(),
    timestamp: new Date(),
    tipo: "test",
    usuario: { id: userId, nome: "Teste", email: "test@test.com" },
    empresa: { id: empresaId, nome: "Empresa Teste" },
    oportunidade: {
      id: "test",
      numero: "TEST-001",
      titulo: "Teste de Webhook",
      orgao: "Órgão Teste",
      valor: 0,
      dataEncerramento: new Date(),
      linkDetalhes: "https://licitacheck.com.br",
    },
    payload: { teste: true },
    signature: "test-signature",
  };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "LicitaCheck-Webhook/1.0",
        "X-Signature": testEvent.signature,
        "X-Delivery-ID": testEvent.id,
      },
      body: JSON.stringify(testEvent),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (error) {
    throw new Error(
      "Webhook test failed. URL inválida ou indisponível."
    );
  }

  // Salvar subscription
  const subscription = await prisma.webhookSubscription.create({
    data: {
      empresaId,
      userId,
      url,
      eventosInscritos: eventos,
      ativo: true,
      testedEm: new Date(),
    },
  });

  return {
    id: subscription.id,
    empresaId: subscription.empresaId,
    url: subscription.url,
    eventosInscritos: subscription.eventosInscritos as WebhookEventType[],
    ativo: subscription.ativo,
    testedEm: subscription.testedEm,
    ultimoEnvioEm: subscription.ultimoEnvioEm,
    criadoEm: subscription.criadoEm,
  };
}