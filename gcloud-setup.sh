#!/bin/bash
set -euo pipefail

# ============================================================
# Google Cloud bootstrap script for LicitaCheck
# Provisiona: projeto, Cloud SQL (PostgreSQL 16), Cloud Storage,
# Memorystore (Redis), Secret Manager, Artifact Registry,
# Service Account, Cloud Run (web + worker), Cloud Scheduler.
# ============================================================

# ── Configuração (edite antes de executar) ──────────────────
PROJECT_ID="project-d6144ab9-9c6c-4e1a-85f"           # <<< ALTERE AQUI se for outro projeto
PROJECT_NUMBER="553364876432"
PROJECT_NAME="LicitaCheck"
REGION="southamerica-east1"            # São Paulo
ZONE="${REGION}-a"

# PostgreSQL (Cloud SQL)
DB_INSTANCE="licitacheck-db"
DB_VERSION="POSTGRES_16"
DB_NAME="licitacheck"
DB_USER="licitacheck-app"
DB_PASSWORD="$(openssl rand -base64 24)"  # gerado automaticamente

# Redis (Memorystore)
REDIS_INSTANCE="licitacheck-redis"
REDIS_VERSION="redis_7_0"
REDIS_SIZE=2  # GB

# Service Account
SA_NAME="licitacheck-sa"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

# Cloud Storage (uploads, OCR cache, emails)
BUCKET_NAME="licitacheck-data-${PROJECT_ID}"

# Artifact Registry
REPO_NAME="licitacheck-images"
REPO_LOCATION="${REGION}"

# Cloud Run
WEB_SERVICE="licitacheck-web"
WORKER_SERVICE="licitacheck-worker"

# Domínio customizado (opcional — descomente e configure se tiver)
# DOMAIN="app.licitacheck.com.br"
# DOMAIN_ADMIN="admin.licitacheck.com.br"

# ── Cores para output ───────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

info()  { echo -e "${GREEN}[INFO]${NC} $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*" >&2; }

# ── Validação inicial ────────────────────────────────────────
command -v gcloud >/dev/null 2>&1 || { error "gcloud CLI não encontrado. Instale: https://cloud.google.com/sdk/docs/install"; exit 1; }
command -v openssl >/dev/null 2>&1 || { error "openssl não encontrado."; exit 1; }

ACCOUNT=$(gcloud auth list --filter=status:ACTIVE --format="value(account)" 2>/dev/null || true)
if [[ -z "$ACCOUNT" ]]; then
  error "Nenhuma conta autenticada no gcloud. Execute: gcloud auth login"
  exit 1
fi
info "Autenticado como: $ACCOUNT"

# ── 1. Projeto ───────────────────────────────────────────────
info "Criando projeto $PROJECT_ID..."
gcloud projects create "$PROJECT_ID" --name="$PROJECT_NAME" --quiet 2>/dev/null || warn "Projeto já existe ou erro ignorado"
gcloud config set project "$PROJECT_ID"

# ── 2. APIs ──────────────────────────────────────────────────
info "Habilitando APIs..."
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  storage.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  cloudscheduler.googleapis.com \
  vpcaccess.googleapis.com \
  redis.googleapis.com \
  --quiet

# ── 3. Service Account ───────────────────────────────────────
info "Criando service account $SA_NAME..."
gcloud iam service-accounts create "$SA_NAME" \
  --display-name="LicitaCheck Service Account" --quiet 2>/dev/null || warn "SA já existe"

info "Concedendo papéis IAM..."
for ROLE in \
  roles/cloudsql.client \
  roles/storage.objectAdmin \
  roles/secretmanager.secretAccessor \
  roles/redis.viewer \
  roles/logging.logWriter \
  roles/monitoring.metricWriter \
  roles/errorreporting.writer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="$ROLE" --quiet 2>/dev/null || true
done

# ── 4. Secret Manager ────────────────────────────────────────
info "Criando secrets no Secret Manager..."
create_secret() {
  local name="$1"
  local value="$2"
  if gcloud secrets describe "$name" --project="$PROJECT_ID" >/dev/null 2>&1; then
    warn "Secret $name já existe. Atualizando valor..."
    echo -n "$value" | gcloud secrets versions add "$name" --data-file=- --quiet
  else
    echo -n "$value" | gcloud secrets create "$name" --data-file=- --quiet
  fi
}

