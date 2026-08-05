/**
 * Email Renderer — HTML and text rendering for opportunity emails.
 *
 * Extracted from radar-opportunity-email-service.ts (M5D).
 * Pure rendering functions with no Prisma/DB access.
 */

import { buildUnsubscribeUrl } from "@/server/auth/unsubscribe-token";
import { serverEnv } from "@/server/config/env";
import type { RadarOpportunityDecisionAction } from "@/server/services/radar/radar-opportunity-fit-service";

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";
const defaultWeeklyDigestMaxItemsPerDay = 6;

// ─── Types ──────────────────────────────────────────────────────────────────

export type ScoredOpportunity = {
  opportunityId: string;
  editalId: string | null;
  title: string;
  agency: string;
  location: string;
  modality: string;
  deadline: string | null;
  estimatedValue: number | null;
  summary: string;
  score: number;
  urgency: "HIGH" | "MEDIUM" | "LOW";
  reason: string;
  attentionPoints: string[];
  decisionAction: RadarOpportunityDecisionAction;
  officialUrl: string;
  processUrl: string | null;
  radarUrl: string;
  contentHash: string;
  significantUpdatedAt: string | null;
  sourceUpdatedAt: string | null;
};

export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
};

// ─── Public API ─────────────────────────────────────────────────────────────

export function buildEmailForMode(input: {
  mode: "immediate" | "daily" | "weekly";
  recipientName: string;
  userId: string;
  windowKey: string;
  items: ScoredOpportunity[];
}): RenderedEmail {
  if (input.mode === "immediate") return buildImmediateEmail(input);
  if (input.mode === "daily") return buildDailyDigestEmail(input);
  return buildWeeklyDigestEmail(input);
}

// ─── Immediate Email ────────────────────────────────────────────────────────

