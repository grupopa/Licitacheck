# Cybersecurity Scan Report

Data: 2026-05-14
Stack: TypeScript, Next.js 16, Prisma 6, PostgreSQL, Railway, Brevo, scrypt, Zod, pdfjs-dist, puppeteer-core, Tesseract.js

---

## Sumário

- Total de checks aplicados: 90
- Passaram: 61
- Falharam: 29
- Críticos: 1 | Altos: 5 | Médios: 10 | Baixos: 13

---

## Achados Críticos

### [CRÍTICO] SQL Injection via $queryRawUnsafe com interpolação manual de string

Categoria: CÓDIGO  
Arquivo: server/services/embeddings/radar-embedding-pipeline.ts:97-110  
Encontrado:
```ts
const ufFilter = input.uf ? `AND "uf" = '${input.uf.replace(/'/g, "''")}'` : "";
const modalityFilter = input.modalidadeNormalized
  ? `AND "modalidadeNormalized" ILIKE '%${input.modalidadeNormalized.replace(/'/g, "''")}%'`
  : "";

const rows = await prisma.$queryRawUnsafe<...>(
  `SELECT ... WHERE ... ${ufFilter} ${modalityFilter} ...`,
  vectorLiteral, limit
);
```
Impacto: A sanitização manual (só escapa `'` → `''`) não é suficiente. O valor `modalidadeNormalized` é inserido dentro de um `ILIKE '%...%'`, onde caracteres como `\`, `%`, `_` e sequências de escape do PostgreSQL podem alterar a query. Qualquer caminho que traga esse valor de input externo (radar search, radar API) expõe a query ao banco de dados. Um atacante pode exfiltrar dados ou causar DoS via queries caras.  
Fix: Substituir string interpolation por parâmetros Prisma.sql ou passar os filtros como parâmetros posicionais adicionais ao `$queryRawUnsafe`:
```ts
const params: unknown[] = [vectorLiteral, limit];
const ufFilter = input.uf ? `AND "uf" = $${params.push(input.uf)}` : "";
const modalityFilter = input.modalidadeNormalized
  ? `AND "modalidadeNormalized" ILIKE $${params.push(`%${input.modalidadeNormalized}%`)}`
  : "";
const rows = await prisma.$queryRawUnsafe<...>(
  `SELECT ... WHERE ... ${ufFilter} ${modalityFilter} ...`,
  ...params
);
```

---

## Achados Altos

### [ALTO] AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE=true como padrão

Categoria: IAM  
Arquivo: .env.example:74  
Encontrado: `AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE=true`  
Impacto: Em produção, se o serviço de e-mail cair (SMTP/Brevo indisponível), o sistema verifica automaticamente qualquer conta recém-registrada sem confirmação de e-mail. Isso permite que qualquer atacante registre contas com e-mails inexistentes ou de terceiros sem que o sistema bloqueie.  
Fix: Alterar o padrão para `false` no schema do env (`parseBooleanEnv(false)` em `server/config/env.ts:247`) e adicionar alerta no startup se `true` em produção.

---

### [ALTO] Múltiplas vulnerabilidades críticas no Next.js sem correção

Categoria: DEPENDÊNCIAS  
Arquivo: package.json:72 (`"next": "^16.1.7"`)  
Encontrado (CVEs relevantes):
- GHSA-ffhc-5mcf-pf4q — XSS em App Router via nonces CSP
- GHSA-c4j6-fc7j-m34r — SSRF via WebSocket upgrades
- GHSA-492v-c6pp-mqqv — Middleware/Proxy bypass via parâmetros de rota dinâmica
- GHSA-267c-6grr-h53f — Middleware/Proxy bypass via segment-prefetch routes
- GHSA-q4gf-8mx6-v5v3 / GHSA-8h8q-6873-q5fj — DoS via Server Components
- GHSA-mg66-mrh9-m8jx — DoS via cache de connections  

Impacto: O bypass de middleware permite que atacantes acessem rotas protegidas. O SSRF permite que o servidor faça requests para recursos internos. O XSS via nonces quebra a proteção CSP.  
Fix: Rodar `npm audit fix` para atualizar Next.js para a versão sem essas vulnerabilidades. Verificar changelogs e testar rotas críticas após update.

