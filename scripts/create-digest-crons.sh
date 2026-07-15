#!/bin/bash
# =============================================================================
# LicitaCheck — Criar cron jobs de digest via API
# =============================================================================
#
# Pré-requisito: Obtenha sua API key em https://console.cron-job.org → Settings → API
#
# Uso:
#   CRONJOB_API_KEY="sua-api-key-aqui" ./scripts/create-digest-crons.sh
# =============================================================================

set -e

# Configuração
CRONJOB_API_KEY="${CRONJOB_API_KEY:?CRONJOB_API_KEY não definida}"
CRON_SECRET="${CRON_SECRET:-2264d6205055d6034d5a804d68bc37bb4dcfefb7a26707969dcbd0c3d7baf92a}"
APP_URL="https://app.licitacheck.com.br"
API_BASE="https://api.cron-job.org"

echo "Criando cron jobs de digest para LicitaCheck..."
echo ""

# -----------------------------------------------------------------------------
# Job 1: Digest Diário (todo dia às 7h BRT)
# -----------------------------------------------------------------------------
echo "Criando Digest Diário..."

curl -s -X PUT \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${CRONJOB_API_KEY}" \
  -d '{
    "job": {
      "url": "'"${APP_URL}"'/api/radar/opportunity-email?mode=daily&restate=true",
      "enabled": true,
      "saveResponses": false,
      "title": "LicitaCheck - Digest Diário",
      "requestMethod": 1,
      "extendedData": {
        "headers": {
          "X-Cron-Secret": "'"${CRON_SECRET}"'"
        }
      },
      "schedule": {
        "timezone": "America/Sao_Paulo",
        "hours": [7],
        "minutes": [0],
        "wdays": [-1],
        "mdays": [-1],
        "months": [-1]
      }
    }
  }' \
  "${API_BASE}/jobs" | jq .

# -----------------------------------------------------------------------------
# Job 2: Digest Semanal (domingo às 18h BRT)
# -----------------------------------------------------------------------------
echo ""
echo "Criando Digest Semanal..."

curl -s -X PUT \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${CRONJOB_API_KEY}" \
  -d '{
    "job": {
      "url": "'"${APP_URL}"'/api/radar/digest?restate=true",
      "enabled": true,
      "saveResponses": false,
      "title": "LicitaCheck - Digest Semanal",
      "requestMethod": 1,
      "extendedData": {
        "headers": {
          "X-Cron-Secret": "'"${CRON_SECRET}"'"
        }
      },
      "schedule": {
        "timezone": "America/Sao_Paulo",
        "hours": [18],
        "minutes": [0],
        "wdays": [0],
        "mdays": [-1],
        "months": [-1]
      }
    }
  }' \
  "${API_BASE}/jobs" | jq .

echo ""
echo "Done! Verifique os jobs em https://console.cron-job.org"