create_secret "DATABASE_URL" "postgresql://${DB_USER}:${DB_PASSWORD}@//cloudsql/${PROJECT_ID}:${REGION}:${DB_INSTANCE}/${DB_NAME}?host=/cloudsql/${PROJECT_ID}:${REGION}:${DB_INSTANCE}"
create_secret "DB_PASSWORD" "$DB_PASSWORD"
create_secret "NEXTAUTH_SECRET" "$(openssl rand -base64 32)"
create_secret "AUTH_SECRET" "$(openssl rand -base64 32)"
create_secret "CRON_SECRET" "$(openssl rand -base64 32)"

info "Criando secrets para variáveis vazias (preencha depois)..."
for SECRET in \
  "GOOGLE_CLIENT_ID" \
  "GOOGLE_CLIENT_SECRET" \
  "MICROSOFT_CLIENT_ID" \
  "MICROSOFT_CLIENT_SECRET" \
  "OPENAI_API_KEY" \
  "GEMINI_API_KEY" \
  "GROQ_API_KEY" \
  "DEEPSEEK_API_KEY" \
  "ASAAS_API_KEY" \
  "ASAAS_WEBHOOK_TOKEN" \
  "ASAAS_WALLET_ID" \
  "SMTP_HOST" \
  "SMTP_USER" \
  "SMTP_PASSWORD" \
  "BREVO_API_KEY" \
  "EMAIL_FROM" \
  "MONITORING_SECRET_KEY" \
  "MONITORING_WEBHOOK_SECRET" \
  "UPSTASH_REDIS_REST_URL" \
  "UPSTASH_REDIS_REST_TOKEN"; do
  if ! gcloud secrets describe "$SECRET" --project="$PROJECT_ID" >/dev/null 2>&1; then
    echo -n "CHANGE_ME" | gcloud secrets create "$SECRET" --data-file=- --quiet
    info "  $SECRET criado com valor CHANGE_ME (precisa atualizar)"
  else
    warn "  $SECRET já existe"
  fi
done

# ── 5. Cloud SQL (PostgreSQL 16) ─────────────────────────────
info "Criando instância Cloud SQL $DB_INSTANCE (PostgreSQL 16, 2 vCPU, 4GB)..."
gcloud sql instances create "$DB_INSTANCE" \
  --database-version="$DB_VERSION" \
  --cpu=2 \
  --memory=4GB \
  --region="$REGION" \
  --root-password="$DB_PASSWORD" \
  --availability-type=zonal \
  --storage-size=20GB \
  --storage-auto-increase \
  --backup-start-time=03:00 \
  --quiet 2>/dev/null || warn "Instância Cloud SQL já existe ou erro ignorado"

info "Criando database $DB_NAME..."
gcloud sql databases create "$DB_NAME" \
  --instance="$DB_INSTANCE" --quiet 2>/dev/null || warn "Database já existe"

info "Criando usuário $DB_USER..."
gcloud sql users create "$DB_USER" \
  --instance="$DB_INSTANCE" \
  --password="$DB_PASSWORD" --quiet 2>/dev/null || warn "Usuário já existe"

# ── 6. Cloud Storage ─────────────────────────────────────────
info "Criando bucket gs://${BUCKET_NAME}..."
gcloud storage buckets create "gs://${BUCKET_NAME}" \
  --location="${REGION}" \
  --uniform-bucket-level-access --quiet 2>/dev/null || warn "Bucket já existe"

