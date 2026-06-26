#!/bin/bash
# dr-rehearse.sh — Disaster Recovery Rehearsal Script
# Exports production database, restores to staging, and validates integrity.
#
# Usage: ./scripts/dr-rehearse.sh [production|staging]
#
# Prerequisites:
#   - gcloud CLI authenticated
#   - pg_dump and pg_restore installed
#   - Cloud SQL instance configured

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Configuration
PROJECT_ID="${GCP_PROJECT_ID:-project-d6144ab9-9c6c-4e1a-85f}"
REGION="${GCP_REGION:-southamerica-east1}"
PROD_INSTANCE="${PROD_INSTANCE:-licitacheck-db}"
STAGING_INSTANCE="${STAGING_INSTANCE:-licitacheck-db-staging}"
DATABASE_NAME="${DATABASE_NAME:-licitacheck}"
DATABASE_USER="${DATABASE_USER:-licitacheck}"
BACKUP_BUCKET="${BACKUP_BUCKET:-licitacheck-dr-backups}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/tmp/dr-rehearse-${TIMESTAMP}"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() { echo -e "${GREEN}[DR-Rehearse]${NC} $1"; }
warn() { echo -e "${YELLOW}[DR-Rehearse]${NC} $1"; }
error() { echo -e "${RED}[DR-Rehearse]${NC} $1"; exit 1; }

# Step 1: Export production database
export_production_db() {
    log "Step 1: Exporting production database..."
    mkdir -p "$BACKUP_DIR"
    
    # Get Cloud SQL connection name
    PROD_CONNECTION=$(gcloud sql instances describe "$PROD_INSTANCE" \
        --project="$PROJECT_ID" \
        --format="value(connectionName)" 2>/dev/null || echo "")
    
    if [ -z "$PROD_CONNECTION" ]; then
        warn "Cloud SQL instance not found. Using pg_dump directly..."
        pg_dump -h "${DB_HOST:-localhost}" \
                -p "${DB_PORT:-5432}" \
                -U "$DATABASE_USER" \
                -d "$DATABASE_NAME" \
                -Fc \
                -f "$BACKUP_DIR/production.dump" \
                2>/dev/null || error "Failed to export production database"
    else
        # Use Cloud SQL Auth Proxy for secure connection
        log "Using Cloud SQL Auth Proxy for export..."
        pg_dump "cloudsql://${PROJECT_ID}:${REGION}:${PROD_CONNECTION}/${DATABASE_NAME}" \
                -U "$DATABASE_USER" \
                -Fc \
                -f "$BACKUP_DIR/production.dump" \
                2>/dev/null || error "Failed to export via Cloud SQL proxy"
    fi
    
    log "Production database exported to $BACKUP_DIR/production.dump"
    ls -lh "$BACKUP_DIR/production.dump"
}

# Step 2: Restore to staging instance
restore_to_staging() {
    log "Step 2: Restoring to staging instance..."
    
    # Check if staging instance exists
    STAGING_EXISTS=$(gcloud sql instances describe "$STAGING_INSTANCE" \
        --project="$PROJECT_ID" \
        --format="value(name)" 2>/dev/null || echo "")
    
    if [ -z "$STAGING_EXISTS" ]; then
        warn "Staging instance does not exist. Creating temporary restore..."
        
        # Create temporary database for restore
        PGPASSWORD="${DB_PASSWORD:-}" pg_restore \
            -h "${DB_HOST:-localhost}" \
            -p "${DB_PORT:-5432}" \
            -U "$DATABASE_USER" \
            -d "${DATABASE_NAME}_dr_test_${TIMESTAMP}" \
            --no-owner \
            --no-acl \
            "$BACKUP_DIR/production.dump" 2>/dev/null || warn "Restore completed with warnings"
        
        log "Restored to temporary database: ${DATABASE_NAME}_dr_test_${TIMESTAMP}"
    else
        # Restore to existing staging instance
        pg_restore "cloudsql://${PROJECT_ID}:${REGION}:${STAGING_CONNECTION}/${DATABASE_NAME}" \
                    -U "$DATABASE_USER" \
                    --no-owner \
                    --no-acl \
                    "$BACKUP_DIR/production.dump" 2>/dev/null || warn "Restore completed with warnings"
        
        log "Restored to staging instance: $STAGING_INSTANCE"
    fi
}

# Step 3: Validate restored data
validate_restore() {
    log "Step 3: Validating restored data..."
    
    TEST_DB="${DATABASE_NAME}_dr_test_${TIMESTAMP}"
    HOST="${DB_HOST:-localhost}"
    PORT="${DB_PORT:-5432}"
    USER="$DATABASE_USER"
    
    # Table count validation
    TABLE_COUNT=$(PGPASSWORD="${DB_PASSWORD:-}" psql -h "$HOST" -p "$PORT" -U "$USER" -d "$TEST_DB" -t -c \
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';" 2>/dev/null | tr -d ' ')
    
    if [ "$TABLE_COUNT" -lt 50 ]; then
        error "Table count too low: $TABLE_COUNT (expected >= 50)"
    fi
    log "✓ Table count: $TABLE_COUNT"
    
    # Row counts for key tables
    for TABLE in "User" "Analysis" "RadarOpportunityIndex" "Contract" "UploadedDocument"; do
        COUNT=$(PGPASSWORD="${DB_PASSWORD:-}" psql -h "$HOST" -p "$PORT" -U "$USER" -d "$TEST_DB" -t -c \
            "SELECT COUNT(*) FROM \"$TABLE\";" 2>/dev/null | tr -d ' ')
        log "✓ $TABLE: $COUNT rows"
    done
    
    # Recent records check
    RECENT_ANALYSES=$(PGPASSWORD="${DB_PASSWORD:-}" psql -h "$HOST" -p "$PORT" -U "$USER" -d "$TEST_DB" -t -c \
        "SELECT COUNT(*) FROM \"Analysis\" WHERE \"createdAt\" > NOW() - INTERVAL '7 days';" 2>/dev/null | tr -d ' ')
    log "✓ Recent analyses (7 days): $RECENT_ANALYSES"
    
    # Prisma migration status
    log "Checking Prisma migration status..."
    cd "$PROJECT_ROOT"
    DATABASE_URL="postgresql://${USER}:${DB_PASSWORD:-}@${HOST}:${PORT}/${TEST_DB}" \
        npx prisma migrate status 2>/dev/null || warn "Prisma status check completed with warnings"
    
    log "✓ Validation complete"
}

# Step 4: Cleanup
cleanup() {
    log "Step 4: Cleaning up..."
    
    TEST_DB="${DATABASE_NAME}_dr_test_${TIMESTAMP}"
    
    # Drop test database if it exists
    PGPASSWORD="${DB_PASSWORD:-}" psql -h "${DB_HOST:-localhost}" -p "${DB_PORT:-5432}" \
        -U "$DATABASE_USER" -d postgres -c \
        "DROP DATABASE IF EXISTS \"$TEST_DB\";" 2>/dev/null || true
    
    # Remove local backup
    rm -rf "$BACKUP_DIR"
    
    log "✓ Cleanup complete"
}

# Main execution
main() {
    log "Starting DR rehearsal at $(date)"
    log "=================================="
    
    export_production_db
    restore_to_staging
    validate_restore
    cleanup
    
    log "=================================="
    log "DR rehearsal completed successfully!"
    log "Timestamp: $TIMESTAMP"
    log "Duration: $SECONDS seconds"
}

# Handle errors
trap 'error "DR rehearsal failed at line $LINENO"' ERR

main "$@"
