#!/bin/bash
# =============================================================================
# LicitaCheck — Configuração de Cron Jobs via cron-job.org (grátis)
# =============================================================================
# 
# O GCP Cloud Scheduler será substituído pelo cron-job.org (free tier).
# 
# PASSO 1: Acesse https://cron-job.org e crie uma conta gratuita.
# PASSO 2: Para cada job abaixo, crie um "cronjob" com:
#   - URL: https://app.licitacheck.com.br + ENDPOINT
#   - Método: POST
#   - Headers: X-Cron-Secret: SEU_CRON_SECRET
#   - Fuso: America/Sao_Paulo
# =============================================================================

APP_URL="https://app.licitacheck.com.br"
CRON_SECRET="${CRON_SECRET:-CONFIGURE_AQUI}"

echo ""
echo "======================================================"
echo "  LicitaCheck — Cron Jobs (cron-job.org)"
echo "======================================================"
echo ""
echo "Configure os seguintes jobs em https://cron-job.org:"
echo ""
echo "Header em todos: X-Cron-Secret: $CRON_SECRET"
echo "Método em todos: POST"
echo "Fuso: America/Sao_Paulo"
echo ""

cat <<TABLE
┌─────────────────────────────────────┬─────────────────────┬──────────────────────────────────────────────────────────────────────────────────┐
│ Nome                                │ Schedule            │ URL                                                                              │
├─────────────────────────────────────┼─────────────────────┼──────────────────────────────────────────────────────────────────────────────────┤
│ Agenda Diaria                       │ 0 7 * * 1-5         │ $APP_URL/api/agenda/reminders?restate=true                        │
│ Agenda Imediata (30min antes)       │ */5 * * * *         │ $APP_URL/api/agenda/immediate-reminders?restate=true              │
│ Digest Diario de Oportunidades      │ 0 7 * * *           │ $APP_URL/api/radar/opportunity-email?mode=daily&restate=true      │
│ Limpeza de Oportunidades            │ 0 3 * * *           │ $APP_URL/api/opportunities/cleanup                                │
│ Radar Sync Incremental              │ */30 * * * *        │ $APP_URL/api/radar/sync?incremental=true&reason=fly-incremental   │
│ Radar Sync Total                    │ 0 6,18 * * *        │ $APP_URL/api/radar/sync?reason=fly-2x-dia                         │
│ Digest Semanal                      │ 0 18 * * 0          │ $APP_URL/api/radar/digest?restate=true                            │
└─────────────────────────────────────┴─────────────────────┴──────────────────────────────────────────────────────────────────────────────────┘
TABLE

echo ""
echo "Alternativa paga/robusta: Upstash QStash (https://upstash.com/qstash)"
echo "======================================================"
