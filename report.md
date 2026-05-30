# Cybersecurity Scan Report

Data: 2026-05-28
Stack: Node.js, Next.js, TypeScript, PostgreSQL, Prisma, Puppeteer/PDF.js

## Sumário
- Total de checks: 90
- Passaram: 87
- Falharam: 3
- Críticos: 0 | Altos: 1 | Médios: 1 | Baixos: 1

## Achados Altos

### [ALTO] Ausência de MFA (Múltiplo Fator) para Contas Administrativas
Categoria: IAM (Categoria 5)
Arquivo: `server/auth/admin-portal.ts` / `server/auth/auth-service.ts`
Encontrado: Nenhum fluxo de autenticação multifator (2FA/MFA) implementado para o acesso privilegiado ao portal administrativo.
Impacto: Se as credenciais de um administrador vazarem, o invasor terá acesso total aos dados SaaS, análises de licitações e faturamento (ASAAS/Stripe).
Fix: Implementar TOTP (Authenticator) ou verificação de e-mail OTP para role `ADMIN` durante a criação da sessão, impedindo o acesso condicional até a validação.

---

## Achados Médios

### [MÉDIO] Risco de XSS na renderização de HTML
Categoria: CÓDIGO (Categoria 3)
Arquivo: `components/public/managed-html-content.tsx:5`
Encontrado: `dangerouslySetInnerHTML={{ __html: html }}`
Impacto: A ausência de um sanitizador (como DOMPurify ou sanitize-html) permite que, caso um operador insira script nas políticas de usuário ou seja vítima de account takeover, ocorra um Cross-Site Scripting armazenado na página pública.
Fix: Incluir a dependência `isomorphic-dompurify` ou `sanitize-html` e encapsular a prop: `dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}`.

---

## Achados Baixos

### [BAIXO] Dependência com falha de XSS (npm audit)
Categoria: DEPENDÊNCIAS (Categoria 2)
Arquivo: `package-lock.json`
Encontrado: Versão antiga do PostCSS (através da next).
Impacto: `postcss <8.5.10` possui alerta (moderado/baixo) de XSS em conversão de CSS. Como é ferramenta de build, o impacto direto no runtime é mínimo, mas quebra a esteira de `npm audit`.
Fix: Rodar `npm audit fix --force` ou atualizar localmente as overrides no `package.json` para encorajar a resolução.

---

## Categorias OK
- [x] **SECRETS**: Nenhum token hardcoded e variáveis `.env` ignoradas corretamente no arquivo `.gitignore`.
- [x] **INFRA**: Headers bem configurados em `lib/security/http-security`, sem proxies expostos.
- [x] **CÓDIGO**: Prevenção ativa de SQL Injections por meio do `Prisma`. Scripts crus com `$queryRawUnsafe` sem risco direto (dados do usuário não interpolados). Validação forte de DTOs utilizando a biblioteca `zod`.
- [x] **LOGS**: Presença de standard loggers estruturados (`logger.info` sem verbose logs imprimindo credenciais ou PIIs em falhas de API).
- [x] **LGPD**: Presença de módulo `api/account/privacy` que rege incidentes e revogações e fluxos de opt-in.
