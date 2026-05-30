# LicitaCheck

LicitaCheck is a SaaS-style MVP for Brazilian public procurement analysis. It combines competitor verification by CNPJ, edital requirement extraction, qualification-document auditing, deterministic compliance checks, print-friendly reports, optional local AI support through Ollama, and a basic commercial/admin layer for plans, pricing content, and user access.

## Changelog

### Production launch hardening

- Added runtime environment guardrails for production (`server/config/env.ts`) with explicit validation for:
  - `APP_BASE_URL` in production
  - email delivery mode and provider credentials
  - Mercado Pago credentials when billing is enabled
  - AI provider credentials when AI is enabled
- Added integration health snapshot helper (`server/config/integrations.ts`) to expose safe readiness status without secrets.
- Hardened `/api/health` with:
  - database ping
  - writable storage checks (uploads, OCR cache, email outbox)
  - integration readiness summary
  - no-store cache header and 503 on core readiness failure
- Hardened cron endpoints with shared secure auth helper (`server/security/cron-auth.ts`):
  - removed secret previews and verbose credential logs
  - added timing-safe secret comparison
- Hardened Railway startup (`scripts/railway-start.mjs`) to ensure runtime directories before app boot.
- Improved dashboard onboarding for first login:
  - primary CTA: `Criar analise`
  - secondary CTA: `Abrir radar`
  - short next-step explanation
- Added explicit launch playbook in [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md).

### LGPD operational hardening

- Added LGPD data models in Prisma:
  - consent snapshots and consent logs
  - data subject requests (DSR)
  - privacy incident register
- Added mandatory Terms/Privacy acceptance on registration.
- Added optional consent controls for marketing communication and radar personalization.
- Added account privacy center for consent management and DSR opening/tracking.
- Added admin privacy operations at `/admin/privacy` for DSR and incident handling.
- Added LGPD retention cleanup for closed DSR records in the scheduled cleanup endpoint.

## What is included

- Public marketing landing page with product positioning and pricing
- Public pricing page backed by database-managed plan records
- User registration, login, logout, cookie-based sessions, and e-mail activation
- Mercado Pago plan checkout with webhook-based subscription upgrade
- Admin console for:
  - plan and price management
  - marketing copy management
  - user role and plan management
- Authenticated dashboard at `/dashboard`
- Multi-step analysis intake flow
- Radar de oportunidades at `/radar` with PNCP search + one-click import
- Analysis workspace with:
  - overview
  - CNPJ consultation
  - documents
  - requirements
  - compliance
  - report
- Real PNCP integration
- PNCP oportunidade import (detail + attachment links in report)
- Real TCU integration
- Optional official CEIS/CNEP integration with API token
- SICAF assisted/manual workflow with official links and evidence upload
- Deterministic requirement extraction in Portuguese
- Deterministic document classification
- Deterministic compliance engine with safe wording
- Optional local AI assistance for executive synthesis through Ollama
- OCR fallback for scanned PDFs
- Print-friendly report page
- Seed data with demo users, plans, and analyses

## Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- Prisma
- PostgreSQL
- Zod
- React Hook Form
- Local development storage
- Vitest

## Project structure

```text
app/
components/
lib/
prisma/
server/
storage/
tests/
types/
```

## Environment variables