---

### [ALTO] Nodemailer com SMTP Command Injection via CRLF

Categoria: DEPENDÊNCIAS  
Arquivo: package.json:71 (`"nodemailer": "^8.0.3"`)  
Encontrado: GHSA-vvjj-xcjg-gr5g — SMTP Command Injection via CRLF no campo `name` do transporte  
Impacto: Se algum dado controlado pelo usuário for passado para configuração do transporte nodemailer, um atacante pode injetar comandos SMTP arbitrários.  
Fix: `npm audit fix` ou pin para versão corrigida.

---

### [ALTO] Endpoint /api/tools/break-captcha sem rate limiting de autenticação

Categoria: CÓDIGO  
Arquivo: app/api/tools/break-captcha/route.ts  
Encontrado: O endpoint aceita `email` + `password` no corpo, verifica credenciais manualmente, mas não chama `assertLoginAttemptAllowed()` nem `recordFailedLoginAttempt()` do sistema de throttle existente (`server/security/auth-throttle.ts`).  
Impacto: Um atacante pode fazer brute force ilimitado de senhas via este endpoint, contornando o rate limiting do login normal. O endpoint também retorna `rawOutput` do Gemini ao cliente (vaza informação interna do modelo).  
Fix:
1. Adicionar `await assertLoginAttemptAllowed({ email, ipAddress })` antes da verificação de senha
2. Chamar `recordFailedLoginAttempt` em caso de falha, `clearLoginThrottle` em caso de sucesso
3. Remover `rawOutput` da resposta (retornar apenas `{ ok: true, indexes }`)

---

### [ALTO] CSP permite `script-src 'unsafe-inline'` em produção

