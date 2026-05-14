# Restate Integration — LicitaCheck

Este documento descreve como o [Restate](https://restate.dev) foi integrado ao LicitaCheck
para substituir a orquestração frágil via GitHub Actions por workflows duráveis com retry
granular, observabilidade e tolerância a falhas.

## Arquitetura

```
┌─────────────────────┐     ┌──────────────────┐     ┌─────────────────────────┐
│  GitHub Actions /   │────▶│  Restate Server  │────▶│  Next.js App            │
│  Supercronic        │     │  (ingress:8080)  │     │  /api/restate/[...path] │
│  (scheduler)        │     │  (admin:9070)    │     │  (service handlers)     │
└─────────────────────┘     └──────────────────┘     └─────────────────────────┘
                                     │
                                     ▼
                            ┌──────────────────┐
                            │   PostgreSQL     │
                            │   (Railway)      │
                            └──────────────────┘
```

**Fluxo:**
1. Um scheduler externo (GitHub Actions, supercronic, ou Restate Cloud) envia uma
   invocação HTTP ao Restate ingress
2. O Restate server gerencia a execução durável, retries e estado
3. O Restate chama os handlers registrados no endpoint Next.js (`/api/restate/[...path]`)
4. Os handlers executam a lógica de negócio com durabilidade (cada `ctx.run()` é persistido)

## Workflows Implementados

| Service | Handler | Descrição |
|---------|---------|-----------|
| `RadarSyncWorkflow` | `runSync` | Sync completo do PNCP (2x/dia) |
| `RadarIncrementalSyncWorkflow` | `runIncrementalSync` | Sync incremental (a cada 30min) |
| `DigestWorkflow` | `sendDailyDigest` | Digest diário de oportunidades |
| `DigestWorkflow` | `sendWeeklyDigest` | Digest semanal de oportunidades |
| `AgendaReminderWorkflow` | `sendReminders` | Lembretes de agenda (dias úteis) |
| `OpportunityCleanupWorkflow` | `runCleanup` | Limpeza de oportunidades expiradas |
| `AnalysisPipelineWorkflow` | `startAnalysis` | Pipeline de análise de editais |

## Schedules (Cron)

| ID | Cron (UTC) | Horário BRT | Workflow |
|----|-----------|-------------|----------|
| `radar-sync` | `0 9,21 * * *` | 06:00/18:00 | RadarSyncWorkflow.runSync |
| `incremental-sync` | `*/30 * * * *` | A cada 30min | RadarIncrementalSyncWorkflow.runIncrementalSync |
| `daily-digest` | `0 10 * * *` | 07:00 | DigestWorkflow.sendDailyDigest |
| `weekly-digest` | `0 21 * * 0` | 18:00 (dom) | DigestWorkflow.sendWeeklyDigest |
| `agenda-reminders` | `0 10 * * 1-5` | 07:00 (seg-sex) | AgendaReminderWorkflow.sendReminders |
| `cleanup` | `0 6 * * *` | 03:00 | OpportunityCleanupWorkflow.runCleanup |

## Setup Local (Docker Compose)

### 1. Adicione o Restate server ao `docker-compose.yml`:

```yaml
services:
  restate:
    image: docker.io/restatedev/restate:latest
    container_name: restate-server
    ports:
      - "8080:8080"   # Ingress (para enviar invocações)
      - "9070:9070"   # Admin API (para registrar deployments)
      - "9071:9071"   # Metrics
    environment:
      - RESTATE_OBSERVABILITY__LOG__FORMAT=Json
    volumes:
      - restate-data:/target/restate-data

volumes:
  restate-data:
```

### 2. Variáveis de ambiente (`.env`):

```env
# URL do Restate ingress (para enviar invocações)
RESTATE_INGRESS_URL=http://localhost:8080

# URL onde o Restate server pode alcançar o Next.js app
RESTATE_SERVICE_ENDPOINT=http://host.docker.internal:3000/api/restate
```

### 3. Inicie os serviços:

```bash
# Inicie o Restate server
docker compose up restate -d

# Inicie o Next.js app
npm run dev

# Registre o deployment no Restate
curl -X POST http://localhost:9070/deployments \
  -H "Content-Type: application/json" \
  -d '{"uri": "http://host.docker.internal:3000/api/restate"}'
```

### 4. Teste uma invocação:

```bash
# Invocar o sync manualmente
curl -X POST http://localhost:8080/RadarSyncWorkflow/runSync \
  -H "Content-Type: application/json" \
  -d '{"maxPages": 10, "force": true, "reason": "manual-test"}'

# Invocar o cleanup
curl -X POST http://localhost:8080/OpportunityCleanupWorkflow/runCleanup \
  -H "Content-Type: application/json" \
  -d '{"dryRun": true}'

# Invocar a análise
curl -X POST http://localhost:8080/AnalysisPipelineWorkflow/startAnalysis \
  -H "Content-Type: application/json" \
  -d '{"analysisId": "abc123", "numeroControlePncp": "12345678000100-2024-000001", "userId": "user1"}'
```

## Deploy no Railway

### Opção A: Restate como service separado no Railway

1. Crie um novo service no Railway com a imagem `restatedev/restate:latest`
2. Configure as portas: 8080 (ingress), 9070 (admin)
3. Adicione um volume persistente montado em `/target/restate-data`
4. No service do Next.js, adicione as variáveis:
   ```
   RESTATE_INGRESS_URL=http://restate.railway.internal:8080
   RESTATE_SERVICE_ENDPOINT=http://licitacheck.railway.internal:3000/api/restate
   ```
5. Após o deploy, registre o endpoint:
   ```bash
   curl -X POST http://restate.railway.internal:9070/deployments \
     -H "Content-Type: application/json" \
     -d '{"uri": "http://licitacheck.railway.internal:3000/api/restate"}'
   ```

### Opção B: Restate Cloud (restate.dev)

1. Crie uma conta em [restate.dev](https://restate.dev)
2. Obtenha a URL do ingress e admin do seu environment
3. Configure no Railway:
   ```
   RESTATE_INGRESS_URL=https://<env-id>.env.us.restate.cloud:8080
   ```
4. Registre o deployment apontando para a URL pública do app:
   ```bash
   curl -X POST https://<env-id>.env.us.restate.cloud:9070/deployments \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer <api-key>" \
     -d '{"uri": "https://licitacheck.up.railway.app/api/restate"}'
   ```

## Registrar Handlers Após Deploy

Sempre que o código dos handlers mudar (novo service, novo handler, mudança de schema),
é necessário re-registrar o deployment:

```bash
# Forçar re-discovery dos handlers
curl -X POST http://<restate-admin>:9070/deployments \
  -H "Content-Type: application/json" \
  -d '{"uri": "<service-endpoint-url>", "force": true}'
```

## Scheduler com Supercronic

Para substituir completamente o GitHub Actions, use o [supercronic](https://github.com/aptible/supercronic)
como sidecar container:

```yaml
services:
  scheduler:
    image: aptible/supercronic:latest
    container_name: restate-scheduler
    depends_on:
      - restate
    volumes:
      - ./crontab:/etc/crontab
    command: ["/usr/local/bin/supercronic", "/etc/crontab"]
```

Gere o crontab programaticamente:

```typescript
import { generateCrontab } from "@/server/restate/scheduler";

const crontab = generateCrontab("http://restate:8080");
// Salve em ./crontab
```

## Compatibilidade com Endpoints Existentes

Os endpoints originais continuam funcionando normalmente. Para delegar ao Restate,
adicione `?restate=true` na chamada:

```bash
# Execução inline (original)
POST /api/radar/sync?force=true

# Delegação ao Restate (durável)
POST /api/radar/sync?force=true&restate=true
```

Isso permite migração gradual: teste com Restate habilitado e, quando estável,
atualize os GitHub Actions para chamar diretamente o Restate ingress.

## Variáveis de Ambiente

| Variável | Descrição | Exemplo |
|----------|-----------|---------|
| `RESTATE_INGRESS_URL` | URL do Restate ingress para enviar invocações | `http://localhost:8080` |
| `RESTATE_SERVICE_ENDPOINT` | URL onde o Restate alcança os handlers Next.js | `http://localhost:3000/api/restate` |

## Estrutura de Arquivos

```
server/restate/
├── index.ts                          # Bootstrap e export de todos os services
├── scheduler.ts                      # Configuração de schedules e helpers
└── workflows/
    ├── radar-sync.ts                 # Sync completo do PNCP
    ├── incremental-sync.ts           # Sync incremental (novo)
    ├── digest.ts                     # Digests diário e semanal
    ├── agenda-reminders.ts           # Lembretes de agenda
    ├── cleanup.ts                    # Limpeza de oportunidades
    └── analysis-pipeline.ts          # Pipeline de análise de editais

app/api/restate/[...path]/route.ts    # Bridge Next.js ↔ Restate
```

## Observabilidade

O Restate server expõe métricas Prometheus em `:9071/metrics`. Configure no Railway
ou Grafana Cloud para monitorar:

- `restate_invocation_duration_seconds` — duração das invocações
- `restate_invocation_count` — contagem de invocações por status
- `restate_journal_entries` — entradas no journal (steps executados)
- `restate_retry_count` — retries por service/handler

## Troubleshooting

**Erro: "Service not found"**
→ Re-registre o deployment via Admin API (POST /deployments)

**Erro: "Invocation timed out"**
→ Verifique se o Next.js está acessível pelo Restate server na rede interna do Railway

**Erro: "429 Too Many Requests" do PNCP**
→ O workflow já implementa backoff automático com `ctx.sleep(10_000)`. Se persistir,
  aumente o intervalo entre batches no `radar-sync.ts`

**Sync travado em RUNNING**
→ O workflow detecta syncs travados há mais de 30 minutos e permite re-execução.
  Use `?force=true` para forçar.