function buildImmediateEmail(input: {
  recipientName: string;
  userId: string;
  items: ScoredOpportunity[];
}): RenderedEmail {
  const item = input.items[0];
  const safeName = escapeHtml(firstName(input.recipientName));
  const scorePercent = Math.round(Math.max(0, Math.min(1, item.score)) * 100);
  const subject = `Oportunidade prioritária identificada — ${scorePercent}% de aderência ao seu perfil`;
  const preheader = `Confira os detalhes e decida antes que o prazo feche. Aderência: ${scorePercent}%.`;
  const html = buildShellHtml(`
    <h1 style="margin:0 0 14px;color:#0f172a;font-size:20px;font-weight:700;line-height:1.3;">Oportunidade prioritária identificada</h1>
    <p style="margin:0 0 12px;color:#334155;">Olá, ${safeName}.</p>
    <p style="margin:0 0 18px;color:#334155;">Identificamos um edital com aderência relevante ao perfil configurado na sua conta. Avalie agora — prazos mudam rápido.</p>
    ${renderDigestOpportunityCard(item)}
    ${renderPreferencesFootnote(input.userId, "all")}
  `, preheader);
  const text = [
    "Oportunidade prioritaria identificada",
    "",
    `Ola, ${firstName(input.recipientName)}.`,
    "Identificamos um edital com aderencia relevante ao perfil configurado na sua conta.",
    "",
    `${item.title}`,
    `Orgao: ${item.agency}`,
    `Objeto: ${item.summary}`,
    `Score de aderencia: ${formatScore(item.score)}`,
    `Prazo: ${formatDatePtBr(item.deadline)}`,
    `Modalidade: ${item.modality}`,
    `Por que importa: ${item.reason}`,
    `Ver analise completa: ${item.radarUrl}`,
    "",
    `Preferencias de notificacao: ${buildAccountPreferencesUrl()}`,
    `Cancelar recebimento: ${buildUnsubscribeUrl({ userId: input.userId, mode: "all" })}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── Daily Digest Email ─────────────────────────────────────────────────────

function buildDailyDigestEmail(input: {
  recipientName: string;
  userId: string;
  windowKey: string;
  items: ScoredOpportunity[];
}): RenderedEmail {
  const safeName = escapeHtml(firstName(input.recipientName));
  const summary = summarizeDigestItems(input.items);
  const topCount = summary.prioritized > 0 ? summary.prioritized : summary.total;
  const subject = `LicitaCheck | Lembrete de hoje — ${topCount} oportunidade${topCount !== 1 ? "s" : ""} no radar (${formatDatePtBr(input.windowKey)})`;
  const preheaderParts: string[] = [];
  if (summary.prioritized > 0) preheaderParts.push(`${summary.prioritized} prioritária${summary.prioritized !== 1 ? "s" : ""}`);
  if (summary.attention > 0) preheaderParts.push(`${summary.attention} em análise`);
  const preheader = `${preheaderParts.join(" · ")}${preheaderParts.length > 0 ? " — " : ""}Acesse o painel antes do início das sessões.`;
  const html = buildShellHtml(`
    <h1 style="margin:0 0 14px;color:#0f172a;font-size:20px;font-weight:700;line-height:1.3;">Radar de hoje — ${escapeHtml(formatDatePtBr(input.windowKey))}</h1>
    <p style="margin:0 0 10px;color:#334155;">Olá, ${safeName}.</p>
    <p style="margin:0 0 18px;color:#334155;">Estas são as oportunidades com data-chave hoje. Priorize as que fazem sentido, confira os documentos críticos e deixe a decisão encaminhada antes do início das sessões.</p>
    ${renderDigestSummaryBox(summary)}
    ${input.items.map((item) => renderDigestOpportunityCard(item)).join("")}
    ${renderPreferencesFootnote(input.userId, "daily")}
  `, preheader);
  const text = [
    "LicitaCheck | Lembrete de oportunidades de hoje",
    "",
    `Ola, ${firstName(input.recipientName)}.`,
    "Estas sao as oportunidades com data-chave hoje. A ideia e simples: lembrar o que merece sua atencao antes que o dia operacional comece.",
    "Priorize as que fizerem sentido, confira documentos e deixe a decisao encaminhada com o minimo de retrabalho.",
    "",
    "Resumo:",
    `- Total analisados: ${summary.total}`,
    `- Prioritarios: ${summary.prioritized}`,
    `- Recomendados: ${summary.recommended}`,
    `- Em analise: ${summary.attention}`,
    "",
    ...input.items.flatMap((item) => [
      `${item.agency} — ${compactOpportunityType(item.modality)}`,
      `Objeto: ${item.summary}`,
      `Valor estimado: ${formatEstimatedValue(item.estimatedValue)}`,
      `Data-chave: ${formatDigestDeadline(item.deadline)}`,
      `Aderencia: ${formatDigestScore(item.score)}`,
      `Recomendacao: ${formatDigestDecision(item.decisionAction)}`,
      "Pontos de atencao:",
      ...formatDigestAttentionPoints(item).map((point) => `- ${point}`),
      `Abrir analise: ${item.radarUrl}`,
      "",
    ]),
    `Preferencias de notificacao: ${buildAccountPreferencesUrl()}`,
    `Cancelar digest diario: ${buildUnsubscribeUrl({ userId: input.userId, mode: "daily" })}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── Weekly Digest Email ────────────────────────────────────────────────────

function buildWeeklyDigestEmail(input: {
  recipientName: string;
  userId: string;
  windowKey: string;
  items: ScoredOpportunity[];
}): RenderedEmail {
  const safeName = escapeHtml(firstName(input.recipientName));
  const summary = summarizeDigestItems(input.items);
  const agenda = buildWeeklyAgenda(input.items);
  const subject = `LicitaCheck | Oportunidades da semana — ${summary.total} licitação${summary.total !== 1 ? "ões" : ""} selecionada${summary.total !== 1 ? "s" : ""} para o seu perfil`;
  const preheader = `Licitações organizadas por dia — escolha onde agir primeiro e antecipe propostas com maior chance de retorno.`;
  const html = buildShellHtml(`
    <h1 style="margin:0 0 14px;color:#0f172a;font-size:20px;font-weight:700;line-height:1.3;">Agenda da semana — ${escapeHtml(formatDatePtBr(input.windowKey))}</h1>
    <p style="margin:0 0 10px;color:#334155;">Olá, ${safeName}.</p>
    <p style="margin:0 0 18px;color:#334155;">Selecionamos as licitações mais relevantes desta semana. Use como pauta comercial: escolha onde agir primeiro, valide os documentos críticos e antecipe propostas com maior chance de retorno.</p>
    <p style="margin:0 0 20px;">
      <a href="${escapeHtml(buildAgendaAddManyUrl(input.items))}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 18px;border-radius:6px;">Adicionar todas na agenda</a>
    </p>
    ${renderDigestSummaryBox(summary)}
    ${agenda.map((day) => renderWeeklyAgendaDay(day)).join("")}
    ${renderPreferencesFootnote(input.userId, "weekly")}
  `, preheader);
  const text = [
    `LicitaCheck | Oportunidades da semana (${formatDatePtBr(input.windowKey)})`,
    "",
    `Ola, ${firstName(input.recipientName)}.`,
    "Selecionamos as licitacoes mais relevantes que acontecem entre segunda e sexta para voce entrar na semana com foco, prioridade e menos tempo perdido em edital desalinhado.",
    "Use este mapa como uma pauta comercial: escolha onde agir primeiro, valide documentos criticos e antecipe propostas com melhor chance de retorno.",
    "",
    "Resumo:",
    `- Total analisados: ${summary.total}`,
    `- Prioritarios: ${summary.prioritized}`,
    `- Recomendados: ${summary.recommended}`,
    `- Em analise: ${summary.attention}`,
    "",
    ...agenda.flatMap((day) => [
      day.label,
      ...day.items.flatMap((item) => [
        `${item.agency} — ${compactOpportunityType(item.modality)}`,
        `Objeto: ${item.summary}`,
        `Valor estimado: ${formatEstimatedValue(item.estimatedValue)}`,
        `Prazo: ${formatDigestDeadline(item.deadline)}`,
        `Aderencia: ${formatDigestScore(item.score)}`,
        `Recomendacao: ${formatDigestDecision(item.decisionAction)}`,
        "Pontos de atencao:",
        ...formatDigestAttentionPoints(item).map((point) => `- ${point}`),
        `Abrir analise: ${item.radarUrl}`,
        "",
      ]),
    ]),
    `Preferencias de notificacao: ${buildAccountPreferencesUrl()}`,
    `Cancelar digest semanal: ${buildUnsubscribeUrl({ userId: input.userId, mode: "weekly" })}`,
  ].join("\n");

  return { subject, html, text };
}

// ─── Weekly Agenda ──────────────────────────────────────────────────────────

type AgendaDay = { weekday: number; label: string; items: ScoredOpportunity[] };

function buildWeeklyAgenda(items: ScoredOpportunity[]): AgendaDay[] {
  const groups = new Map<number, ScoredOpportunity[]>();
  for (const item of items) {
    const date = item.deadline ? new Date(item.deadline) : null;
    const weekday = date && !Number.isNaN(date.getTime()) ? getSaoPauloWeekday(date) : 0;
    const key = weekday >= 1 && weekday <= 5 ? weekday : 0;
    const current = groups.get(key) ?? [];
    current.push(item);
    groups.set(key, current);
  }

  return [1, 2, 3, 4, 5, 0]
    .map((weekday) => ({
      weekday,
      label: weekday === 0 ? "Sem data definida" : formatWeekdayLabel(weekday),
      items: (groups.get(weekday) ?? []).slice(0, defaultWeeklyDigestMaxItemsPerDay),
    }))
    .filter((group) => group.items.length > 0);
}

function getSaoPauloWeekday(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TIME_ZONE,
    weekday: "short",
  }).formatToParts(date);
  const weekdayLabel = parts.find((part) => part.type === "weekday")?.value ?? "";
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekdayLabel) + 1;
}