# ── 7. Memorystore (Redis) ───────────────────────────────────
info "Criando VPC Serverless Access connector..."
# Nota: Memorystore requer VPC para Cloud Run acessar.
# Se preferir Redis externo (Upstash/Redis Cloud), pule esta etapa.
CREATE_VPC=true
if [ "$CREATE_VPC" = true ]; then
  VPC_CONNECTOR="licitacheck-vpc-connector"
  if ! gcloud compute networks vpc-access connectors describe "$VPC_CONNECTOR" \
    --region="$REGION" >/dev/null 2>&1; then
    gcloud compute networks vpc-access connectors create "$VPC_CONNECTOR" \
      --region="$REGION" \
      --range="10.8.0.0/28" \
      --network=default --quiet
    info "VPC connector $VPC_CONNECTOR criado"
  else
    warn "VPC connector $VPC_CONNECTOR já existe"
  fi

  if ! gcloud redis instances describe "$REDIS_INSTANCE" --region="$REGION" >/dev/null 2>&1; then
    gcloud redis instances create "$REDIS_INSTANCE" \
      --size="${REDIS_SIZE}GB" \
      --region="$REGION" \
      --redis-version="$REDIS_VERSION" \
      --network=default \
      --connect-mode=private-service-access \
      --quiet
    info "Redis instance $REDIS_INSTANCE criada"

    REDIS_HOST=$(gcloud redis instances describe "$REDIS_INSTANCE" \
      --region="$REGION" --format="value(host)")
    REDIS_PORT=$(gcloud redis instances describe "$REDIS_INSTANCE" \
      --region="$REGION" --format="value(port)")

    create_secret "REDIS_URL" "redis://${REDIS_HOST}:${REDIS_PORT}"
  else
    warn "Redis instance $REDIS_INSTANCE já existe"
  fi
else
  warn "Pulando criação de Redis. Configure UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN manualmente."
fi

# ── 8. Artifact Registry ─────────────────────────────────────
info "Criando repositório Artifact Registry $REPO_NAME..."
gcloud artifacts repositories create "$REPO_NAME" \
  --repository-format=docker \
  --location="$REPO_LOCATION" \
  --description="LicitaCheck container images" \
  --quiet 2>/dev/null || warn "Repositório já existe"

IMAGE_TAG="${REPO_LOCATION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/licitacheck"

# ── 9. Cloud Build + Deploy ──────────────────────────────────
info "Iniciando build da imagem via Cloud Build..."
gcloud builds submit \
  --tag="${IMAGE_TAG}:latest" \
  --machine-type=e2_highcpu_8 \
  --timeout=30m \
  --quiet || error "Cloud Build falhou. Verifique os logs."

# ── 10. Cloud Run (Web) ──────────────────────────────────────
info "Deploy do serviço Cloud Run: $WEB_SERVICE..."
# A DATABASE_URL via Unix socket é automaticamente disponibilizada
# pelo Cloud Run + Cloud SQL quando o instance name é passado.

# Construir lista de secrets para injetar como env vars
SECRETS_ENV=""
for SECRET in \
  DATABASE_URL \
  NEXTAUTH_SECRET \
  AUTH_SECRET \
  CRON_SECRET \
  GOOGLE_CLIENT_ID \
  GOOGLE_CLIENT_SECRET \
  OPENAI_API_KEY \
  GEMINI_API_KEY \
  GROQ_API_KEY \
  DEEPSEEK_API_KEY \
  ASAAS_API_KEY \
  ASAAS_WEBHOOK_TOKEN \
  SMTP_HOST \
  SMTP_USER \
  SMTP_PASSWORD \
  BREVO_API_KEY \
  EMAIL_FROM \
  MONITORING_SECRET_KEY \
  MONITORING_WEBHOOK_SECRET \
  UPSTASH_REDIS_REST_URL \
  UPSTASH_REDIS_REST_TOKEN; do
  SECRETS_ENV="${SECRETS_ENV}${SECRET}=projects/${PROJECT_ID}/secrets/${SECRET}/versions/latest,"
done
SECRETS_ENV="${SECRETS_ENV%,}"  # remove trailing comma