Create `.env` from `.env.example`.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | `postgresql://postgres:postgres@localhost:5432/licitacheck?schema=public` | PostgreSQL connection string |
| `NEXT_PUBLIC_APP_NAME` | No | `LicitaCheck` | Public application name |
| `LOCAL_STORAGE_DIR` | No | `./storage/uploads` | Local upload root |
| `STORAGE_DRIVER` | No | `local` | Storage driver selector |
| `LOG_LEVEL` | No | `info` | Structured log level |
| `MAX_UPLOAD_FILE_SIZE_BYTES` | No | `26214400` | Max upload size per file |
| `MAX_UPLOAD_FILES_PER_REQUEST` | No | `5` | Max files per upload request |
| `ALLOWED_UPLOAD_EXTENSIONS` | No | `.pdf,.txt` | Allowed upload extensions |
| `ALLOWED_UPLOAD_MIME_TYPES` | No | `application/pdf,text/plain` | Allowed upload MIME types |
| `REAL_PNCP_PROVIDER_ENABLED` | No | `true` | Enables official PNCP lookup |
| `REAL_TCU_PROVIDER_ENABLED` | No | `true` | Enables official TCU lookup |
| `REAL_TRANSPARENCIA_PROVIDER_ENABLED` | No | `false` | Enables official CEIS/CNEP lookup |
| `TRANSPARENCIA_API_TOKEN` | No | empty | Portal da Transparência API token |
| `PROCUREMENT_HTTP_TIMEOUT_MS` | No | `15000` | External provider timeout |
| `AUTH_SESSION_TTL_DAYS` | No | `30` | Session cookie lifetime |
| `APP_BASE_URL` | No | `http://localhost:3000` | Base URL used in verification e-mails |
| `EMAIL_VERIFICATION_TTL_HOURS` | No | `24` | Verification-link lifetime |
| `EMAIL_DELIVERY_MODE` | No | `file` | `file` for local outbox, `smtp` for SMTP delivery, `brevo_api` for Brevo HTTP API delivery |
| `EMAIL_FROM` | No | `LicitaCheck <no-reply@licitacheck.local>` | Sender shown in verification e-mails |
| `BREVO_API_KEY` | No | empty | Brevo API key used when `EMAIL_DELIVERY_MODE=brevo_api` |
| `EMAIL_FILE_DIR` | No | `./storage/emails` | Local outbox directory when `EMAIL_DELIVERY_MODE=file` |
| `SMTP_HOST` | No | empty | SMTP host for production e-mail delivery |
| `SMTP_PORT` | No | `587` | SMTP port |
| `SMTP_SECURE` | No | `false` | Whether SMTP uses implicit TLS |
| `SMTP_USER` | No | empty | SMTP username |
| `SMTP_PASSWORD` | No | empty | SMTP password |
| `MP_CHECKOUT_ENABLED` | No | `false` | Enables Mercado Pago checkout/subscription flow |
| `MP_ACCESS_TOKEN` | No | empty | Mercado Pago production access token |
| `MP_WEBHOOK_TOKEN` | No | empty | Shared token to protect the webhook URL |
| `MP_WEBHOOK_SECRET` | No | empty | Mercado Pago webhook HMAC secret (`x-signature`) |
| `NEXT_PUBLIC_MP_PUBLIC_KEY` | No | empty | Mercado Pago public key for future client-side bricks |
| `RAILWAY_VOLUME_MOUNT_PATH` | No | empty | Automatically set by Railway when a persistent volume is attached |
| `AI_ANALYSIS_ENABLED` | No | `false` | Enables optional Ollama support |
| `OLLAMA_BASE_URL` | No | `http://127.0.0.1:11434/api` | Ollama base URL |
| `OLLAMA_MODEL` | No | `qwen2.5:7b` | Ollama model |
| `OLLAMA_TIMEOUT_MS` | No | `45000` | Ollama request timeout |
| `OLLAMA_KEEP_ALIVE` | No | `10m` | Ollama keep alive hint |
| `OCR_ENABLED` | No | `true` | Enables OCR fallback |
| `OCR_LANGUAGES` | No | `por` | Tesseract language pack(s) |
| `OCR_LANG_PATH` | No | empty | Optional Tesseract language-data path |
| `OCR_CACHE_DIR` | No | `./storage/ocr-cache` | OCR cache directory |
| `OCR_MAX_PAGES_PER_DOCUMENT` | No | `0` | Max pages to OCR, `0` means all |
| `OCR_RENDER_SCALE` | No | `1.2` | PDF render scale before OCR |
| `OCR_TRIGGER_MIN_CHARACTERS` | No | `40` | Minimum native text length before OCR is skipped |
| `LGPD_TERMS_VERSION` | No | `2026-03-27` | Active Terms of Use version for consent records |
| `LGPD_PRIVACY_POLICY_VERSION` | No | `2026-03-27` | Active Privacy Policy version for consent records |
| `LGPD_MARKETING_CONSENT_VERSION` | No | `2026-03-27` | Version label for marketing consent |
| `LGPD_RADAR_PERSONALIZATION_VERSION` | No | `2026-03-27` | Version label for radar personalization consent |
| `LGPD_DSR_SLA_DAYS` | No | `15` | Internal due window for DSR responses |
| `LGPD_DSR_RETENTION_DAYS` | No | `730` | Retention for closed DSR records before cleanup |
| `LGPD_CLEANUP_ENABLED` | No | `true` | Enables LGPD cleanup in scheduled cleanup endpoint |
| `MONITORING_V2_ENABLED` | No | `true` | Enables monitoring module |
| `MONITORING_SECRET_KEY` | No | empty | Encrypts monitoring connection credentials |
| `MONITORING_WEBHOOK_SECRET` | No | empty | Shared secret for `/api/monitoring-v2/webhook` ingestion |
| `RESTATE_IDENTITY_KEYS` | No | empty | Comma-separated Restate request identity public keys for `/api/restate` signature validation |
| `MONITORING_ORCHESTRATOR_MAX_EVENTS` | No | `200` | Max events processed per orchestrator execution |
| `MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED` | No | `false` | Enables periodic monitoring sweep in worker startup |
| `MONITORING_ORCHESTRATOR_RUN_ON_START` | No | `false` | Runs one sweep at worker startup |
| `MONITORING_ORCHESTRATOR_INTERVAL_SECONDS` | No | `120` | Interval between monitoring sweeps in worker mode (for `comprasgov`, prefer `<=90`, ideal `60`) |
| `MONITORING_ORCHESTRATOR_MAX_USERS` | No | `200` | Max monitored users processed per sweep |
| `MONITORING_ORCHESTRATOR_PORTAL` | No | empty | Optional portal filter for sweeps (`bll`, `bnc`, `comprasgov`...) |
| `CERTIDOES_EXPIRATION_SCHEDULER_ENABLED` | No | `false` | Enables periodic certificate expiration checks in worker startup |
| `CERTIDOES_EXPIRATION_RUN_ON_START` | No | `false` | Runs one certificate expiration scan at worker startup |
| `CERTIDOES_EXPIRATION_INTERVAL_MINUTES` | No | `720` | Interval between certificate expiration checks in worker mode |
| `MONITORING_WHATSAPP_ENABLED` | No | `false` | Enables WhatsApp alert delivery |
| `MONITORING_WHATSAPP_PROVIDER` | No | `webhook` | WhatsApp provider: `webhook`, `twilio`, or `evolution` |
| `MONITORING_WHATSAPP_TIMEOUT_MS` | No | `15000` | Timeout for WhatsApp delivery requests |
| `MONITORING_WHATSAPP_RECIPIENTS` | No | empty | Comma-separated fallback recipients (E.164) |
| `MONITORING_WHATSAPP_WEBHOOK_URL` | No | empty | Outbound webhook URL when provider is `webhook` |
| `MONITORING_WHATSAPP_WEBHOOK_TOKEN` | No | empty | Optional bearer token for webhook provider |
| `MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID` | No | empty | Twilio Account SID when provider is `twilio` |
| `MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN` | No | empty | Twilio Auth Token when provider is `twilio` |
| `MONITORING_WHATSAPP_TWILIO_FROM` | No | empty | Twilio approved sender (`whatsapp:+55...`) |
| `MONITORING_WHATSAPP_TWILIO_STATUS_CALLBACK_URL` | No | empty | Optional Twilio status callback URL |
| `MONITORING_WHATSAPP_EVOLUTION_BASE_URL` | No | empty | Evolution API base URL when provider is `evolution` |
| `MONITORING_WHATSAPP_EVOLUTION_APIKEY` | No | empty | Evolution API key header value |
| `MONITORING_WHATSAPP_EVOLUTION_INSTANCE` | No | empty | Evolution instance name |

