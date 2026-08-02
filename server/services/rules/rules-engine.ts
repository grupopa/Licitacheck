/**
 * Rules Engine - Executor de Regras
 * Executa regras periodicamente e aplica ações
 */

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  RuleContext,
  RuleExecutionResult,
  RuleActionLog,
  TIME,
} from "./rules-types";
import { RULES, evaluateRule, prepareContext } from "./rules-definitions";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

/**
 * Log de execução de regra
 */
async function logRuleExecution(
  result: RuleExecutionResult,
  usuarioId: string,
  oportunidadeId: string
): Promise<void> {
  try {
    await prisma.ruleActionLog.create({
      data: {
        ruleId: result.ruleId,
        oportunidadeId,
        usuarioId,
        eventType: result.eventType,
        resultado: result.success ? "sucesso" : "erro",
        erro: result.error,
        detalhes: result.params as any,
        executadoEm: result.executedAt,
      },
    });
  } catch (error) {
    logger.error("Erro ao salvar log de regra", { error, result });
  }
}

/**
 * Aplica ação de uma regra
 */
async function applyRuleAction(
  ruleId: string,
  eventType: string,
  params: Record<string, any>,
  context: RuleContext,
  usuarioId: string
): Promise<RuleExecutionResult> {
  const result: RuleExecutionResult = {
    ruleId,
    eventType: eventType as any,
    params,
    success: false,
    executedAt: new Date(),
  };

  try {
    switch (eventType) {
      case "BADGE_URGENTE":
        // Salvar badge no UI state ou cache
        logger.info("Badge urgente", {
          oportunidadeId: context.oportunidade.id,
          params,
        });
        result.success = true;
        break;

      case "AGENDA_REMOVER":
        // Remover da agenda
        if (context.agenda?.id) {
          await prisma.opportunityAgendaItem.delete({
            where: { id: context.agenda.id },
          });
          logger.info("Agenda removida", {
            oportunidadeId: context.oportunidade.id,
            motivo: params.motivoRemocao,
          });
        }
        result.success = true;
        break;

      case "MONITORAMENTO_MOSTRAR":
        // Já está visível por padrão, apenas log
        logger.info("Monitoramento visível", {
          oportunidadeId: context.oportunidade.id,
        });
        result.success = true;
        break;

      case "NOTIFICACAO_CRITICA":
        // Criar notificação persistida para o usuário
        await createUserNotification({
          userId: usuarioId,
          type: "SYSTEM",
          title: "Alerta de prazo crítico",
          message: params.mensagem ?? "Você tem um prazo crítico em uma oportunidade.",
          linkUrl: `/opportunities/${context.oportunidade.id}`,
        });
        logger.info("Notificação crítica", {
          oportunidadeId: context.oportunidade.id,
          canais: params.canal,
        });
        result.success = true;
        break;

      case "DECISAO_RECORD":
        // Registrar alteração
        logger.info("Status alterado", {
          oportunidadeId: context.oportunidade.id,
          tipo: params.tipo,
        });
        result.success = true;
        break;

      default:
        result.error = `Tipo de evento desconhecido: ${eventType}`;
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : "Erro desconhecido";
    logger.error("Erro ao aplicar regra", { error, ruleId, eventType });
  }

  return result;
}

/**
 * Executa todas as regras para todas as oportunidades ativas
 * Deve ser chamado por um cron job a cada 5 minutos
 */
export async function executeAllRules(): Promise<void> {
  const startTime = Date.now();
  let regrasExecutadas = 0;
  let acoesAplicadas = 0;
  let erros = 0;

  logger.info("Iniciando execução de regras...");

  try {
    // Buscar oportunidades abertas (últimos 30 dias)
    const cutoffDate = new Date(Date.now() - 30 * TIME.DAY);

    const oportunidades = await prisma.radarOpportunityIndex.findMany({
      where: {
        dataEncerramentoProposta: {
          gte: cutoffDate,
        },
      },
      select: {
        numeroControlePncp: true,
        objetoCompra: true,
        dataEncerramentoProposta: true,
        dataAberturaProposta: true,
        agency: true,
        cnpj: true,
        valorTotalEstimado: true,
        situacaoNormalized: true,
        source: true,
      },
      take: 1000, // Limite para não sobrecarregar
    });

    for (const opp of oportunidades) {
      // Buscar participações do usuário nesta oportunidade
      const participacoes = await prisma.opportunityAgendaItem.findMany({
        where: {
          opportunityId: opp.numeroControlePncp,
        },
        include: {
          user: {
            select: { id: true },
          },
        },
      });

      for (const part of participacoes) {
        const context = prepareContext(
          {
            id: opp.numeroControlePncp,
            numeroControlePncp: opp.numeroControlePncp,
            titulo: opp.objetoCompra || "",
            dataEncerramentoProposta: opp.dataEncerramentoProposta,
            dataAberturaProposta: opp.dataAberturaProposta,
            orgao: opp.agency || "",
            cnpj: opp.cnpj || "",
            valorTotalEstimado: opp.valorTotalEstimado
              ? Number(opp.valorTotalEstimado)
              : null,
            situacaoNormalized: opp.situacaoNormalized || "",
            source: opp.source,
          },
          {
            id: part.id,
            deciduEm: part.createdAt,
            deciduSim: part.status === "PROPOSAL" || part.status === "IN_PROGRESS",
            acaoRealizada: "none",
          }
        );

        // Testar cada regra
        for (const [ruleId, rule] of Object.entries(RULES)) {
          regrasExecutadas++;

          if (evaluateRule(rule, context)) {
            const execResult = await applyRuleAction(
              ruleId,
              rule.eventType,
              rule.eventParams,
              context,
              part.user.id
            );

            await logRuleExecution(
              execResult,
              part.user.id,
              opp.numeroControlePncp
            );

            if (execResult.success) {
              acoesAplicadas++;
            } else {
              erros++;
            }
          }
        }
      }
    }

    const duration = Date.now() - startTime;
    logger.info("Execução de regras concluída", {
      durationMs: duration,
      regrasExecutadas,
      acoesAplicadas,
      erros,
    });
  } catch (error) {
    logger.error("Erro na execução de regras", { error });
  }
}