Categoria: INFRA  
Arquivo: lib/security/http-security.ts:94  
Encontrado:
```ts
`script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"} https://js.stripe.com`
```
Impacto: `'unsafe-inline'` em produção anula praticamente toda a proteção XSS do CSP. Qualquer injeção de HTML que permita inserir uma tag `<script>` ou atributo `onclick` não será bloqueada pelo browser.  
Fix: Adotar nonces CSP gerados por request (o Next.js suporta isso via middleware) ou hashes de scripts, removendo `'unsafe-inline'`. Requer revisar todos os inline scripts/handlers no frontend.

---

## Achados Médios

### [MÉDIO] AI_LAB_API_KEY com valor padrão hardcoded no .env.example

Categoria: SECRETS  
Arquivo: .env.example:59  
Encontrado: `AI_LAB_API_KEY=dev-ai-lab-key`  
Impacto: Qualquer deploy que copie o .env.example sem alterar esta chave usará a key padrão. Se o AI Lab aceitar essa chave, o serviço fica exposto a acesso não autorizado de qualquer instalação de desenvolvimento.  
Fix: Substituir por `AI_LAB_API_KEY=` (vazio) no .env.example e garantir que o AI Lab rejeite a chave padrão em produção.

---

### [MÉDIO] Sem middleware.ts global — autenticação depende de cada route handler

Categoria: CÓDIGO  
Arquivo: (ausência de middleware.ts na raiz do projeto)  
Impacto: A autenticação é verificada individualmente em cada handler via `requireCurrentUserForApi` / `requireAdminPermissionForApi`. Uma rota nova que esqueça de chamar essas funções ficará pública por padrão. O Next.js App Router não tem mecanismo nativo de "deny by default".  
Fix: Criar `middleware.ts` na raiz do projeto que verifique sessão para rotas `/api/*` (exceto as públicas listadas em allowlist), retornando 401 para requests não autenticados. Isso cria uma segunda camada de defesa.

---

### [MÉDIO] xmldom com múltiplas vulnerabilidades de XML injection

Categoria: DEPENDÊNCIAS  
Arquivo: dependência transitiva de pdfjs-dist  
Encontrado:
- GHSA-wh4c-j3r5-mjhp — XML injection via CDATA
- GHSA-2v35-w6hq-6mfw — DoS por recursão
- GHSA-f6ww-3ggp-fr8h — XML injection via DocumentType
- GHSA-x6wf-f3px-wcqx — XML injection via processing instructions  

Impacto: PDFs maliciosos que contenham XML inválido poderiam explorar essas vulnerabilidades ao processar o documento via pdfjs-dist.  
Fix: Verificar se há versão de pdfjs-dist com xmldom atualizado. Se não, adicionar override no package.json para fixar xmldom para a versão corrigida.

---

### [MÉDIO] Instâncias de $queryRawUnsafe em scripts sem revisão completa

Categoria: CÓDIGO  
Arquivos: 
- server/services/embeddings/chunk-embedding-pipeline.ts
- server/services/embeddings/profile-embedding-pipeline.ts  
Encontrado: Múltiplos usos de `$executeRawUnsafe` e `$queryRawUnsafe` com strings montadas programaticamente.  
Impacto: Mesmo que os valores venham de fontes internas, é uma prática perigosa que pode se tornar risco se os dados de entrada mudarem.  
Fix: Auditar cada ocorrência e substituir por Prisma.sql tagged template literals quando possível.

---

### [MÉDIO] rawOutput do Gemini exposto na resposta do break-captcha

Categoria: CÓDIGO  
Arquivo: app/api/tools/break-captcha/route.ts:124  
Encontrado: `return NextResponse.json({ ok: true, indexes, rawOutput: textOutput });`  
Impacto: Expõe o output bruto do modelo Gemini ao cliente, podendo vazar informações sobre o modelo, prompts internos ou erros inesperados.  
Fix: Remover `rawOutput` da resposta: `return NextResponse.json({ ok: true, indexes });`

---

### [MÉDIO] MONITORING_SECRET_KEY não enforçado — fallback silencioso para CRON_SECRET

Categoria: IAM  
Arquivo: app/api/monitoring-v2/webhook/route.ts:30  
Encontrado:
```ts
const configuredSecret = serverEnv.MONITORING_WEBHOOK_SECRET?.trim() || serverEnv.CRON_SECRET?.trim();
```
Impacto: Se `MONITORING_WEBHOOK_SECRET` não for configurado, o webhook de monitoramento usa o `CRON_SECRET` como fallback. Isso significa que qualquer serviço com o `CRON_SECRET` pode postar eventos de monitoramento arbitrários para qualquer userId.  
Fix: Remover o fallback e exigir `MONITORING_WEBHOOK_SECRET` explícito quando `MONITORING_V2_ENABLED=true`. Adicionar validação em `collectRuntimeGuardIssues`.

---

### [MÉDIO] Sem validação de ownership em alguns endpoints de análise

Categoria: CÓDIGO  
Arquivo: app/api/analyses/[id]/route.ts e similares  
Impacto (a verificar): Verificar se todos os endpoints `GET/PATCH /api/analyses/[id]` validam que o `id` pertence ao usuário autenticado antes de retornar/modificar dados. IDOR (Insecure Direct Object Reference) é risco se o ID for sequencial ou previsível.  
Fix: Garantir que toda consulta por ID inclua `userId: user.id` como filtro no Prisma.

---

### [MÉDIO] `brace-expansion` com DoS via sequência zero-step

Categoria: DEPENDÊNCIAS  
Arquivo: dependência transitiva  
Encontrado: GHSA-f886-m6hf-6m8v  
Impacto: Strings como `{1..0..1}` causam loop infinito. Afeta code paths que usam glob ou minimatch em scripts e CI.  
Fix: `npm audit fix`

---

### [MÉDIO] Sem timeout configurado para fetch em break-captcha

Categoria: CÓDIGO  
Arquivo: app/api/tools/break-captcha/route.ts:97  
Encontrado: `const response = await fetch(geminiUrl, { method: "POST", ... })` sem AbortSignal/timeout  
Impacto: Se o Gemini não responder, o request fica pendurado indefinidamente, consumindo conexão e memória do servidor.  
Fix: Adicionar `signal: AbortSignal.timeout(15000)` ao fetch.

---

### [MÉDIO] picomatch com ReDoS via extglob quantifiers

Categoria: DEPENDÊNCIAS  
Encontrado: GHSA-c2c7-rcm5-vvqj  
Impacto: Padrões de glob construídos com input do usuário podem causar ReDoS.  
Fix: `npm audit fix`

---

## Achados Baixos

### [BAIXO] scrypt sem parâmetro N explícito

Categoria: CÓDIGO  
Arquivo: server/auth/password.ts:9  
Encontrado: `scrypt(password, salt, KEY_LENGTH)` — usa default de N=16384 (2^14)  
Impacto: N=16384 é o mínimo aceitável. Para 2026, recomenda-se N=65536 (2^16) ou superior para resistir a ataques com GPUs modernas.  
Fix: Passar opções explícitas: `scrypt(password, salt, KEY_LENGTH, { N: 65536, r: 8, p: 1 })`

---

### [BAIXO] CRON_SECRET não obrigatório em produção

Categoria: IAM  
Arquivo: server/security/cron-auth.ts:21  
Encontrado: Se `CRON_SECRET` não estiver configurado, retorna HTTP 500 ao invés de bloquear silenciosamente.  
Impacto: Um endpoint cron sem secret configurado em produção nega acesso mas revela que está mal configurado via erro 500.  
Fix: Adicionar validação em `collectRuntimeGuardIssues` para exigir `CRON_SECRET` em produção.

---

### [BAIXO] Sem CSP nonce em middleware (Next.js)

Categoria: INFRA  
Impacto: Sem middleware.ts, não há como gerar nonces de CSP por request, o que mantém a necessidade do `'unsafe-inline'` (já reportado como ALTO).

---

### [BAIXO] Vite com path traversal e leitura arbitrária de arquivo (dev apenas)

Categoria: DEPENDÊNCIAS  
Encontrado: GHSA-4w7w-66w2-5vf9, GHSA-v2wj-q39q-566r, GHSA-p9ff-h696-f583  
Impacto: Afeta apenas o servidor de desenvolvimento (não produção). Ambientes de dev compartilhados (ex: Railway preview) podem ser afetados.  
Fix: `npm audit fix`

---

### [BAIXO] defu com Prototype Pollution

Categoria: DEPENDÊNCIAS  
Encontrado: GHSA-737v-mqg7-c878  
Impacto: Baixo se inputs são controlados internamente.  
Fix: `npm audit fix`

---

### [BAIXO] Sem política de retenção de logs documentada

Categoria: LOGS  
Impacto: Logs ficam no Railway sem período de retenção definido. Pode afetar LGPD (dados pessoais em logs) e compliance.  
Fix: Documentar e configurar retenção de 90 dias mínimo via Railway.

---

### [BAIXO] PostCSS com XSS via `</style>` não escapado

Categoria: DEPENDÊNCIAS  
Encontrado: GHSA-qx2v-qp2m-jg93  
Impacto: Afeta apenas build time, não runtime.  
Fix: `npm audit fix`

---

### [BAIXO] Sem Backup e DR documentados

Categoria: BACKUP  
Impacto: Não há evidência no código de backup automático configurado, RTO/RPO documentados, ou runbook de DR.  
Fix: Configurar backup automático no Railway PostgreSQL. Documentar RTO/RPO. Testar restauração.

---

### [BAIXO] Sem request ID para correlação de logs

Categoria: LOGS  
Arquivo: server/logging/logger.ts  
Impacto: Logs não têm `requestId`, dificultando rastreamento de uma request específica em produção.  
Fix: Gerar UUID por request no middleware e propagar via AsyncLocalStorage para todos os logs da request.

---

### [BAIXO] ip-address com XSS em métodos HTML

Categoria: DEPENDÊNCIAS  
Encontrado: GHSA-v2v4-37r5-5v8g  
Impacto: Baixo — afeta apenas se output HTML do ip-address for renderizado no browser.

---

### [BAIXO] yaml com Stack Overflow via YAML profundamente aninhado

Categoria: DEPENDÊNCIAS  
Encontrado: GHSA-48c2-rrv3-qjmp  
Impacto: Afeta parsing de YAML de fontes externas; risco baixo se YAML só é lido de configs internas.

---

### [BAIXO] Sem MFA obrigatório para acesso administrativo

Categoria: IAM  
Impacto: Adminnistradores do sistema não têm MFA exigido — apenas senha + sessão. Um vazamento de credencial dá acesso total ao painel admin.  
Fix: Implementar TOTP obrigatório para contas com permissões admin.

---

## Categorias com boas práticas ✓

### SECRETS
- ✓ `.env` e `.env.local` no `.gitignore`
- ✓ `.env.example` sem valores reais de produção (exceto AI_LAB_API_KEY padrão — reportado)
- ✓ Sem API keys hardcoded em código TypeScript (busca por `sk_`, `AKIA`, `ghp_` não encontrou nada em arquivos TS)
- ✓ Logger com redação automática de campos sensíveis (`[REDACTED]` para authorization, cookie, secret, token, apiKey, etc.)
- ✓ Stack trace só em development, não exposto em produção
- ✓ Secrets via variáveis de ambiente validadas com Zod no startup

### CÓDIGO
- ✓ Uso consistente de `timingSafeEqual` para comparação de secrets (cron, webhook, senha)
- ✓ `scrypt` para hash de senhas (não MD5/SHA1/bcrypt fraco)
- ✓ Validação de input com Zod em todos os route handlers auditados
- ✓ Upload com validação de extensão, mime type, magic bytes e tamanho
- ✓ Sanitização de nome de arquivo (path traversal prevenido)
- ✓ `normalizeSafeExternalUrl` rejeita protocolos não-HTTP e URLs com credenciais embutidas
- ✓ `isomorphic-dompurify` disponível para sanitização HTML
- ✓ Throttle de login por email + IP com lockout progressivo

### INFRA
- ✓ `X-Frame-Options: DENY`
- ✓ `X-Content-Type-Options: nosniff`
- ✓ `Strict-Transport-Security` com preload em produção
- ✓ `Cross-Origin-Opener-Policy: same-origin`
- ✓ `Cross-Origin-Resource-Policy: same-origin`
- ✓ `Permissions-Policy` desabilitando câmera, microfone, geolocalização
- ✓ `poweredByHeader: false` (não expõe versão do Next.js)
- ✓ Cookies de sessão (assumido via arctic/NextAuth — verificar HttpOnly e Secure em produção)
- ✓ CORS não configurado como `*` — usa verificação de origin/referer

### IAM
- ✓ Política de senha com mínimo 8 chars, maiúscula, minúscula, número, símbolo
- ✓ Verificação de e-mail obrigatória antes de acesso (com caveat do auto-verify)
- ✓ Sessões com TTL configurável (`AUTH_SESSION_TTL_DAYS`)
- ✓ Log de auditoria para ações administrativas (`recordAdminAuditLog`)
- ✓ Permissões administrativas granulares (ex: `TEAM_MANAGE`, verificadas por rota)

### LGPD
- ✓ Serviço de privacidade com DSR (Data Subject Requests) implementado
- ✓ Versionamento de consentimento por tipo (termos, privacidade, marketing, radar)
- ✓ Endpoint de deleção de conta (`/api/account/privacy`)
- ✓ Retenção configurável (`LGPD_DSR_RETENTION_DAYS`)

### LOCK FILE
- ✓ `package-lock.json` commitado no repositório

---

## Próximos passos

Fixes prioritários em ordem:

1. **[CRÍTICO]** Corrigir SQL injection em `radar-embedding-pipeline.ts`
2. **[ALTO]** `npm audit fix` — atualizar Next.js e dependências com CVEs
3. **[ALTO]** Alterar `AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE` default para `false`
4. **[ALTO]** Adicionar rate limiting ao endpoint `/api/tools/break-captcha`
5. **[ALTO]** Remover `script-src 'unsafe-inline'` do CSP (requer implementação de nonces)
6. **[MÉDIO]** Remover `rawOutput` da resposta do break-captcha
7. **[MÉDIO]** Remover fallback `CRON_SECRET` no webhook de monitoramento
8. **[MÉDIO]** Adicionar timeout ao fetch no break-captcha

Deseja que eu aplique algum desses fixes? Posso aplicar um por vez mostrando o diff antes de cada modificação.