function renderWeeklyAgendaDay(day: AgendaDay): string {
  return `
<div style="margin:0 0 28px;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;">
    <tr>
      <td style="padding:9px 14px;background:#f8fafc;border-left:4px solid #0f172a;border-radius:0 4px 4px 0;">
        <span style="font-size:12px;font-weight:800;color:#0f172a;text-transform:uppercase;letter-spacing:0.6px;">${escapeHtml(day.label)}</span>
        <span style="font-size:11px;color:#94a3b8;margin-left:10px;">${day.items.length} oportunidade${day.items.length !== 1 ? "s" : ""}</span>
      </td>
    </tr>
  </table>
  ${day.items.map((item) => renderDigestOpportunityCard(item)).join("")}
</div>`;
}

function formatWeekdayLabel(weekday: number): string {
  if (weekday === 1) return "Segunda-feira";
  if (weekday === 2) return "Terça-feira";
  if (weekday === 3) return "Quarta-feira";
  if (weekday === 4) return "Quinta-feira";
  return "Sexta-feira";
}

// ─── Summary Box ────────────────────────────────────────────────────────────

function summarizeDigestItems(items: ScoredOpportunity[]) {
  return {
    total: items.length,
    prioritized: items.filter((item) => item.decisionAction === "PRIORIZAR").length,
    recommended: items.length,
    attention: items.filter((item) => item.decisionAction === "ANALISAR").length,
  };
}

