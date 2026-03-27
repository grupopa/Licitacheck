# Launch Checklist (LicitaCheck)

## 1. Pre-launch checks

- [ ] `npm ci` executado sem erros
- [ ] `npm run prisma:validate`
- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] Sem chaves reais versionadas em `.env.example` ou código
- [ ] Fluxo de cadastro + verificação de e-mail validado
- [ ] Cadastro exige aceite de Termos de Uso e Política de Privacidade
- [ ] Fluxo de login/logout validado
- [ ] Usuário admin acessa `/admin` e usuário comum não acessa
- [ ] Admin acessa `/admin/privacy` e consegue atualizar status de solicitações LGPD
- [ ] Criar análise, upload de documento e geração de relatório testados
- [ ] Radar carrega e falha de provedor externo exibe mensagem amigável
- [ ] Checkout Mercado Pago desabilitado por padrão, sem quebrar UI

## 2. Railway setup

- [ ] Serviço PostgreSQL criado e conectado ao app
- [ ] Volume persistente anexado (recomendado mount: `/data`)
- [ ] Variáveis de ambiente configuradas no serviço web
- [ ] Deploy via branch estável (`main`)
- [ ] Endpoint de saúde responde: `GET /api/health`
- [ ] Logs sem vazamento de segredo/token

## 3. Required env vars (produção mínima)

```env
NODE_ENV=production
DATABASE_URL=<postgres-url>
APP_BASE_URL=https://<seu-dominio>
NEXT_PUBLIC_APP_NAME=LicitaCheck

STORAGE_DRIVER=local
LOCAL_STORAGE_DIR=/data/uploads
OCR_CACHE_DIR=/data/ocr-cache
EMAIL_FILE_DIR=/data/emails

RUN_DB_PUSH_ON_START=true
LOG_LEVEL=info

AUTH_SESSION_TTL_DAYS=30
EMAIL_VERIFICATION_TTL_HOURS=24

ADMIN_BOOTSTRAP_EMAIL=<admin@dominio.com>
ADMIN_BOOTSTRAP_PASSWORD=<senha-forte>
ADMIN_BOOTSTRAP_NAME=<nome-admin>

EMAIL_DELIVERY_MODE=brevo_api
EMAIL_FROM=LicitaCheck <no-reply@dominio.com>
BREVO_API_KEY=<chave-brevo>

AI_ANALYSIS_ENABLED=false
MP_CHECKOUT_ENABLED=false

CRON_SECRET=<segredo-forte>

LGPD_TERMS_VERSION=2026-03-27
LGPD_PRIVACY_POLICY_VERSION=2026-03-27
LGPD_MARKETING_CONSENT_VERSION=2026-03-27
LGPD_RADAR_PERSONALIZATION_VERSION=2026-03-27
LGPD_DSR_SLA_DAYS=15
LGPD_DSR_RETENTION_DAYS=730
LGPD_CLEANUP_ENABLED=true
```

### Se habilitar IA

- `AI_ANALYSIS_ENABLED=true`
- `AI_PROVIDER=groq|gemini|ollama`
- Groq: `GROQ_API_KEY`, `GROQ_MODEL`
- Gemini: `GEMINI_API_KEY`, `GEMINI_MODEL`
- Ollama: `OLLAMA_BASE_URL`, `OLLAMA_MODEL` (endpoint acessível em produção)

### Se habilitar Mercado Pago

- `MP_CHECKOUT_ENABLED=true`
- `MP_ACCESS_TOKEN`
- `NEXT_PUBLIC_MP_PUBLIC_KEY`
- `MP_WEBHOOK_SECRET` (preferível) ou `MP_WEBHOOK_TOKEN`

## 4. Smoke test checklist (após deploy)

- [ ] `GET /api/health` retorna `ok=true`
- [ ] Cadastro de usuário novo funciona
- [ ] E-mail de ativação é enviado
- [ ] Verificação de e-mail ativa a conta
- [ ] Login funciona com conta ativada
- [ ] Dashboard exibe CTA de onboarding no primeiro acesso
- [ ] Conta exibe Centro LGPD com consentimentos e solicitação do titular
- [ ] Criar análise + upload + relatório sem erro 500
- [ ] Radar lista oportunidades
- [ ] Falha de IA/provedor externo mostra fallback amigável
- [ ] Admin consegue atualizar planos e configurações
- [ ] Endpoint de cleanup retorna bloco `lgpd` sem erro

## 5. Rollback checklist

- [ ] Identificar último commit/tag estável em produção
- [ ] Reverter para commit estável (`git revert` ou redeploy da imagem anterior)
- [ ] Confirmar variáveis de ambiente intactas
- [ ] Executar smoke test rápido:
  - login
  - dashboard
  - radar
  - análise
  - admin
- [ ] Confirmar `GET /api/health` saudável
- [ ] Comunicar incidente e ação de rollback (tempo + causa + próximo passo)
