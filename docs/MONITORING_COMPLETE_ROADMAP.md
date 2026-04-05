# Monitoramento Completo de Portais e WhatsApp

## Objetivo
Implementar monitoramento operacional de portais de licitação com detecção de menções por **CNPJ**, **nome da empresa** e **palavras-chave**, com alertas em tempo real no sistema e no WhatsApp.

## Estratégia Recomendada (em produção)
1. **API oficial / webhook do portal** (quando existir): mais estável e com menor risco de bloqueio.
2. **Sessão autenticada assistida**: cookie/token do usuário para endpoints internos do portal.
3. **Fallback por e-mail (IMAP)**: captura de notificações operacionais quando API/sessão estiver indisponível.

## O que já foi implementado no LicitaCheck
- Catálogo de portais com logos reais (`public/portals/*.png`).
- Estratégia de polling híbrida (`src/modules/monitoring-v2/strategies/**`).
- Motor de relevância por:
  - CNPJ do cliente
  - Nome da empresa
  - Palavras-chave (Radar + adicionais por item)
- Criação de itens com:
  - `alertChannels` (`INAPP`, `EMAIL`, `WHATSAPP`)
  - `matchKeywords` adicionais por item
- Alertas:
  - Notificação in-app
  - E-mail operacional
  - WhatsApp via webhook configurável
  - Rastreio de entrega em `MonitoringAlertDelivery`
- Execução contínua:
  - Script `npm run monitoring:run`
  - Scheduler no `scripts/railway-start.mjs` (worker) via:
    - `MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED=true`
    - `MONITORING_ORCHESTRATOR_INTERVAL_SECONDS=120`

## Configuração de WhatsApp
### Opção A - Webhook (compatível com bot externo)
- `MONITORING_WHATSAPP_ENABLED=true`
- `MONITORING_WHATSAPP_PROVIDER=webhook`
- `MONITORING_WHATSAPP_WEBHOOK_URL=https://seu-endpoint/bot/whatsapp`
- `MONITORING_WHATSAPP_WEBHOOK_TOKEN=seu-token`

### Opção B - Twilio (direto no backend)
- `MONITORING_WHATSAPP_ENABLED=true`
- `MONITORING_WHATSAPP_PROVIDER=twilio`
- `MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID=AC...`
- `MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN=...`
- `MONITORING_WHATSAPP_TWILIO_FROM=whatsapp:+55...`

### Opção C - Evolution API (direto no backend)
- `MONITORING_WHATSAPP_ENABLED=true`
- `MONITORING_WHATSAPP_PROVIDER=evolution`
- `MONITORING_WHATSAPP_EVOLUTION_BASE_URL=https://seu-evolution`
- `MONITORING_WHATSAPP_EVOLUTION_APIKEY=...`
- `MONITORING_WHATSAPP_EVOLUTION_INSTANCE=nome-da-instancia`

### Destinatários
- `MONITORING_WHATSAPP_RECIPIENTS=+55119..., +55319...` (fallback global)
- Se vazio, o sistema tenta usar o telefone do usuário logado.

Payload enviado pelo LicitaCheck:
- `message`
- `portal`
- `severity`
- `detectedBy`
- `sourceUrl`
- `processId`
- `item`

## Como operar para monitoramento de cliente (CNPJ/nome)
1. Garantir CNPJ e nome da empresa no perfil da conta.
2. Conectar portal (API/sessão/e-mail) na página `/monitoring`.
3. Criar item com link do processo/lote.
4. Informar palavras-chave adicionais do cliente (razão social, nome fantasia, siglas).
5. Habilitar canal WhatsApp no item.
6. Executar monitoramento e validar eventos/entregas.

## Próximos passos de hardening
1. Implementar conector Playwright por portal para login/renovação automática de sessão.
2. Adicionar retry/backoff e fila dedicada para entrega WhatsApp.
3. Adicionar dashboard de SLA (tempo de detecção e taxa de entrega).
4. Revisar requisitos legais e termos de uso de cada portal antes de scraping avançado.