function renderDigestSummaryBox(summary: ReturnType<typeof summarizeDigestItems>): string {
  return `
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;background:#f8fafc;">
  <tr>
    <td width="25%" align="center" style="padding:14px 8px;border-right:1px solid #e2e8f0;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#0f172a;line-height:1;">${summary.total}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Analisadas</div>
    </td>
    <td width="25%" align="center" style="padding:14px 8px;border-right:1px solid #e2e8f0;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#16a34a;line-height:1;">${summary.prioritized}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Prioritárias</div>
    </td>
    <td width="25%" align="center" style="padding:14px 8px;border-right:1px solid #e2e8f0;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#0ea5e9;line-height:1;">${summary.recommended}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Recomendadas</div>
    </td>
    <td width="25%" align="center" style="padding:14px 8px;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#f59e0b;line-height:1;">${summary.attention}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Em análise</div>
    </td>
  </tr>
</table>`;
}

// ─── Opportunity Card ───────────────────────────────────────────────────────

function renderDigestOpportunityCard(item: ScoredOpportunity): string {
  const attention = formatDigestAttentionPoints(item);
  const scorePercent = Math.round(Math.max(0, Math.min(1, item.score)) * 100);
  const scoreBarFill = Math.round(scorePercent * 0.76);
  const urgencyColor = item.urgency === "HIGH" ? "#ef4444" : item.urgency === "MEDIUM" ? "#f59e0b" : "#94a3b8";
  const urgencyLabel = item.urgency === "HIGH" ? "Urgente" : item.urgency === "MEDIUM" ? "Atenção" : "Normal";
  const accentColor = item.decisionAction === "PRIORIZAR" ? "#16a34a" : "#0ea5e9";
  const decisionLabel = item.decisionAction === "PRIORIZAR" ? "PRIORIZAR" : "ANALISAR";

  return `
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;border:1px solid #e2e8f0;border-left:4px solid ${accentColor};border-radius:8px;overflow:hidden;background:#ffffff;">
  <tr>
    <td style="padding:13px 16px 10px;border-bottom:1px solid #f1f5f9;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="vertical-align:top;">
            <div style="font-size:13px;font-weight:700;color:#0f172a;line-height:1.3;">${escapeHtml(item.agency)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:3px;">${escapeHtml(compactOpportunityType(item.modality))} &bull; ${escapeHtml(item.location)}</div>
          </td>
          <td align="right" style="vertical-align:top;white-space:nowrap;padding-left:12px;">
            <span style="display:inline-block;padding:3px 9px;border-radius:12px;font-size:10px;font-weight:700;color:#ffffff;background:${urgencyColor};">${urgencyLabel}</span>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:10px 16px 8px;">
      <div style="font-size:13px;color:#0f172a;line-height:1.55;">${escapeHtml(truncateText(item.summary, 200))}</div>
    </td>
  </tr>
  <tr>
    <td style="padding:0 16px 12px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="34%" style="vertical-align:top;padding-right:8px;">
            <div style="font-size:10px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Valor estimado</div>
            <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:3px;">${escapeHtml(formatEstimatedValue(item.estimatedValue))}</div>
          </td>
          <td width="33%" style="vertical-align:top;padding-right:8px;">
            <div style="font-size:10px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Sessão pública</div>
            <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:3px;">${escapeHtml(formatDigestDeadline(item.deadline))}</div>
          </td>
          <td width="33%" style="vertical-align:top;">
            <div style="font-size:10px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Aderência</div>
            <table cellpadding="0" cellspacing="0" border="0" style="margin-top:5px;background:#e2e8f0;border-radius:3px;width:76px;height:5px;overflow:hidden;">
              <tr>
                <td width="${scoreBarFill}" style="background:${accentColor};height:5px;"></td>
                <td style="background:#e2e8f0;height:5px;"></td>
              </tr>
            </table>
            <div style="font-size:11px;font-weight:700;color:${accentColor};margin-top:3px;">${scorePercent}%</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:0 16px 12px;">
      <span style="display:inline-block;padding:3px 10px;border-radius:4px;font-size:10px;font-weight:700;color:#ffffff;background:${accentColor};">${decisionLabel}</span>
      ${attention.map((point) => `<div style="font-size:12px;color:#475569;margin-top:6px;padding-left:10px;border-left:2px solid #e2e8f0;line-height:1.5;">${escapeHtml(point)}</div>`).join("")}
    </td>
  </tr>
  <tr>
    <td style="padding:10px 16px 14px;border-top:1px solid #f1f5f9;">
      <a href="${escapeHtml(item.radarUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:12px;padding:9px 16px;border-radius:6px;">Ver análise completa</a>
      <a href="${escapeHtml(buildAgendaAddUrl(item.opportunityId))}" style="display:inline-block;margin-left:8px;background:#ffffff;color:#0f172a;text-decoration:none;font-weight:600;font-size:12px;padding:8px 14px;border-radius:6px;border:1px solid #cbd5e1;">+ Agenda</a>
    </td>
  </tr>
</table>`;
}