gcloud run deploy "$WEB_SERVICE" \
  --image="${IMAGE_TAG}:latest" \
  --region="$REGION" \
  --service-account="$SA_EMAIL" \
  --allow-unauthenticated \
  --concurrency=80 \
  --cpu=2 \
  --memory=2Gi \
  --min-instances=0 \
  --max-instances=10 \
  --cpu-boost \
  --timeout=300 \
  --startup-cpu-boost \
  --session-affinity \
  --add-cloudsql-instances="${PROJECT_ID}:${REGION}:${DB_INSTANCE}" \
  --set-secrets="${SECRETS_ENV}" \
  --set-env-vars="NODE_ENV=production,APP_BASE_URL=https://${WEB_SERVICE}-${PROJECT_ID}.${REGION}.run.app,APP_ROLE=web,STORAGE_DRIVER=local,LOCAL_STORAGE_DIR=/data/uploads,OCR_CACHE_DIR=/data/ocr-cache,EMAIL_FILE_DIR=/data/emails,RUN_DB_MIGRATE_ON_START=true,RUN_BACKGROUND_JOBS_IN_WEB=false" \
  --update-env-vars="TENDERS_STORAGE_DIR=/data/tenders" \
  --vpc-connector="${VPC_CONNECTOR:-}" \
  --egress-settings=private-ranges-only \
  --quiet

# ── 11. Cloud Run (Worker) ───────────────────────────────────
info "Deploy do serviço Cloud Run worker: $WORKER_SERVICE..."
gcloud run deploy "$WORKER_SERVICE" \
  --image="${IMAGE_TAG}:latest" \
  --region="$REGION" \
  --service-account="$SA_EMAIL" \
  --no-allow-unauthenticated \
  --concurrency=1 \
  --cpu=2 \
  --memory=2Gi \
  --min-instances=0 \
  --max-instances=1 \
  --cpu-boost \
  --timeout=3600 \
  --add-cloudsql-instances="${PROJECT_ID}:${REGION}:${DB_INSTANCE}" \
  --set-secrets="${SECRETS_ENV}" \
  --set-env-vars="NODE_ENV=production,APP_BASE_URL=https://${WEB_SERVICE}-${PROJECT_ID}.${REGION}.run.app,APP_ROLE=worker,STORAGE_DRIVER=local,LOCAL_STORAGE_DIR=/data/uploads,OCR_CACHE_DIR=/data/ocr-cache,EMAIL_FILE_DIR=/data/emails,RUN_DB_MIGRATE_ON_START=false,RADAR_PREWARM_ON_START=true,RADAR_DIGEST_RUN_ON_START=false" \
  --update-env-vars="TENDERS_STORAGE_DIR=/data/tenders" \
  --vpc-connector="${VPC_CONNECTOR:-}" \
  --egress-settings=private-ranges-only \
  --quiet

# ── 12. Domínio customizado (opcional) ─────────────────────────
if [[ -n "${DOMAIN:-}" ]]; then
  info "Configurando domínio $DOMAIN para $WEB_SERVICE..."
  gcloud run domain-mappings create \
    --service="$WEB_SERVICE" \
    --region="$REGION" \
    --domain="$DOMAIN" --quiet 2>/dev/null || warn "Domínio $DOMAIN já configurado ou erro"
fi

if [[ -n "${DOMAIN_ADMIN:-}" ]]; then
  info "Configurando domínio $DOMAIN_ADMIN para $WEB_SERVICE..."
  gcloud run domain-mappings create \
    --service="$WEB_SERVICE" \
    --region="$REGION" \
    --domain="$DOMAIN_ADMIN" --quiet 2>/dev/null || warn "Domínio $DOMAIN_ADMIN já configurado ou erro"
fi

# ── 13. Cloud Scheduler (cron jobs) ──────────────────────────
info "Criando jobs no Cloud Scheduler..."
CRON_SECRET_VALUE=$(gcloud secrets versions access latest --secret="CRON_SECRET" --project="$PROJECT_ID")
WEB_URL="https://${WEB_SERVICE}-${PROJECT_ID}.${REGION}.run.app"