## Local setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create `.env`

PowerShell:

```powershell
Copy-Item .env.example .env
```

Bash:

```bash
cp .env.example .env
```

### 3. Start PostgreSQL

Option A, Docker:

```bash
npm run db:start
```

Option B, local PostgreSQL:

- install PostgreSQL locally
- create a database named `licitacheck`
- keep `DATABASE_URL` aligned with your local credentials

### 4. Apply the schema

```bash
npm run prisma:push
```

### 5. Seed demo data

```bash
npm run prisma:seed
```

This seed creates:

- one admin account
- two customer accounts
- three plans
- marketing site settings
- three demo analyses

### 6. Start the app

```bash
npm run dev
```

Open:

- public site: `http://localhost:3000`
- dashboard after login: `http://localhost:3000/dashboard`
- admin console: `http://localhost:3000/admin`

When `EMAIL_DELIVERY_MODE=file`, activation e-mails are written to `storage/emails` locally instead of being sent over SMTP/API.

In production, use `EMAIL_DELIVERY_MODE=smtp` or `EMAIL_DELIVERY_MODE=brevo_api` for real account activation.

## Fast beta deploy on Railway

If your goal is to put the MVP on the internet quickly for a small group of testers, the simplest path is:

- deploy to Railway
- keep `AI_ANALYSIS_ENABLED=false`
- attach one persistent volume
- use Railway PostgreSQL

