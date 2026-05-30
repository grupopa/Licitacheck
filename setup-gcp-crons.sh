#!/bin/bash
# Script para migrar as rotinas CRON do GitHub Actions para o Google Cloud Scheduler.

set -e

# ==============================================================================
# CONFIGURACOES - ALTERE OS VALORES ABAIXO
# ==============================================================================
GCP_PROJECT="project-d6144ab9-9c6c-4e1a-85f"            # Substitua pelo ID do seu projeto no GCP
REGION="southamerica-east1"                  # Regiao onde os crons vao rodar (ex: southamerica-east1 ou us-central1)
APP_URL="https://app.licitacheck.com.br"     # A URL base da sua aplicacao (sem barra no final)
CRON_SECRET="icita-cron-2026-fixed"           # O token secret exigido pela sua API
# ==============================================================================

if [[ "$GCP_PROJECT" == "SEU_PROJECT_ID_AQUI" || "$CRON_SECRET" == "SEU_CRON_SECRET_AQUI" ]]; then
  echo "ERRO: Por favor, edite este script e configure o GCP_PROJECT e CRON_SECRET no cabecalho."
  exit 1
fi

echo "Iniciando criacao dos Cloud Scheduler Jobs no projeto $GCP_PROJECT..."

create_or_update_job() {
  local job_name="$1"
  local schedule="$2"
  local endpoint="$3"
  
  local full_uri="${APP_URL}${endpoint}"
  
  echo "--------------------------------------------------------"
  echo "Configurando: $job_name"
  echo "Horario (SP): $schedule"
  echo "URL: $full_uri"
  
  if gcloud scheduler jobs describe "$job_name" --location="$REGION" --project="$GCP_PROJECT" >/dev/null 2>&1; then
    echo "Atualizando job existente..."
    gcloud scheduler jobs update http "$job_name" \
      --schedule="$schedule" \
      --time-zone="America/Sao_Paulo" \
      --uri="$full_uri" \
      --http-method="POST" \
      --headers="X-Cron-Secret=${CRON_SECRET},Content-Type=application/json" \
      --location="$REGION" \
      --project="$GCP_PROJECT" \
      --quiet
  else
    echo "Criando novo job..."
    gcloud scheduler jobs create http "$job_name" \
      --schedule="$schedule" \
      --time-zone="America/Sao_Paulo" \
      --uri="$full_uri" \
      --http-method="POST" \
      --headers="X-Cron-Secret=${CRON_SECRET},Content-Type=application/json" \
      --location="$REGION" \
      --project="$GCP_PROJECT" \
      --quiet
  fi
  echo "Pronto!"
}

# 1. Lembretes da Agenda Diaria (Dias uteis as 07:00 da manha)
create_or_update_job "Licitacheck-Agenda-Diaria" "0 7 * * 1-5" "/api/agenda/reminders?restate=true"

# 2. Lembretes da Agenda Imediata (Exato 30 min antes - A cada 5 minutos)
create_or_update_job "Licitacheck-Agenda-Imediata" "*/5 * * * *" "/api/agenda/immediate-reminders?restate=true"

# 3. Digest Diario de Oportunidades (Todo dia as 07:00 da manha)
create_or_update_job "Licitacheck-Oportunidades-Diario" "0 7 * * *" "/api/radar/opportunity-email?mode=daily&restate=true"

# 4. Limpeza de Oportunidades (Todo dia as 03:00 da manha)
create_or_update_job "Licitacheck-Oportunidades-Limpeza" "0 3 * * *" "/api/opportunities/cleanup"

# 5. Radar Sync Incremental (A cada 30 minutos)
create_or_update_job "Licitacheck-Radar-Sync-Incremental" "*/30 * * * *" "/api/radar/sync?incremental=true&reason=gcp-incremental-30min"

# 6. Radar Sync Total (Todo dia as 06:00 e 18:00)
create_or_update_job "Licitacheck-Radar-Sync-Total" "0 6,18 * * *" "/api/radar/sync?reason=gcp-workflow-2x-dia"

# 7. Digest Semanal de Oportunidades (Todo domingo as 18:00)
create_or_update_job "Licitacheck-Oportunidades-Semanal" "0 18 * * 0" "/api/radar/digest?restate=true"

echo "========================================================"
echo "Todos os CRON Jobs foram migrados e configurados no GCP!"
echo "Voce ja pode desativar as rotinas no GitHub Actions."