// ─── Shell HTML ─────────────────────────────────────────────────────────────

function buildShellHtml(content: string, preheader?: string): string {
  const preheaderHtml = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;color:#f8fafc;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
    : "";
  const accountUrl = escapeHtml(buildAccountPreferencesUrl());
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
${preheaderHtml}
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;">
  <tr><td align="center" style="padding:24px 16px;">
    <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr>
        <td style="background:#0f172a;padding:18px 28px;">
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td>
                <span style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">LicitaCheck</span>
                <span style="display:inline-block;margin-left:10px;font-size:11px;color:#94a3b8;font-weight:400;vertical-align:middle;">Radar de Oportunidades</span>
              </td>
              <td align="right">
                <span style="font-size:10px;color:#475569;">licitacheck.com.br</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:28px 28px 20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#334155;line-height:1.6;">
          ${content}
        </td>
      </tr>
      <tr>
        <td style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.6;">Este e-mail foi gerado automaticamente. Você está recebendo porque configurou notificações de oportunidades em sua conta. <a href="${accountUrl}" style="color:#64748b;text-decoration:underline;">Gerenciar preferências</a>.</p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function renderPreferencesFootnote(userId: string, mode: "daily" | "weekly" | "all"): string {
  const accountUrl = escapeHtml(buildAccountPreferencesUrl());
  const unsubscribeUrl = escapeHtml(buildUnsubscribeUrl({ userId, mode }));
  return `
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;border-top:1px solid #e2e8f0;">
  <tr>
    <td style="padding:16px 0 4px;">
      <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.7;">
        Você está recebendo este e-mail porque ativou o monitoramento de oportunidades no LicitaCheck. &nbsp;
        <a href="${accountUrl}" style="color:#64748b;text-decoration:underline;">Ajustar preferências</a> &nbsp;&bull;&nbsp;
        <a href="${unsubscribeUrl}" style="color:#64748b;text-decoration:underline;">Cancelar este tipo de notificação</a>
      </p>
    </td>
  </tr>
</table>`;
}

// ─── Formatting Helpers ─────────────────────────────────────────────────────

function buildAccountPreferencesUrl(): string {
  const baseUrl = serverEnv.APP_BASE_URL.replace(/\/+$/, "");
  return `${baseUrl}/account`;
}

function buildAgendaAddUrl(opportunityId: string): string {
  const baseUrl = serverEnv.APP_BASE_URL.replace(/\/+$/, "");
  return `${baseUrl}/agenda?add=${encodeURIComponent(opportunityId)}`;
}

function buildAgendaAddManyUrl(items: ScoredOpportunity[]): string {
  const baseUrl = serverEnv.APP_BASE_URL.replace(/\/+$/, "");
  const ids = items.map((item) => item.opportunityId).filter(Boolean).slice(0, 30);
  return `${baseUrl}/agenda?addMany=${encodeURIComponent(ids.join(","))}`;
}

function formatScore(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

function compactOpportunityType(value: string): string {
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : "Tipo não informado";
}

function formatEstimatedValue(value: number | null): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "Não informado";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function formatDigestDeadline(value: string | null): string {
  return value ? formatDatePtBr(value) : "Ver edital";
}

function formatDigestScore(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

function formatDigestDecision(action: RadarOpportunityDecisionAction): string {
  if (action === "PRIORIZAR") return "Priorizar";
  if (action === "MONITORAR") return "Monitorar";
  if (action === "SEM_PERFIL") return "Acompanhar";
  return "Analisar";
}

function formatDigestAttentionPoints(item: ScoredOpportunity): string[] {
  const points = item.attentionPoints.filter((point) => point.trim().length > 0).slice(0, 2);
  return points.length > 0 ? points : ["Ver edital para validar detalhes da oportunidade."];
}

function formatDatePtBr(value: string | null): string {
  if (!value) return "Nao informado";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function firstName(value: string): string {
  return value.trim().split(/\s+/)[0] || "Cliente";
}

function truncateText(value: string, maxLength: number): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