Recommended performance split in production:

- `web` service:
  - `APP_ROLE=web`
  - `RUN_BACKGROUND_JOBS_IN_WEB=false`
  - keep heavy schedulers disabled
- `worker` service:
  - `APP_ROLE=worker`
  - enable only the background schedulers you really want

This avoids PNCP syncs, document queue workers, digests, and monitoring sweeps competing with page navigation on the same web instance.

This repository already includes:

- `Dockerfile`
- `railway.json`
- `/api/health`
- startup script with `prisma migrate deploy` retry logic

Before production cut-over, run the launch checklist:

- [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md)

### Recommended Railway setup for a small beta

1. Create a new Railway project.
2. Add a PostgreSQL service.
3. Add a volume to the app service.
4. Deploy this repository as the app service.
5. Set the environment variables below.

### Minimum Railway environment variables

```env
NODE_ENV=production
DATABASE_URL=<Railway PostgreSQL URL>
APP_BASE_URL=https://your-public-domain.example
NEXT_PUBLIC_APP_NAME=LicitaCheck
STORAGE_DRIVER=local
LOCAL_STORAGE_DIR=/data/uploads
OCR_CACHE_DIR=/data/ocr-cache
LOG_LEVEL=info
REAL_PNCP_PROVIDER_ENABLED=true
REAL_TCU_PROVIDER_ENABLED=true
REAL_TRANSPARENCIA_PROVIDER_ENABLED=false
AI_ANALYSIS_ENABLED=false
RUN_DB_MIGRATE_ON_START=true
ADMIN_BOOTSTRAP_EMAIL=seu-email-admin@empresa.com
ADMIN_BOOTSTRAP_PASSWORD=uma-senha-forte
ADMIN_BOOTSTRAP_NAME=Seu Nome
EMAIL_DELIVERY_MODE=brevo_api
EMAIL_FROM=LicitaCheck <no-reply@seudominio.com.br>
BREVO_API_KEY=<brevo-api-key>
BILLING_PROVIDER=asaas
ASAAS_ENV=production
ASAAS_API_KEY=<asaas-api-key>
ASAAS_WEBHOOK_TOKEN=<token-aleatorio-forte>
```

Para configurar PIX, cartão, boleto e recorrência via Asaas, veja `docs/billing-asaas.md`.

Optional:

```env
TRANSPARENCIA_API_TOKEN=<official token>
# SMTP alternative (if you do not want Brevo API mode):
SMTP_HOST=<smtp-host>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<smtp-user>
SMTP_PASSWORD=<smtp-password>
```

LGPD (recommended explicit values in production):

```env
LGPD_TERMS_VERSION=2026-03-27
LGPD_PRIVACY_POLICY_VERSION=2026-03-27
LGPD_MARKETING_CONSENT_VERSION=2026-03-27
LGPD_RADAR_PERSONALIZATION_VERSION=2026-03-27
LGPD_DSR_SLA_DAYS=15
LGPD_DSR_RETENTION_DAYS=730
LGPD_CLEANUP_ENABLED=true
```

### Mercado Pago setup (subscriptions)

1. In Mercado Pago Developers, open your app and copy production credentials.
2. Set these variables in Railway:
   - `MP_CHECKOUT_ENABLED=true`
   - `MP_ACCESS_TOKEN=<production access token>`
   - `NEXT_PUBLIC_MP_PUBLIC_KEY=<production public key>`
   - `MP_WEBHOOK_SECRET=<webhook signature secret>`
   - `MP_WEBHOOK_TOKEN=<random secret token>` (optional fallback)
3. Configure Mercado Pago webhook URL:
   - `https://SEU_DOMINIO/api/billing/mercadopago/webhook`
4. In LicitaCheck pricing page, logged users can click "Assinar com Mercado Pago" and complete checkout.
5. Approved webhook events automatically move the user to the selected plan.

### Why AI should stay off in the first beta

- the product already works without it
- free / low-cost beta environments are not a good fit for local Ollama inference
- you avoid overspending before validating user interest
- you can turn it on later in a stronger environment

### Volume mount on Railway

Use the attached Railway volume for:

- uploads
- OCR cache

Recommended mount path:

```text
/data
```

Then keep:

```env
LOCAL_STORAGE_DIR=/data/uploads
OCR_CACHE_DIR=/data/ocr-cache
```

### Create the first admin safely

Do not run `npm run prisma:seed` in a shared beta environment, because the seed resets data.

