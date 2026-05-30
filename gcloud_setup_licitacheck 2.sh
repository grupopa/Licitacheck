#!/bin/bash
#
# Google Cloud bootstrap script for the LicitaCheck SaaS.
#
# This script provisions the core infrastructure needed to run LicitaCheck on
# Google Cloud: a project, Cloud SQL (PostgreSQL) instance, storage bucket,
# service account with appropriate roles, container image, and Cloud Run
# deployment. Edit the variables below to suit your environment before
# running. Note that running this script will incur costs on your Google
# Cloud bill. Review the commands and customise settings such as region,
# CPU/memory for Cloud SQL, and IAM roles as needed.

set -euo pipefail

# ----------------------------
# Configuration Variables
# ----------------------------

# Change these values to match your preferred setup. Project IDs must be
# globally unique across all Google Cloud customers. Avoid uppercase
# characters or underscores.

PROJECT_ID="YOUR_GCP_PROJECT_ID"
PROJECT_NAME="LicitaCheck Project"
# Region where services will run. 'southamerica-east1' is São Paulo.
REGION="southamerica-east1"

# Cloud SQL configuration
DB_INSTANCE="licitacheck-db"
DB_VERSION="POSTGRES_14"
DB_NAME="licitacheck"
DB_USERNAME="licitacheck_user"
DB_PASSWORD="REPLACE_WITH_STRONG_PASSWORD"

# Service account that Cloud Run will use
SERVICE_ACCOUNT_NAME="licitacheck-sa"

# Cloud Storage bucket (must be globally unique)
BUCKET_NAME="licitacheck-storage-${PROJECT_ID}"

# Container image and Cloud Run service names
IMAGE_NAME="licitacheck"
CLOUD_RUN_SERVICE="licitacheck-api"

# ----------------------------
# End of configuration
# ----------------------------

# Create the project if it does not exist. If you already created a
# project manually, comment out the next two lines.
echo "Creating project ${PROJECT_ID}..."
gcloud projects create "${PROJECT_ID}" --name="${PROJECT_NAME}" || true
gcloud config set project "${PROJECT_ID}"

# Enable required APIs
echo "Enabling required APIs..."
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  storage.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com

# Create a service account for the Cloud Run service
echo "Creating service account ${SERVICE_ACCOUNT_NAME}..."
gcloud iam service-accounts create "${SERVICE_ACCOUNT_NAME}" \
  --display-name="LicitaCheck Service Account" || true

SERVICE_ACCOUNT_EMAIL="${SERVICE_ACCOUNT_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

# Grant the service account permissions to access Cloud SQL, Cloud Storage and secrets
echo "Granting IAM roles to service account..."
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SERVICE_ACCOUNT_EMAIL}" \
  --role="roles/cloudsql.client" || true

gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SERVICE_ACCOUNT_EMAIL}" \
  --role="roles/storage.admin" || true

gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SERVICE_ACCOUNT_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" || true

# Create the Cloud SQL instance
echo "Creating Cloud SQL instance ${DB_INSTANCE}..."
gcloud sql instances create "${DB_INSTANCE}" \
  --database-version="${DB_VERSION}" \
  --cpu=2 \
  --memory=4GB \
  --region="${REGION}" \
  --root-password="${DB_PASSWORD}" || true

# Create the PostgreSQL database and a user
echo "Creating database ${DB_NAME} and user ${DB_USERNAME}..."
gcloud sql databases create "${DB_NAME}" --instance="${DB_INSTANCE}" || true
gcloud sql users create "${DB_USERNAME}" --instance="${DB_INSTANCE}" \
  --password="${DB_PASSWORD}" || true

# Create a Cloud Storage bucket for persistent documents
echo "Creating storage bucket gs://${BUCKET_NAME}..."
gcloud storage buckets create "gs://${BUCKET_NAME}" --location="${REGION}" || true

# Build the container image from your source code
# Assumes you are running this script from the root of the LicitaCheck repository
echo "Building container image gcr.io/${PROJECT_ID}/${IMAGE_NAME}..."
gcloud builds submit --tag "gcr.io/${PROJECT_ID}/${IMAGE_NAME}"

# Deploy the image to Cloud Run
echo "Deploying Cloud Run service ${CLOUD_RUN_SERVICE}..."
gcloud run deploy "${CLOUD_RUN_SERVICE}" \
  --image "gcr.io/${PROJECT_ID}/${IMAGE_NAME}" \
  --region "${REGION}" \
  --service-account "${SERVICE_ACCOUNT_EMAIL}" \
  --allow-unauthenticated \
  --add-cloudsql-instances "${PROJECT_ID}:${REGION}:${DB_INSTANCE}" \
  --update-env-vars "DATABASE_URL=postgresql://${DB_USERNAME}:${DB_PASSWORD}@//cloudsql/${PROJECT_ID}:${REGION}:${DB_INSTANCE}/${DB_NAME}?host=/cloudsql/${PROJECT_ID}:${REGION}:${DB_INSTANCE}" \
  --update-env-vars "STORAGE_BUCKET=gs://${BUCKET_NAME}" \
  --min-instances=0 \
  --max-instances=3

echo "\nDeployment complete!\n"
echo "Remember to update DB_PASSWORD with a secure password and adjust CPU/memory as appropriate."
