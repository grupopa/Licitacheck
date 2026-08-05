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
CRON_SECRET="${CRON_SECRET:?CRON_SECRET não definido — defina no .env}"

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
│ Radar Sync Incremental              │ */30 * * * *        │ $APP_URL/api/radar/sync?incremental=true&reason=vps-incremental   │
│ Radar Sync Total                   │ 0 6,18 * * *        │ $APP_URL/api/radar/sync?reason=vps-2x-dia                         │
│ Radar Sync Health Check             │ */15 * * * *        │ $APP_URL/api/cron/radar-sync-health                             │
│ WhatsApp Notifications             │ */10 * * * *        │ $APP_URL/api/cron/whatsapp-notifications                         │
│ Catalogo Sync CATMAT               │ 0 2 * * *           │ $APP_URL/api/catalogo/sync?type=CATMAt&maxPages=10               │
│ Catalogo Sync CATSER              │ 0 3 * * *           │ $APP_URL/api/catalogo/sync?type=CATSER&maxPages=5                │
│ Pre-carga PNCP                    │ 0 5 */3 * * *         │ $APP_URL/api/cron/precarga-pncp                                 │
│ Digest Semanal                    │ 0 18 * * 0          │ $APP_URL/api/radar/digest?restate=true                            │
│ Instar Sync (Prefeituras)         │ 0 6 * * 1,4         │ $APP_URL/api/cron/instar-sync                                    │
│ Elmar Sync (Elmar Tecnologia)      │ 0 7 * * 1,4         │ $APP_URL/api/cron/elmar-sync                                      │
└─────────────────────────────────────┴─────────────────────┴──────────────────────────────────────────────────────────────────────────────────┘
TABLE

echo ""
echo "Alternativa paga/robusta: Upstash QStash (https://upstash.com/qstash)"
echo "======================================================"