In Railway, the startup script now creates or updates the admin automatically whenever these variables are present:

- `ADMIN_BOOTSTRAP_EMAIL`
- `ADMIN_BOOTSTRAP_PASSWORD`
- `ADMIN_BOOTSTRAP_NAME`

The automatic bootstrap:

- keeps existing data
- ensures plans and site settings exist
- creates or updates the admin user idempotently on deploy

If you want to run the same logic manually in another environment, use:

```bash
npm run bootstrap:admin
```

## Recommended Git flow for production

Use a two-branch flow to avoid sending untested changes directly to the public Railway deployment:

- `main`: production branch watched by Railway
- `dev`: validation branch for local work and GitHub backup

Recommended day-to-day workflow:

1. Start new work from `dev`.
2. Test locally with `npm run validate` or at least `npm run typecheck`, `npm run lint`, and the relevant manual flows.
3. Push to `dev`.
4. When the change is approved, merge `dev` into `main`.
5. Push `main` to trigger the production deploy on Railway.

Example commands:

```bash
git checkout dev
git pull origin dev
git checkout -b feature/my-change
# make changes
git add .
git commit -m "Describe the change"
git push -u origin feature/my-change

# after validation
git checkout dev
git merge --no-ff feature/my-change
git push origin dev

# promote to production
git checkout main
git pull origin main
git merge --no-ff dev
git push origin main
```

## Demo credentials

The seed creates these accounts with strong default local passwords:

- `admin@licitacheck.local` (`SEED_ADMIN_PASSWORD`)
- `demo@licitacheck.local` (`SEED_DEMO_PASSWORD`)
- `cliente@licitacheck.local` (`SEED_CUSTOMER_PASSWORD`)

Set the `SEED_*_PASSWORD` environment variables before running `prisma:seed` if you want custom values.
Production seed is blocked by default and requires `ALLOW_PRODUCTION_SEED=true`.

## Optional local AI with Ollama

If Ollama is already running locally, enable it in `.env`:

```env
AI_ANALYSIS_ENABLED="true"
OLLAMA_BASE_URL="http://127.0.0.1:11434/api"
OLLAMA_MODEL="qwen2.5:7b"
```

Then restart the app and reprocess an analysis.

The deterministic engine remains the source of compliance status. AI is assistive only.

## Real vs mocked

### Real

- app pages and route handlers
- authentication and session cookies
- plan, pricing, user, and site-setting persistence
- local storage and upload metadata persistence
- deterministic extraction, classification, and compliance logic
- OCR fallback for scanned PDFs
- report snapshot generation
- official PNCP lookup
- official TCU lookup
- optional local AI support through Ollama

### Mocked or assisted

- CEIS/CNEP when no official token is configured
- SICAF automation
- advanced legal interpretation

## Validation

```bash
npm run prisma:validate
npm run typecheck
npm run lint
npm test
npm run build
```

Or run the combined check:

```bash
npm run validate
```

## Production readiness checklist

Use [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md) as the source of truth for:

- pre-launch checks
- Railway setup and required env vars
- smoke-test flow
- rollback flow

## Development notes

- Uploaded files are stored under `storage/uploads/<analysisId>/`
- OCR cache is stored under `storage/ocr-cache/`
- Radar temporary import files are removed after processing
- `.zip/.rar/.7z` extraction uses embedded `7zip-bin` in the app runtime
- The root route `/` is public marketing
- The authenticated product dashboard lives at `/dashboard`
- The admin console lives at `/admin` and requires an admin account
- Public pricing and marketing copy are editable from the admin console
- Report export is currently browser print / save-as-PDF

## Current limitations

- SICAF remains an assisted/manual workflow
- CEIS/CNEP live lookup still depends on the official API token
- Mercado Pago flow is focused on plan upgrades and basic webhook sync (no advanced dunning/invoice retries yet)
- Password reset still does not exist yet
- No tenant/team isolation beyond per-user ownership exists yet
- Generic queue workers are still limited; only configured schedulers (Radar/Monitoring) run in worker mode
- Very poor scans can still require manual review after OCR
- Local Ollama is not part of the recommended first public beta deployment

## Next production steps

1. Expand billing into full lifecycle automation (proration, retries, cancellation windows, invoices).
2. Add password reset and optional multi-factor authentication.
3. Add organization/team tenancy and invitation flows.
4. Move uploads and OCR cache to production-grade object storage.
5. Add background jobs for OCR, extraction, and report generation.
6. Expand assisted public-source workflows into richer evidence collection and audit trails.