create_cron() {
  local name="$1"
  local schedule="$2"
  local endpoint="$3"
  local body="$4"
  local existing=$(gcloud scheduler jobs describe "$name" --location="$REGION" 2>/dev/null || true)
  if [[ -n "$existing" ]]; then
    warn "Cron job $name já existe. Atualizando..."
    gcloud scheduler jobs update http "$name" \
      --location="$REGION" \
      --schedule="$schedule" \
      --uri="${WEB_URL}${endpoint}" \
      --http-method=POST \
      --headers="Content-Type=application/json" \
      --message-body="${body}" \
      --oidc-service-account-email="$SA_EMAIL" \
      --oidc-token-audience="$WEB_URL" \
      --quiet 2>/dev/null || true
  else
    gcloud scheduler jobs create http "$name" \
      --location="$REGION" \
      --schedule="$schedule" \
      --uri="${WEB_URL}${endpoint}" \
      --http-method=POST \
      --headers="Content-Type=application/json" \
      --message-body="${body}" \
      --oidc-service-account-email="$SA_EMAIL" \
      --oidc-token-audience="$WEB_URL" \
      --quiet
    info "Cron $name criado"
  fi
}

create_cron "licitacheck-radar-sync" "0 */2 * * *" "/api/radar/sync" '{"cronSecret":"'"${CRON_SECRET_VALUE}"'"}'
create_cron "licitacheck-radar-digest" "0 8 * * *" "/api/radar/digest" '{"cronSecret":"'"${CRON_SECRET_VALUE}"'"}'
create_cron "licitacheck-opportunity-email" "30 8 * * *" "/api/radar/opportunity-email" '{"cronSecret":"'"${CRON_SECRET_VALUE}"'"}'
create_cron "licitacheck-document-validity" "0 10 * * *" "/api/radar/document-validity-alerts" '{"cronSecret":"'"${CRON_SECRET_VALUE}"'"}'
create_cron "licitacheck-bidding-automation" "30 */3 * * *" "/api/opportunities/bidding/automation" '{"cronSecret":"'"${CRON_SECRET_VALUE}"'"}'
create_cron "licitacheck-opportunities-cleanup" "0 6 * * 0" "/api/opportunities/cleanup" '{"cronSecret":"'"${CRON_SECRET_VALUE}"'"}'
create_cron "licitacheck-agenda-reminders" "0 7 * * *" "/api/agenda/reminders" '{"cronSecret":"'"${CRON_SECRET_VALUE}"'"}'

# ── 14. Output final ─────────────────────────────────────────
echo ""
echo "============================================================"
echo -e "${GREEN}Migração LicitaCheck para Google Cloud concluída!${NC}"
echo "============================================================"
echo ""
echo "Serviços:"
echo "  Web:    https://${WEB_SERVICE}-${PROJECT_ID}.${REGION}.run.app"
echo "  Health: https://${WEB_SERVICE}-${PROJECT_ID}.${REGION}.run.app/api/live"
echo ""
echo "Cloud SQL:"
echo "  Instância:  $DB_INSTANCE"
echo "  Database:   $DB_NAME"
echo "  Usuário:    $DB_USER"
echo "  Senha:      $DB_PASSWORD"
if [[ -n "${REDIS_HOST:-}" ]]; then
echo ""
echo "Redis (Memorystore):"
echo "  Host: $REDIS_HOST"
echo "  Port: $REDIS_PORT"
fi
echo ""
echo "Secrets pendentes (precisa atualizar com valores reais):"
for SECRET in \
  "GOOGLE_CLIENT_ID" \
  "GOOGLE_CLIENT_SECRET" \
  "OPENAI_API_KEY" \
  "GEMINI_API_KEY" \
  "ASAAS_API_KEY" \
  "SMTP_HOST" \
  "SMTP_USER" \
  "SMTP_PASSWORD"; do
  VALUE=$(gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT_ID" 2>/dev/null || echo "ERROR")
  if [[ "$VALUE" == "CHANGE_ME" ]]; then
    echo "  - $SECRET (valor atual: CHANGE_ME)"
  fi
done
echo ""
echo "Para implantar manualmente:"
echo "  gcloud builds submit --tag ${IMAGE_TAG}:latest"
echo "  gcloud run deploy $WEB_SERVICE --image ${IMAGE_TAG}:latest --region $REGION"
echo ""
echo "IMPORTANTE: Atualize os secrets com valores reais antes de usar em produção!"
echo "  gcloud secrets versions add SECRET_NAME --data-file=- <<< \"valor_real\""
echo ""
